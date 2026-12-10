import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { Storyboard } from "@scout/contracts";
import { ReplayProvider } from "@scout/research";
import { MemoryStore, pgliteClient, Rewind } from "@scout/rewind";
import { expect, it, vi } from "vitest";
import { Accounts, WorkspaceInput } from "../src/accounts.js";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { GENERATED_REELS } from "../src/generated-reels.js";
import { applyMigrations } from "../src/migrations.js";
import { MemoryObjectStore } from "../src/object-store.js";
import { MemoryRenders, SqlRenders } from "../src/renders.js";
import { MemoryStoryboards, SqlStoryboards } from "../src/storyboards.js";

it.each(["memory", "postgres"] as const)("lists and serves only the account’s finished reels (%s)", async (store) => {
  const lite = new PGlite();
  await applyMigrations(lite);
  const db = pgliteClient(lite);
  const accounts = new Accounts(db);
  const renders = store === "postgres" ? new SqlRenders(db) : new MemoryRenders();
  const storyboards = store === "postgres" ? new SqlStoryboards(db) : new MemoryStoryboards();
  const objects = new MemoryObjectStore();
  const app = await buildApp({
    auth: { origin: "https://scout.test", supabaseUrl: "https://auth.example", publishableKey: "test" },
    accounts,
    rewind: new Rewind(new MemoryStore()),
    captures: new MemoryCaptures(),
    provider: new ReplayProvider({ origin: "synthetic", capturedAt: "", note: "", tasks: {} }),
    storeKind: store,
    storyboards,
    render: { renders, objects },
  });

  try {
    const owner = randomUUID();
    const other = randomUUID();
    const workspace = async (userId: string, name: string) =>
      (await accounts.create(userId, WorkspaceInput.parse({ accountType: "freelancer", requestId: randomUUID(), name })))!;
    const first = await workspace(owner, "Sweets");
    const second = await workspace(owner, "Café");
    const elsewhere = await workspace(other, "Another account");
    const signIn = async (userId: string) => `__Host-scout-session=${(await accounts.startSession(userId)).token}`;
    const ownerCookie = await signIn(owner);
    const otherCookie = await signIn(other);
    const video = Buffer.from("finished video");
    const poster = Buffer.from("poster");

    const create = async (projectId: string, title: string, finish = true) => {
      const id = randomUUID();
      await storyboards.put(Storyboard.parse({
        id, projectId, investigationId: `inv-${id}`, revision: 1, profileId: "profile-1",
        title, idea: "", language: "en-IN", createdAt: new Date().toISOString(),
        grounding: { verified: 0, dropped: 0 },
        shots: [1, 2, 3].map((n) => ({ n, beat: "hook", seconds: 3, visual: "The café", voiceover: "Visit us." })),
      }));
      const created = await renders.create({ projectId, storyboardId: id }, { perProjectPerDay: 0, perDay: 0 });
      if ("limit" in created) throw Error("Unexpected test render limit");
      const jobId = created.job.id;
      if (finish) {
        const reelKey = `private/${jobId}/reel.mp4`;
        const posterKey = `private/${jobId}/poster.jpg`;
        await objects.put(reelKey, video, "video/mp4");
        await objects.put(posterKey, poster, "image/jpeg");
        await renders.start(jobId);
        await renders.complete(jobId, { reelKey, posterKey, durationSeconds: 30 });
      }
      return jobId;
    };
    const ids: string[] = [];
    for (let index = 0; index < 12; index++) ids.push(await create(first, `Sweets reel ${index + 1}`));
    if (store === "postgres") {
      await db.query("update render_jobs set updated_at = '2026-12-01T10:00:00Z' where project_id = $1", [first]);
    }
    if (store === "memory") await new Promise((resolve) => setTimeout(resolve, 5));
    const newest = await create(second, "The café");
    const pending = await create(second, "Still rendering", false);
    const foreign = await create(elsewhere, "Someone else’s reel");
    const get = (url: string, cookie?: string, headers = {}) => app.inject({ url, headers: cookie ? { cookie, ...headers } : headers });
    expect((await get(GENERATED_REELS)).statusCode).toBe(401);
    expect((await get(`${GENERATED_REELS}/${second}/${newest}/poster.jpg`)).statusCode).toBe(401);
    const page = await get(GENERATED_REELS, ownerCookie, { "x-scout-project": first });
    expect(page.statusCode).toBe(200);
    expect(page.headers["cache-control"]).toBe("private, no-store");
    const result = page.json();
    expect(result.reels[0]).toEqual({
      id: newest, projectId: second, workspace: "Café", title: "The café",
      completedAt: expect.any(String), durationSeconds: 30, hasPoster: true, replay: true,
    });
    expect(result.reels).toHaveLength(12);
    const rest = (await get(`${GENERATED_REELS}?before=${result.before}`, ownerCookie)).json();
    expect(rest.reels).toHaveLength(1);
    expect(rest.before).toBeUndefined();
    expect([...result.reels, ...rest.reels].map((reel) => reel.id).sort()).toEqual([...ids, newest].sort());
    expect((await get(`${GENERATED_REELS}?before=${foreign}`, ownerCookie)).json().reels).toEqual([]);
    expect((await get(GENERATED_REELS, otherCookie)).json().reels.map((reel: { id: string }) => reel.id)).toEqual([foreign]);

    const path = `${GENERATED_REELS}/${second}/${newest}`;
    expect((await get(`${path}/reel.mp4`, otherCookie, { "x-scout-project": second })).statusCode).toBe(404);
    expect((await get(`${GENERATED_REELS}/${second}/${pending}/reel.mp4`, ownerCookie)).statusCode).toBe(404);
    const partial = await get(`${path}/reel.mp4`, ownerCookie, { range: "bytes=2-5" });
    expect(partial.statusCode).toBe(206);
    expect(partial.rawPayload).toEqual(video.subarray(2, 6));
    expect((await get(`${path}/poster.jpg`, ownerCookie)).rawPayload).toEqual(poster);
    expect((await get(`${path}/download.mp4`, ownerCookie)).headers["content-disposition"]).toMatch(/attachment/);
    const signedUrl = vi.fn(async () => "https://media.example/private-reel");
    Object.assign(objects, { signedUrl });
    const signedDownload = await get(`${path}/download.mp4`, ownerCookie);
    expect(signedDownload.statusCode).toBe(302);
    expect(signedDownload.headers.location).toBe("https://media.example/private-reel");
    expect(signedUrl).toHaveBeenCalledWith(`private/${newest}/reel.mp4`, 600, {
      contentType: "video/mp4", downloadAs: "scout-reel.mp4",
    });
    await db.query("delete from project_members where project_id = $1 and user_id = $2", [second, owner]);
    expect((await get(`${path}/reel.mp4`, ownerCookie)).statusCode).toBe(404);
    expect(signedUrl).toHaveBeenCalledTimes(1);
  } finally {
    await app.close();
    await lite.close();
  }
}, 20_000);
