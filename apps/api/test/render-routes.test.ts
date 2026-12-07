import { PGlite } from "@electric-sql/pglite";
import { Storyboard } from "@scout/contracts";
import { ReplayProvider } from "@scout/research";
import { MemoryStore, Rewind, pgliteClient } from "@scout/rewind";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { MemoryObjectStore, type ObjectStore } from "../src/object-store.js";
import { RenderError, type RenderInput, type RenderResult } from "../src/render.js";
import { MemoryRenders, SqlRenders } from "../src/renders.js";
import { readReelLink, signReelLink } from "../src/render-routes.js";
import { MemoryStoryboardImages } from "../src/storyboard-images.js";
import { MemoryStoryboards } from "../src/storyboards.js";

const A = { "x-scout-project": "project-a" };
const B = { "x-scout-project": "project-b" };
const base = "/v1/investigations/inv-1/storyboards/sb-1";
const tools = { ffmpeg: "ffmpeg", fontsDir: "fonts" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yWnkAAAAASUVORK5CYII=", "base64");
const board = Storyboard.parse({
  id: "sb-1", projectId: "project-a", investigationId: "inv-1", revision: 1, profileId: "bp-1", title: "Chai", idea: "", language: "hi-IN",
  createdAt: "2026-11-30T01:00:00Z", grounding: { verified: 0, dropped: 0 },
  shots: [1, 2, 3].map((n) => ({ n, beat: "hook", seconds: 3, visual: `Shot ${n}`, voiceover: "चाय" })),
});
const output = (): RenderResult => ({ reel: Buffer.from("....ftypmp42 reel"), poster: Buffer.from("poster"), durationSeconds: 30 });

async function make(opts: { shots?: number[]; background?: (work: Promise<unknown>) => void; render?: NonNullable<Parameters<typeof buildApp>[0]["render"]> } = {}) {
  const storyboards = new MemoryStoryboards();
  await storyboards.put(board);
  const images = new MemoryStoryboardImages();
  for (const shot of opts.shots ?? [1, 2, 3]) {
    const key = { projectId: "project-a", storyboardId: "sb-1", shot };
    await images.save(key, (await images.claim(key))!, { mimeType: "image/png", bytes: png });
  }
  const objects = new MemoryObjectStore();
  const app = await buildApp({
    rewind: new Rewind(new MemoryStore()), captures: new MemoryCaptures(), storeKind: "memory",
    provider: new ReplayProvider({ origin: "synthetic", capturedAt: "", note: "", tasks: {} }),
    storyboards, storyboardImages: images, background: opts.background, render: { objects, tools, renderer: async () => output(), ...opts.render },
  });
  return { app, objects };
}
type App = Awaited<ReturnType<typeof make>>["app"];
const get = (app: App, url: string, headers = A) => app.inject({ url: `${base}${url}`, headers });
const post = (app: App, url: string, headers = A) => app.inject({ method: "POST", url: `${base}${url}`, headers });
const settled = async (app: App, id: string) => {
  await vi.waitFor(async () => expect(["done", "failed"]).toContain((await get(app, `/render/${id}`)).json().job.status));
  return (await get(app, `/render/${id}`)).json().job;
};

afterEach(() => vi.useRealTimers());

describe("approving a storyboard", () => {
  it("needs a still for every shot, then records the approval for the owner's project only", async () => {
    const { app } = await make({ shots: [1] });
    try {
      expect((await get(app, "/render")).json()).toMatchObject({ available: true, approvedAt: null, job: null });
      const refused = await post(app, "/approve");
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error.message).toMatch(/Missing: shot 2, 3/);
      expect((await post(app, "/approve", B)).statusCode).toBe(404);
      expect((await post(app, "/render")).statusCode).toBe(409);
    } finally {
      await app.close();
    }
    const ready = await make();
    try {
      const first = (await post(ready.app, "/approve")).json().approvedAt;
      expect(first).toMatch(/^\d{4}-/);
      expect((await post(ready.app, "/approve")).json().approvedAt).toBe(first);
      expect((await get(ready.app, "/render", B)).statusCode).toBe(404);
    } finally {
      await ready.app.close();
    }
  });
});

describe("rendering an approved storyboard", () => {
  it("runs in the background, reports progress, stores the reel, serves it to its project and is not repeated", async () => {
    const steps: string[] = [];
    const { app, objects } = await make({ render: { renderer: async (input: RenderInput) => {
      await input.onProgress("Building scene 1 of 3", 40);
      steps.push(`${input.stills.size} stills`);
      return output();
    } } });
    try {
      await post(app, "/approve");
      const started = await post(app, "/render");
      expect(started.statusCode).toBe(202);
      const id: string = started.json().job.id;
      const job = await settled(app, id);
      expect(job).toMatchObject({ status: "done", progress: 100, durationSeconds: 30, error: null });
      expect(steps).toEqual(["3 stills"]);
      expect([...objects.objects.keys()].sort()).toEqual([`reels/project-a/sb-1/${id}/poster.jpg`, `reels/project-a/sb-1/${id}/reel.mp4`]);
      const again = await post(app, "/render");
      expect([again.statusCode, again.json().job.id]).toEqual([200, id]);
      expect((await get(app, "/render")).json()).toMatchObject({ available: true, job: { id, status: "done" } });
      expect((await get(app, `/render/${id}/links`)).json()).toEqual({ links: null, durationSeconds: 30 });
      const file = await get(app, `/render/${id}/file/reel.mp4`);
      expect([file.statusCode, file.headers["content-type"], file.headers["cache-control"]]).toEqual([200, "video/mp4", "private, no-store"]);
      expect(file.rawPayload).toEqual(output().reel);
      expect((await get(app, `/render/${id}/file/poster.jpg`)).headers["content-type"]).toBe("image/jpeg");
      expect((await get(app, `/render/${id}/file/secret.txt`)).statusCode).toBe(404);
      for (const url of [`/render/${id}`, `/render/${id}/links`, `/render/${id}/file/reel.mp4`]) expect((await get(app, url, B)).statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it("hands the browser short-lived links when the store can sign", async () => {
    const objects: ObjectStore = Object.assign(new MemoryObjectStore(), {
      signedUrl: async (key: string, ttl: number, opts?: { downloadAs?: string }) => `https://r2.example/${key}?ttl=${ttl}${opts?.downloadAs ? "&dl=1" : ""}`,
    });
    const { app } = await make({ render: { objects } });
    try {
      await post(app, "/approve");
      const id = (await post(app, "/render")).json().job.id;
      expect((await get(app, `/render/${id}/links`)).statusCode).toBeLessThan(500);
      await settled(app, id);
      const { links } = (await get(app, `/render/${id}/links`)).json();
      expect(links.reel).toBe(`https://r2.example/reels/project-a/sb-1/${id}/reel.mp4?ttl=600`);
      expect(links.download).toContain("&dl=1");
      expect(links.poster).toContain("poster.jpg");
    } finally {
      await app.close();
    }
  });

  it("says why a render failed, lets the owner retry, and enforces the daily caps", async () => {
    let attempt = 0;
    const { app } = await make({ render: { limits: { perProjectPerDay: 2, perDay: 10 }, renderer: async () => {
      attempt += 1;
      if (attempt === 1) throw new RenderError("The voice-over and shot holds need 50 seconds. Shorten the storyboard to fit 44 seconds.");
      if (attempt === 2) throw new Error("ffmpeg crashed: secret internal detail");
      return output();
    } } });
    try {
      await post(app, "/approve");
      const first = await settled(app, (await post(app, "/render")).json().job.id);
      expect(first).toMatchObject({ status: "failed", error: expect.stringMatching(/Shorten the storyboard/) });
      const second = await settled(app, (await post(app, "/render")).json().job.id);
      expect(second.error).toBe("The video couldn’t be made. You can try again.");
      const capped = await post(app, "/render");
      expect([capped.statusCode, capped.json().error.message]).toEqual([429, expect.stringMatching(/today’s video renders for this workspace/)]);
    } finally {
      await app.close();
    }
  });

  it("reports unavailable without storage or ffmpeg, and needs a voice unless it is the replay sample", async () => {
    const none = await make({ render: { objects: undefined as never } });
    try {
      await post(none.app, "/approve");
      expect((await get(none.app, "/render")).json().available).toBe(false);
      expect((await post(none.app, "/render")).statusCode).toBe(503);
    } finally {
      await none.app.close();
    }
    const voices: unknown[] = [];
    const call = (silentVoice: boolean, speak?: () => Promise<null | { bytes: Buffer }>) => make({ render: { silentVoice, speak, renderer: async (input) => {
      voices.push(await input.voice("चाय", "hi-IN"));
      return output();
    } } });
    for (const [silentVoice, expected] of [[true, "done"], [false, "failed"]] as const) {
      const { app } = await call(silentVoice, async () => null);
      try {
        await post(app, "/approve");
        const job = await settled(app, (await post(app, "/render")).json().job.id);
        expect(job.status).toBe(expected);
        if (expected === "failed") expect(job.error).toMatch(/Voice-over needs the AI/);
        else expect(job.step).toMatch(/Replay.*silent/i);
      } finally {
        await app.close();
      }
    }
    expect(voices).toEqual([null]);
  });

  it("fails without uploading on partial narration failure and retries in a new job", async () => {
    const speak = vi.fn()
      .mockResolvedValueOnce({ bytes: Buffer.from("audio") })
      .mockResolvedValueOnce({ bytes: Buffer.alloc(0) })
      .mockRejectedValueOnce(new Error("private provider response"))
      .mockResolvedValue({ bytes: Buffer.from("audio") });
    const { app, objects } = await make({ render: { speak, renderer: async (input) => {
      for (const shot of input.board.shots) await input.voice(shot.voiceover, input.board.language);
      return output();
    } } });
    const put = vi.spyOn(objects, "put");
    try {
      await post(app, "/approve");
      const first = await settled(app, (await post(app, "/render")).json().job.id);
      expect(first).toMatchObject({ status: "failed", error: expect.stringMatching(/empty voice-over/i) });
      expect(put).not.toHaveBeenCalled();
      const second = await settled(app, (await post(app, "/render")).json().job.id);
      expect(second).toMatchObject({ status: "failed", error: expect.stringMatching(/voice-over provider/i) });
      expect(put).not.toHaveBeenCalled();
      const third = await settled(app, (await post(app, "/render")).json().job.id);
      expect(new Set([first.id, second.id, third.id]).size).toBe(3);
      expect(third.status).toBe("done");
      expect(put).toHaveBeenCalledTimes(2);
      expect(speak.mock.calls).toEqual(Array.from({ length: 6 }, () => ["चाय", "hi-IN"]));
    } finally {
      await app.close();
    }
  });

  it("marks a render that stopped reporting as interrupted so it can be retried", async () => {
    const { app } = await make({ render: { renderer: () => new Promise<RenderResult>(() => undefined) } });
    try {
      await post(app, "/approve");
      const id = (await post(app, "/render")).json().job.id;
      await vi.waitFor(async () => expect((await get(app, `/render/${id}`)).json().job.status).toBe("running"));
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(Date.now() + 4 * 60_000);
      expect((await get(app, `/render/${id}`)).json().job).toMatchObject({ status: "failed", error: expect.stringMatching(/took too long or was interrupted/) });
    } finally {
      await app.close();
    }
  });
  it("keeps a timed-out render failed when the old worker finishes after its retry", async () => {
    const work: Promise<unknown>[] = [];
    let finishFirst!: (result: RenderResult) => void;
    const first = new Promise<RenderResult>((resolve) => { finishFirst = resolve; });
    let attempts = 0;
    const { app, objects } = await make({
      background: (task) => { work.push(task); },
      render: { renderer: () => attempts++ === 0 ? first : Promise.resolve(output()) },
    });
    try {
      await post(app, "/approve");
      const id = (await post(app, "/render")).json().job.id;
      await vi.waitFor(() => expect(attempts).toBe(1));
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(Date.now() + 4 * 60_000);
      expect((await get(app, `/render/${id}`)).json().job.status).toBe("failed");

      const retry = await post(app, "/render");
      expect(retry.statusCode).toBe(202);
      const retryId = retry.json().job.id;
      await Promise.all(work.slice(1));
      finishFirst(output());
      await Promise.all(work);
      expect((await get(app, `/render/${id}`)).json().job.status).toBe("failed");
      expect((await get(app, `/render/${id}/file/reel.mp4`)).statusCode).toBe(404);
      expect((await get(app, `/render/${retryId}`)).json().job.status).toBe("done");
      expect(objects.objects.size).toBe(2);
      expect([...objects.objects.keys()].every((key) => key.includes(`/${retryId}/`))).toBe(true);
    } finally {
      finishFirst(output());
      await Promise.all(work);
      await app.close();
    }
  });

});

describe("sending a finished reel on WhatsApp (WA-01)", () => {
  const signing: ObjectStore = Object.assign(new MemoryObjectStore(), {
    signedUrl: async (key: string, ttl: number) => `https://r2.example/${key}?ttl=${ttl}`,
  });
  const finishedReel = async (objects?: ObjectStore) => {
    const { app } = await make({ render: { ...(objects ? { objects } : {}), shareKey: "test-share-key" } });
    await post(app, "/approve");
    const id = (await post(app, "/render")).json().job.id as string;
    await settled(app, id);
    return { app, id };
  };

  it("signs a 7-day link that opens without signing in and redirects to a fresh short-lived video link", async () => {
    const { app, id } = await finishedReel(signing);
    try {
      const shared = await post(app, `/render/${id}/share`);
      expect(shared.statusCode).toBe(200);
      const { path, expiresAt } = shared.json();
      expect(path).toMatch(/^\/v1\/reels\?t=[\w-]+\.[\w-]+$/);
      expect(Date.parse(expiresAt) - Date.now()).toBeGreaterThan(6.9 * 24 * 3600_000);
      const opened = await app.inject({ url: path }); // no workspace header: opened from WhatsApp
      expect(opened.statusCode).toBe(302);
      expect(opened.headers.location).toBe(`https://r2.example/reels/project-a/sb-1/${id}/reel.mp4?ttl=600`);
      expect(opened.headers["cache-control"]).toBe("private, no-store");
      expect(opened.headers["referrer-policy"]).toBe("no-referrer");
      expect((await post(app, `/render/${id}/share`, B)).statusCode).toBe(404); // another workspace cannot mint a link
    } finally {
      await app.close();
    }
  });

  it("refuses a forged, re-pointed or expired link", async () => {
    const { app, id } = await finishedReel(signing);
    try {
      const token = (await post(app, `/render/${id}/share`)).json().path.split("?t=").pop() as string;
      const [body, mac] = token.split(".");
      const otherBody = Buffer.from(JSON.stringify(["project-b", id, Math.floor(Date.now() / 1000) + 3600])).toString("base64url");
      const past = signReelLink("test-share-key", "project-a", id, Math.floor(Date.now() / 1000) - 1);
      for (const bad of [`${otherBody}.${mac}`, `${body}.${mac!.slice(1)}x`, signReelLink("wrong-key", "project-a", id, 4e9), past, "nonsense", `${token}.extra`]) {
        const res = await app.inject({ url: `/v1/reels?t=${encodeURIComponent(bad)}` });
        expect(res.statusCode).toBe(404);
        expect(res.json().error.message).toMatch(/expired or doesn’t exist/);
      }
      expect(readReelLink("test-share-key", token)).toEqual({ projectId: "project-a", jobId: id });
      expect(readReelLink("test-share-key", token, Date.now() + 8 * 24 * 3600_000)).toBeNull();
    } finally {
      await app.close();
    }
  });

  it("serves single ranges from a shared reel when the store cannot sign", async () => {
    const { app, id } = await finishedReel();
    try {
      const { path } = (await post(app, `/render/${id}/share`)).json();
      const whole = (await app.inject({ url: path })).rawPayload;
      expect(whole.length).toBeGreaterThan(8);
      for (const [range, start, end] of [
        ["bytes=0-1", 0, 1],
        ["bytes=4-", 4, whole.length - 1],
        ["bytes=-4", whole.length - 4, whole.length - 1],
      ] as const) {
        const slice = await app.inject({ url: path, headers: { range } });
        expect(slice.statusCode).toBe(206);
        expect(slice.headers["accept-ranges"]).toBe("bytes");
        expect(slice.headers["content-range"]).toBe(`bytes ${start}-${end}/${whole.length}`);
        expect(slice.headers["cache-control"]).toBe("private, no-store");
        expect(slice.rawPayload).toEqual(whole.subarray(start, end + 1));
      }
      const missing = await app.inject({ url: path, headers: { range: `bytes=${whole.length}-` } });
      expect(missing.statusCode).toBe(416);
      expect(missing.headers["content-range"]).toBe(`bytes */${whole.length}`);
      const multiple = await app.inject({ url: path, headers: { range: "bytes=0-1,4-5" } });
      expect(multiple.statusCode).toBe(200);
      expect(multiple.rawPayload).toEqual(whole);
      const conditional = await app.inject({ url: path, headers: { range: "bytes=0-1", "if-range": '"older"' } });
      expect(conditional.statusCode).toBe(200);
      expect(conditional.rawPayload).toEqual(whole);
    } finally {
      await app.close();
    }
  });

  it("sends the video itself when the store cannot sign links", async () => {
    const { app, id } = await finishedReel();
    try {
      const opened = await app.inject({ url: (await post(app, `/render/${id}/share`)).json().path });
      expect(opened.statusCode).toBe(200);
      expect(opened.headers["content-type"]).toBe("video/mp4");
      expect(opened.rawPayload.toString()).toContain("ftypmp42");
    } finally {
      await app.close();
    }
  });
});

describe("render jobs in SQL", () => {
  it("allows one render in flight per storyboard, counts the day's renders, and keeps projects apart", async () => {
    const lite = new PGlite();
    try {
      const db = pgliteClient(lite as never);
      await db.query("create table projects (id text primary key, name text)");
      await db.query("insert into projects values ('project-a', 'a'), ('project-b', 'b')");
      const renders = new SqlRenders(db);
      const key = { projectId: "project-a", storyboardId: "sb-1" };
      expect(await renders.approvedAt(key)).toBeNull();
      const approved = await renders.approve(key);
      expect(await renders.approve(key)).toBe(approved);

      const unlimited = { perProjectPerDay: 0, perDay: 0 };
      const admission = await renders.create(key, unlimited);
      if (!("job" in admission)) throw new Error("Unexpected exhausted quota");
      const { job, created } = admission;
      expect(created).toBe(true);
      const full = { perProjectPerDay: 1, perDay: 1 };
      expect(await renders.create(key, full)).toMatchObject({ created: false, job: { id: job.id } });
      expect(await renders.get("project-b", job.id)).toBeNull();
      expect(await renders.start(job.id)).toBe(true);
      expect(await renders.start(job.id)).toBe(false);
      await renders.progress(job.id, "Building scene 1 of 3", 45);
      expect(await renders.get("project-a", job.id)).toMatchObject({ status: "running", step: "Building scene 1 of 3", progress: 45 });
      await renders.complete(job.id, { reelKey: "r.mp4", posterKey: "p.jpg", durationSeconds: 31.5 });
      await renders.fail(job.id, "late failure is ignored");
      expect(await renders.latest(key)).toMatchObject({ status: "done", reelKey: "r.mp4", posterKey: "p.jpg", durationSeconds: 31.5, error: null });

      expect(await renders.create(key, full)).toMatchObject({ created: false, job: { id: job.id } });

      const retryKey = { ...key, storyboardId: "sb-2" };
      const firstTry = await renders.create(retryKey, unlimited);
      if (!("job" in firstTry)) throw new Error("Unexpected exhausted quota");
      await renders.fail(firstTry.job.id, "nope");
      expect((await renders.latest(retryKey))?.status).toBe("failed");
      expect(await renders.create(retryKey, full)).toEqual({ limit: "workspace" });

      // A separate repository instance must take the same global lock.
      const other = new SqlRenders(db);
      await other.approvedAt(key);
      const remaining = { perProjectPerDay: 0, perDay: 3 };
      const results = await Promise.all([
        renders.create(retryKey, remaining),
        other.create({ projectId: "project-b", storyboardId: "sb-9" }, remaining),
      ]);
      expect(results.filter((result) => "job" in result && result.created)).toHaveLength(1);
      expect(results).toContainEqual({ limit: "global" });
      expect(await renders.countToday()).toBe(3);
      expect(await new MemoryRenders().countToday()).toBe(0);
    } finally {
      await lite.close();
    }
  });
});


describe.each(["memory", "sql"] as const)("render terminal transitions in %s", (kind) => {
  it("does not expire a job whose heartbeat is newer than the cutoff", async () => {
    const lite = kind === "sql" ? new PGlite() : undefined;
    try {
      const db = lite ? pgliteClient(lite as never) : undefined;
      if (db) {
        await db.query("create table projects (id text primary key)");
        await db.query("insert into projects values ('project-a')");
      }
      const renders = db ? new SqlRenders(db) : new MemoryRenders();
      const { app } = await make({ render: { renders, renderer: () => new Promise<RenderResult>(() => undefined) } });
      try {
        await post(app, "/approve");
        const id = (await post(app, "/render")).json().job.id;
        await vi.waitFor(async () => expect((await renders.get("project-a", id))?.status).toBe("running"));
        await renders.progress(id, "Fresh heartbeat", 50);
        await renders.fail(id, "Expired", new Date(0).toISOString());
        expect(await renders.get("project-a", id)).toMatchObject({ status: "running", step: "Fresh heartbeat" });
        await renders.fail(id, "Expired", new Date("2100-01-01").toISOString());
        expect(await renders.get("project-a", id)).toMatchObject({ status: "failed", error: "Expired" });
        expect(await renders.complete(id, { reelKey: "r", posterKey: "p", durationSeconds: 30 })).toBe(false);
        expect(await renders.get("project-a", id)).toMatchObject({ status: "failed", reelKey: null, posterKey: null, error: "Expired" });
      } finally {
        await app.close();
      }
    } finally {
      await lite?.close();
    }
  });
});
