import { PGlite } from "@electric-sql/pglite";
import { BusinessProfile, Storyboard, type CreateInvestigationOp } from "@scout/contracts";
import { ReplayProvider } from "@scout/research";
import { MemoryStore, Rewind, pgliteClient } from "@scout/rewind";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { handleFor, MemoryFeed, readLogo, SqlFeed, type FeedRepo, type Logo } from "../src/feed.js";
import { applyMigrations } from "../src/migrations.js";
import { MemoryObjectStore, type ObjectStore } from "../src/object-store.js";
import { MemoryProfiles } from "../src/profiles.js";
import { MemoryRenders } from "../src/renders.js";
import { MemoryStoryboards } from "../src/storyboards.js";

const A = { "x-scout-project": "project-a" };
const researchOp: CreateInvestigationOp = {
  operation: "create_investigation",
  scope: { objective: "Find similar Indian sunscreen ads", market: "IN", category: "sunscreen", topics: [], brandOrigin: "any", currency: "INR", exclude: [] },
  requestedTasks: ["comparable_ads"],
};
const B = { "x-scout-project": "project-b" };
// a real 1x1 PNG: the logo check looks at the first bytes, not just the claimed type
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yWnkAAAAASUVORK5CYII=", "base64");
const dataUrl = (type: string, bytes: Buffer) => `data:${type};base64,${bytes.toString("base64")}`;
const board = (project: string, n: number, investigationId = `inv-${project}`) => Storyboard.parse({
  id: `sb-${project}-${n}`, projectId: project, investigationId, revision: 1, profileId: "bp-1", title: `Reel ${n}`, idea: "", language: "hi-IN",
  createdAt: "2026-11-30T01:00:00Z", grounding: { verified: 0, dropped: 0 },
  shots: [1, 2, 3].map((s) => ({ n: s, beat: "hook", seconds: 3, visual: `Shot ${s}`, voiceover: "चाय" })),
});
const profile = (project: string, name = "Masala & Co. Café") =>
  BusinessProfile.parse({ id: `bp-${project}`, projectId: project, name, category: "cafe", location: { city: "Indiranagar" }, createdAt: "2026-12-05T01:00:00Z", updatedAt: "2026-12-05T01:00:00Z" });

async function make(opts: { objects?: ObjectStore; profiles?: Array<ReturnType<typeof profile>> } = {}) {
  const storyboards = new MemoryStoryboards();
  const renders = new MemoryRenders();
  const objects = opts.objects ?? new MemoryObjectStore();
  const profiles = new MemoryProfiles();
  for (const p of opts.profiles ?? [profile("project-a"), profile("project-b")]) await profiles.put(p);
  /** A finished render for a storyboard of this project: the reel, its poster, and the job that points at them. */
  const finish = async (project: string, n: number, done = true, investigationId?: string) => {
    const b = board(project, n, investigationId);
    await storyboards.put(b);
    const admission = await renders.create({ projectId: project, storyboardId: b.id }, { perProjectPerDay: 0, perDay: 0 });
    if (!("job" in admission)) throw new Error("no slot");
    if (done) {
      await objects.put(`${b.id}/reel.mp4`, Buffer.from(`....ftypmp42 reel ${b.id}`), "video/mp4");
      await objects.put(`${b.id}/poster.jpg`, Buffer.from(`poster ${b.id}`), "image/jpeg");
      await renders.start(admission.job.id);
      await renders.complete(admission.job.id, { reelKey: `${b.id}/reel.mp4`, posterKey: `${b.id}/poster.jpg`, durationSeconds: 31.5 });
    }
    return { jobId: admission.job.id, investigationId: b.investigationId };
  };
  const rewind = new Rewind(new MemoryStore());
  const app = await buildApp({
    rewind, captures: new MemoryCaptures(), storeKind: "memory",
    provider: new ReplayProvider({ origin: "synthetic", capturedAt: "", note: "", tasks: {} }),
    profiles, storyboards, render: { renders, objects },
  });
  return { app, finish, objects, rewind };
}
type Made = Awaited<ReturnType<typeof make>>;
const publish = (m: Made, headers: Record<string, string>, payload: unknown) => m.app.inject({ method: "POST", url: "/v1/business/posts", headers, payload: payload as object });

afterEach(() => vi.useRealTimers());

describe("posting a reel to the Scout feed (FEED-02)", () => {
  it("labels a reel by the research it was made from, not by the mode the server is in when it is posted", async () => {
    const m = await make(); // this server runs on the recorded sample
    const live = await m.rewind.create("project-a", researchOp, { idempotencyKey: "live-research-1" });
    await m.rewind.startRun(live.investigation.id, 1, "live");
    const sample = await m.rewind.create("project-a", researchOp, { idempotencyKey: "sample-research-1" });
    await m.rewind.startRun(sample.investigation.id, 1, "replay");
    const fromLive = await m.finish("project-a", 1, true, live.investigation.id);
    const fromSample = await m.finish("project-a", 2, true, sample.investigation.id);
    expect((await publish(m, A, fromLive)).json().replay).toBe(false);
    expect((await publish(m, A, fromSample)).json().replay).toBe(true);
  });

  it("makes the page with a handle from the business's name, and the post is public", async () => {
    const m = await make();
    const job = await m.finish("project-a", 1);
    const res = await publish(m, A, job);
    expect(res.statusCode).toBe(201);
    const post = res.json();
    expect(post).toMatchObject({ caption: "Reel 1", language: "hi-IN", durationSeconds: 31.5, replay: true, business: { handle: "masala-co-cafe", name: "Masala & Co. Café", city: "Indiranagar" } });
    expect(post.videoPath).toBe(`/v1/feed/${post.id}/video`);

    // anyone, with no workspace header at all
    const feed = (await m.app.inject({ url: "/v1/feed" })).json();
    expect(feed.posts.map((p: { id: string }) => p.id)).toEqual([post.id]);
    expect(feed.nextCursor).toBeNull();
    const page = (await m.app.inject({ url: "/v1/businesses/masala-co-cafe" })).json();
    expect(page.business.handle).toBe("masala-co-cafe");
    expect(page.posts).toHaveLength(1);
    // nothing from the private profile leaks: only these fields
    expect(Object.keys(page.business).sort()).toEqual(["city", "handle", "name"]);
    expect(JSON.stringify(page)).not.toMatch(/project-a|jobId|render_/);
  });

  it("returns the same post when the same reel is posted again", async () => {
    const m = await make();
    const job = await m.finish("project-a", 1);
    const first = (await publish(m, A, job)).json();
    const again = await publish(m, A, { ...job, caption: "Another caption" });
    expect(again.statusCode).toBe(200);
    expect(again.json().id).toBe(first.id);
    expect((await m.app.inject({ url: "/v1/feed" })).json().posts).toHaveLength(1);
  });

  it("uses the caption the owner wrote, cut to 140 characters", async () => {
    const m = await make();
    const job = await m.finish("project-a", 1);
    expect((await publish(m, A, { ...job, caption: "Try our filter coffee" })).json().caption).toBe("Try our filter coffee");
    expect((await publish(m, A, { ...job, caption: "x".repeat(141) })).statusCode).toBe(400);
  });

  it("refuses another workspace's reel, an unfinished one, a missing profile and bad input", async () => {
    const m = await make({ profiles: [profile("project-a")] });
    const mine = await m.finish("project-a", 1);
    expect((await publish(m, B, mine)).statusCode).toBe(404);
    const unfinished = await m.finish("project-a", 2, false);
    expect((await publish(m, A, unfinished)).statusCode).toBe(409);
    const noProfile = await m.finish("project-b", 1);
    const refused = await publish(m, B, noProfile);
    expect(refused.statusCode).toBe(422);
    expect(refused.json().error.code).toBe("clarification_needed");
    expect((await publish(m, A, { ...mine, investigationId: "inv-someone-else" })).statusCode).toBe(404);
    expect((await publish(m, A, { jobId: "not-a-job", investigationId: "inv-project-a" })).statusCode).toBe(400);
    expect((await m.app.inject({ url: "/v1/feed" })).json().posts).toEqual([]);
  });

  it("gives two businesses with the same name different handles", async () => {
    const m = await make();
    const a = (await publish(m, A, await m.finish("project-a", 1))).json();
    const b = (await publish(m, B, await m.finish("project-b", 1))).json();
    expect([a.business.handle, b.business.handle]).toEqual(["masala-co-cafe", "masala-co-cafe-2"]);
    expect((await m.app.inject({ url: "/v1/businesses/masala-co-cafe-2" })).json().posts[0].id).toBe(b.id);
  });
});

describe("watching and taking down", () => {
  it("plays the video and poster signed out, only while the post stands", async () => {
    const m = await make();
    const post = (await publish(m, A, await m.finish("project-a", 1))).json();
    const video = await m.app.inject({ url: post.videoPath });
    expect(video.statusCode).toBe(200);
    expect(video.headers["content-type"]).toContain("video/mp4");
    expect(video.body).toContain("ftypmp42 reel");
    expect((await m.app.inject({ url: post.posterPath })).headers["content-type"]).toContain("image/jpeg");

    expect((await m.app.inject({ method: "DELETE", url: `/v1/business/posts/${post.id}`, headers: B })).statusCode).toBe(404);
    expect((await m.app.inject({ method: "DELETE", url: `/v1/business/posts/${post.id}`, headers: A })).statusCode).toBe(204);
    expect((await m.app.inject({ url: post.videoPath })).statusCode).toBe(404);
    expect((await m.app.inject({ url: post.posterPath })).statusCode).toBe(404);
    expect((await m.app.inject({ url: "/v1/feed" })).json().posts).toEqual([]);
    expect((await m.app.inject({ url: "/v1/businesses/masala-co-cafe" })).json().posts).toEqual([]);
  });

  it("sends the browser to a short-lived signed link when the store can sign", async () => {
    const objects: ObjectStore = Object.assign(new MemoryObjectStore(), { signedUrl: async (key: string) => `https://r2.example/${key}?sig=1` });
    const m = await make({ objects });
    const post = (await publish(m, A, await m.finish("project-a", 1))).json();
    const res = await m.app.inject({ url: post.videoPath });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe("https://r2.example/sb-project-a-1/reel.mp4?sig=1");
  });

  it("returns 404 for a post id that is not one", async () => {
    const m = await make();
    expect((await m.app.inject({ url: "/v1/feed/nope/video" })).statusCode).toBe(404);
    expect((await m.app.inject({ url: `/v1/feed/post_${"0".repeat(20)}/video` })).statusCode).toBe(404);
    expect((await m.app.inject({ url: "/v1/businesses/Not%20A%20Handle" })).statusCode).toBe(404);
    expect((await m.app.inject({ url: "/v1/businesses/nobody-here" })).statusCode).toBe(404);
  });

  it("lists newest first, a page at a time, with a cursor that continues without repeats", async () => {
    const m = await make();
    const ids: string[] = [];
    for (const [n, at] of [[1, "2026-12-06T10:00:00Z"], [2, "2026-12-06T11:00:00Z"], [3, "2026-12-06T12:00:00Z"]] as const) {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(at));
      ids.push((await publish(m, A, await m.finish("project-a", n))).json().id);
    }
    vi.useRealTimers();
    const first = (await m.app.inject({ url: "/v1/feed?limit=2" })).json();
    expect(first.posts.map((p: { id: string }) => p.id)).toEqual([ids[2], ids[1]]);
    expect(typeof first.nextCursor).toBe("string");
    const second = (await m.app.inject({ url: `/v1/feed?limit=2&cursor=${first.nextCursor}` })).json();
    expect(second.posts.map((p: { id: string }) => p.id)).toEqual([ids[0]]);
    expect(second.nextCursor).toBeNull();
    expect((await m.app.inject({ url: "/v1/feed?cursor=garbage" })).statusCode).toBe(400);
    expect((await m.app.inject({ url: "/v1/feed?limit=31" })).statusCode).toBe(400);
  });
});

describe("the owner's page", () => {
  it("is empty until the first post, then shows the owner's own posts", async () => {
    const m = await make();
    expect((await m.app.inject({ url: "/v1/business/page", headers: A })).json()).toEqual({ page: null });
    await publish(m, A, await m.finish("project-a", 1));
    const own = (await m.app.inject({ url: "/v1/business/page", headers: A })).json();
    expect(own.page.business.handle).toBe("masala-co-cafe");
    expect(own.page.posts).toHaveLength(1);
    expect((await m.app.inject({ url: "/v1/business/page", headers: B })).json()).toEqual({ page: null });
  });

  it("takes a bio and a logo, serves the logo as a picture only, and lets the owner remove it", async () => {
    const m = await make();
    const put = (payload: object) => m.app.inject({ method: "PUT", url: "/v1/business/page", headers: A, payload });
    const saved = await put({ bio: "  Small-batch filter coffee  ", logo: dataUrl("image/png", png) });
    expect(saved.statusCode).toBe(200);
    const { business } = saved.json().page;
    expect(business).toMatchObject({ handle: "masala-co-cafe", bio: "Small-batch filter coffee" });
    expect(business.logoPath).toMatch(/^\/v1\/businesses\/masala-co-cafe\/logo\?v=\d+$/);

    const logo = await m.app.inject({ url: business.logoPath });
    expect(logo.statusCode).toBe(200);
    expect(logo.headers["content-type"]).toContain("image/png");
    expect(logo.headers["x-content-type-options"]).toBe("nosniff");
    expect(logo.headers["content-security-policy"]).toBe("default-src 'none'");
    expect(Buffer.from(logo.rawPayload).equals(png)).toBe(true);

    const removed = await put({ logo: null, bio: "" });
    expect(removed.json().page.business.logoPath).toBeUndefined();
    expect(removed.json().page.business.bio).toBeUndefined();
    expect((await m.app.inject({ url: "/v1/businesses/masala-co-cafe/logo" })).statusCode).toBe(404);
  });

  it("refuses a logo that is not a small real picture, and a page change with no profile", async () => {
    const m = await make({ profiles: [profile("project-a")] });
    const put = (headers: Record<string, string>, payload: object) => m.app.inject({ method: "PUT", url: "/v1/business/page", headers, payload });
    for (const logo of [
      dataUrl("image/svg+xml", Buffer.from("<svg onload=alert(1)/>")),
      dataUrl("image/png", Buffer.from("not a picture at all")),
      dataUrl("image/jpeg", png),
      dataUrl("image/png", Buffer.concat([png.subarray(0, 8), Buffer.alloc(150_001)])),
      "https://example.com/logo.png",
    ]) expect((await put(A, { logo })).statusCode, logo.slice(0, 40)).toBe(400);
    expect((await put(B, { bio: "hi" })).statusCode).toBe(422);
    expect((await put(A, { handle: "someone-else", bio: "x" })).json().page.business.handle).toBe("masala-co-cafe");
  });
});

describe("handles", () => {
  it("come from the name, in plain letters, and stay valid", () => {
    expect(handleFor("Masala & Co. Café")).toBe("masala-co-cafe");
    expect(handleFor("Café Zoë")).toBe("cafe-zoe");
    expect(handleFor("  --Ajanta   Sweets!!  ")).toBe("ajanta-sweets");
    expect(handleFor("हिंदी चाय")).toBe("shop");
    expect(handleFor("ab")).toBe("ab-shop");
    expect(handleFor("Scout")).toBe("scout-shop");
    expect(handleFor("Masala & Co. Café", 2)).toBe("masala-co-cafe-3");
    const long = handleFor("The Very Long Name Of A Sweet Shop In Civil Lines Bareilly", 11);
    expect(long.length).toBeLessThanOrEqual(30);
    expect(long).toMatch(/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/);
    expect(long.endsWith("-12")).toBe(true);
  });

  it("read a logo only when the bytes match the type they claim", () => {
    expect(readLogo(dataUrl("image/png", png))?.type).toBe("image/png");
    expect(readLogo(dataUrl("image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2])))?.type).toBe("image/jpeg");
    expect(readLogo(dataUrl("image/webp", Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")])))?.type).toBe("image/webp");
    expect(readLogo(dataUrl("image/webp", png))).toBeNull();
    expect(readLogo("data:image/png;base64,@@@")).toBeNull();
  });
});

/** The same promises from the in-memory and the SQL repository, so the migration file is exercised too. */
describe.each([
  ["memory", async () => ({ repo: new MemoryFeed() as FeedRepo, close: async () => undefined })],
  ["sql (PGlite, the real migrations)", async () => {
    const lite = new PGlite();
    await applyMigrations(lite);
    const db = pgliteClient(lite);
    for (const id of ["project-a", "project-b"]) await db.query("insert into projects (id, name) values ($1, $1)", [id]);
    return { repo: new SqlFeed(db) as FeedRepo, close: () => lite.close() };
  }],
])("the feed repository: %s", (_name, open) => {
  const post = (jobId: string) => ({ jobId, caption: `Caption ${jobId}`, language: "en-IN" as const, durationSeconds: 30, replay: false });
  const logo: Logo = { type: "image/png", bytes: png };

  it("makes one page per workspace with a free handle, and the logo round-trips", async () => {
    const { repo, close } = await open();
    try {
      const a = await repo.ensurePage("project-a", { name: "Masala & Co. Café", city: "Indiranagar" });
      expect(a).toMatchObject({ handle: "masala-co-cafe", name: "Masala & Co. Café", city: "Indiranagar" });
      expect(await repo.ensurePage("project-a", { name: "A different name" })).toEqual(a);
      expect((await repo.ensurePage("project-b", { name: "Masala & Co. Café" })).handle).toBe("masala-co-cafe-2");
      expect((await repo.pageByHandle("masala-co-cafe"))?.projectId).toBe("project-a");
      expect(await repo.pageByHandle("nobody")).toBeNull();

      expect(await repo.logo("masala-co-cafe")).toBeNull();
      const edited = await repo.editPage("project-a", { bio: "Filter coffee", logo });
      expect(edited).toMatchObject({ bio: "Filter coffee" });
      expect(edited?.logoVersion).toBeGreaterThan(0);
      const stored = await repo.logo("masala-co-cafe");
      expect(stored?.type).toBe("image/png");
      expect(stored?.bytes.equals(png)).toBe(true);
      const cleared = await repo.editPage("project-a", { bio: "", logo: null });
      expect(cleared?.bio).toBeUndefined();
      expect(cleared?.logoVersion).toBeUndefined();
      expect(await repo.logo("masala-co-cafe")).toBeNull();
      expect(await repo.editPage("project-nobody", { bio: "x" })).toBeNull();
    } finally {
      await close();
    }
  });

  it("posts once per reel, lists newest first with a stable cursor, and takes posts down for their owner only", async () => {
    const { repo, close } = await open();
    try {
      await repo.ensurePage("project-a", { name: "Alpha Bakery" });
      await repo.ensurePage("project-b", { name: "Beta Bakery" });
      const ids: string[] = [];
      for (const [project, job, at] of [["project-a", "j1", "2026-12-06T10:00:00Z"], ["project-b", "j2", "2026-12-06T11:00:00Z"], ["project-a", "j3", "2026-12-06T12:00:00Z"]] as const) {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(at));
        const made = await repo.publish(project, post(job));
        expect(made.created).toBe(true);
        ids.push(made.listed.post.id);
      }
      vi.useRealTimers();
      const again = await repo.publish("project-a", post("j1"));
      expect(again).toMatchObject({ created: false, listed: { post: { id: ids[0] } } });

      const all = await repo.list({ limit: 10 });
      expect(all.map((l) => l.post.id)).toEqual([ids[2], ids[1], ids[0]]);
      expect(all[0]).toMatchObject({ post: { caption: "Caption j3", replay: false, durationSeconds: 30 }, page: { handle: "alpha-bakery" } });
      const after = { at: all[0]!.post.publishedAt, id: all[0]!.post.id };
      expect((await repo.list({ limit: 1, after })).map((l) => l.post.id)).toEqual([ids[1]]);
      expect((await repo.list({ limit: 10, projectId: "project-a" })).map((l) => l.post.id)).toEqual([ids[2], ids[0]]);

      expect(await repo.unpublish("project-b", ids[0]!)).toBe(false);
      expect(await repo.unpublish("project-a", ids[0]!)).toBe(true);
      expect(await repo.post(ids[0]!)).toBeNull();
      expect((await repo.post(ids[1]!))?.page.handle).toBe("beta-bakery");
    } finally {
      await close();
    }
  });
});
