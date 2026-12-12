import { describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { Storyboard } from "@scout/contracts";
import { geminiImageProvider } from "@scout/creative";
import { ReplayProvider } from "@scout/research";
import { MemoryStore, Rewind, pgliteClient } from "@scout/rewind";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { createMemorySpendGuard } from "../src/live-guard.js";
import { MemoryStoryboards } from "../src/storyboards.js";
import { MemoryObjectStore, type ObjectStore } from "../src/object-store.js";
import { LEASE_SECONDS, MemoryStoryboardImages, SqlStoryboardImages } from "../src/storyboard-images.js";
import { GENERATE_MS, PROMPT_MS } from "../src/creative-images.js";
import { MemoryBusinessPhotos, photoId } from "../src/business-photos.js";
import type { ProfileRepo } from "../src/profiles.js";

const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yWnkAAAAASUVORK5CYII=";
const image = { mimeType: "image/png" as const, bytes: Buffer.from(png, "base64") };
const A = { "x-scout-project": "project-a" };
const B = { "x-scout-project": "project-b" };
const path = "/v1/investigations/inv-1/storyboards/sb-1/images";
const board = Storyboard.parse({
  id: "sb-1", projectId: "project-a", investigationId: "inv-1", revision: 1, profileId: "bp-1",
  title: "One storyboard", idea: "", language: "en-IN", createdAt: "2026-11-30T01:00:00Z",
  grounding: { verified: 0, dropped: 0 },
  shots: [1, 2, 3].map((n) => ({ n, beat: "hook", seconds: 3, visual: `Shot ${n} directions`, voiceover: "A line" })),
});

describe("storyboard stills", () => {
  it("sends the written prompt to the image renderer and releases the allowance if writing fails", async () => {
    const storyboards = new MemoryStoryboards();
    await storyboards.put(board);
    const generate = vi.fn(async () => image);
    const writeShot = vi.fn().mockRejectedValueOnce(new Error("Prompt timed out")).mockResolvedValue("A close-up of the brass tray");
    const app = await buildApp({
      rewind: new Rewind(new MemoryStore()), captures: new MemoryCaptures(), storeKind: "memory",
      provider: new ReplayProvider({ origin: "synthetic", capturedAt: "", note: "", tasks: {} }),
      storyboards, imageGeneration: { provider: { generate }, spend: createMemorySpendGuard(100_000) },
      creativePrompting: { storyboard: { name: "test", write: vi.fn() }, writeShot },
    });
    try {
      const start = () => app.inject({ method: "POST", url: `${path}/1`, headers: A });
      expect((await start()).statusCode).toBe(502);
      expect(generate).not.toHaveBeenCalled();
      expect((await start()).statusCode).toBe(201);
      expect(writeShot).toHaveBeenCalledWith("image", board.shots[0], expect.any(AbortSignal), expect.objectContaining({
        reel: expect.objectContaining({ title: board.title, shots: expect.arrayContaining([expect.objectContaining({ n: 1, voiceover: board.shots[0]!.voiceover })]) }),
        owner: [], frames: [],
      }));
      expect(generate).toHaveBeenCalledWith("A close-up of the brass tray", expect.any(AbortSignal));
      expect((await start()).statusCode).toBe(200);
      expect(writeShot).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });

  it("shows the prompt writer the whole script, the business, the owner's photos and the earlier stills, and gives the image model the same pictures", async () => {
    const storyboards = new MemoryStoryboards();
    await storyboards.put(board);
    const shop = { mimeType: "image/jpeg" as const, bytes: Buffer.from("the shop counter") };
    const photos = new MemoryBusinessPhotos();
    const key = { projectId: "project-a", profileId: "bp-1" };
    await photos.add(key, "upload", shop);
    await photos.setReferences(key, [photoId(shop.bytes)], true);
    const stills = new MemoryStoryboardImages();
    const first = { mimeType: "image/png" as const, bytes: Buffer.from("frame of shot 1") };
    const lease = await stills.claim({ projectId: "project-a", storyboardId: "sb-1", shot: 1 });
    await stills.save({ projectId: "project-a", storyboardId: "sb-1", shot: 1 }, lease!, first);
    const profiles = { latest: async () => ({ id: "bp-1", name: "Ajanta Sweets", category: "sweet shop", offerings: ["Kaju katli"], location: { city: "Bareilly" } }) } as unknown as ProfileRepo;
    const generate = vi.fn(async () => image);
    const writeShot = vi.fn().mockResolvedValue("The same brass tray of kaju katli, now held out to the camera");
    const app = await buildApp({
      rewind: new Rewind(new MemoryStore()), captures: new MemoryCaptures(), storeKind: "memory",
      provider: new ReplayProvider({ origin: "synthetic", capturedAt: "", note: "", tasks: {} }),
      storyboards, storyboardImages: stills, businessPhotos: photos, profiles,
      imageGeneration: { provider: { generate }, spend: createMemorySpendGuard(100_000) },
      creativePrompting: { storyboard: { name: "test", write: vi.fn() }, writeShot },
    });
    try {
      expect((await app.inject({ method: "POST", url: `${path}/2`, headers: A })).statusCode).toBe(201);
      const [, shot, , context] = writeShot.mock.calls[0]!;
      expect(shot).toMatchObject({ n: 2, voiceover: "A line" });
      expect(context.reel.shots.map((s: { n: number }) => s.n)).toEqual([1, 2, 3]);
      expect(context.business).toMatchObject({ name: "Ajanta Sweets", city: "Bareilly", offerings: ["Kaju katli"] });
      expect(context.direction.place).toBe("Bareilly, India");
      expect(context.owner).toEqual([shop]);
      expect(context.frames).toEqual([{ role: "earlier", shot: 1, image: first }]);
      expect(generate).toHaveBeenCalledWith("The same brass tray of kaju katli, now held out to the camera", expect.any(AbortSignal), [shop], [first]);
    } finally {
      await app.close();
    }
  });

  it("holds a shot's claim for longer than writing its prompt and painting it together", () => {
    // A second request may only take the shot after the first has certainly stopped, or the same still is paid for twice.
    expect(LEASE_SECONDS * 1000).toBeGreaterThanOrEqual(PROMPT_MS + GENERATE_MS + 30_000);
  });

  it("gives no business brief for a storyboard made for another profile than the latest", async () => {
    const storyboards = new MemoryStoryboards();
    await storyboards.put(board);
    const profiles = { latest: async () => ({ id: "bp-2", name: "Another shop", offerings: ["Shoes"], location: { city: "Pune" } }) } as unknown as ProfileRepo;
    const writeShot = vi.fn().mockResolvedValue("A close-up of the tray");
    const app = await buildApp({
      rewind: new Rewind(new MemoryStore()), captures: new MemoryCaptures(), storeKind: "memory",
      provider: new ReplayProvider({ origin: "synthetic", capturedAt: "", note: "", tasks: {} }),
      storyboards, profiles, imageGeneration: { provider: { generate: vi.fn(async () => image) }, spend: createMemorySpendGuard(100_000) },
      creativePrompting: { storyboard: { name: "test", write: vi.fn() }, writeShot },
    });
    try {
      expect((await app.inject({ method: "POST", url: `${path}/1`, headers: A })).statusCode).toBe(201);
      const context = writeShot.mock.calls[0]![3];
      expect(context.reel.title).toBe(board.title);
      expect(context.business).toBeUndefined();
      expect(context.direction).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it("claims, saves and serves only in-project shots and charges one reservation per generated still", async () => {
    const storyboards = new MemoryStoryboards();
    await storyboards.put(board);
    let complete!: () => void;
    const generate = vi.fn(async () => {
      await new Promise<void>((resolve) => { complete = resolve; });
      return image;
    });
    const app = await buildApp({
      rewind: new Rewind(new MemoryStore()), captures: new MemoryCaptures(), storeKind: "memory",
      provider: new ReplayProvider({ origin: "synthetic", capturedAt: "", note: "", tasks: {} }),
      storyboards, imageGeneration: { provider: { generate }, spend: createMemorySpendGuard(100_000) },
    });
    const read = (url: string, headers = A) => app.inject({ url, headers });
    const write = (url: string, headers = A) => app.inject({ method: "POST", url, headers });
    expect((await read(path)).json()).toEqual({ available: true, ready: [] });
    expect((await write(`${path}/1`, B)).statusCode).toBe(404);
    expect((await write(`${path}/7`)).statusCode).toBe(404);
    const first = write(`${path}/1`);
    await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
    try {
      expect((await write(`${path}/1`)).statusCode).toBe(409);
    } finally {
      complete();
    }
    expect((await first).statusCode).toBe(201);
    expect(generate).toHaveBeenCalledWith("Shot 1 directions", expect.any(AbortSignal));
    expect((await write(`${path}/1`)).statusCode).toBe(200);
    expect((await write(`${path}/2`)).statusCode).toBe(429);
    expect(generate).toHaveBeenCalledTimes(1);
    expect((await read(path)).json()).toEqual({ available: true, ready: [1] });
    expect((await read(`${path}/1`, B)).statusCode).toBe(404);
    const saved = await read(`${path}/1`);
    expect(saved.headers["content-type"]).toBe("image/png");
    expect(saved.headers["cache-control"]).toBe("private, no-store");
    expect(saved.rawPayload).toEqual(image.bytes);
    await app.close();
  });

  it("persists bytes and rejects a stale lease across SQL repository instances", async () => {
    const lite = new PGlite();
    try {
      const db = pgliteClient(lite as never);
      const one = new SqlStoryboardImages(db);
      const two = new SqlStoryboardImages(db);
      const key = { projectId: "project-a", storyboardId: "sb-1", shot: 1 };
      const old = await one.claim(key);
      expect(old).toBeTruthy();
      expect(await two.claim(key)).toBeNull();
      await db.query("update storyboard_images set expires_at = now() - interval '1 second'");
      const current = await two.claim(key);
      expect(current).toBeTruthy();
      expect(await one.save(key, old!, image)).toBe(false);
      await one.release(key, old!);
      expect(await two.save(key, current!, image)).toBe(true);
      await two.release(key, current!);
      expect(await one.get(key)).toEqual(image);
      expect(await one.list(key)).toEqual([1]);
      expect(await one.get({ ...key, projectId: "project-b" })).toBeNull();
      expect(await one.claim(key)).toBeNull();
    } finally {
      await lite.close();
    }
  });

  it("uses the documented Gemini image request and parses only raster output", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ candidates: [{ content: { parts: [
      { inlineData: { mimeType: "image/svg+xml", data: png } },
      { inlineData: { mimeType: "image/png", data: png } },
    ] } }] }));
    const signal = new AbortController().signal;
    expect(await geminiImageProvider("stub-key", fetchImpl).generate("A silver platter", signal)).toEqual(image);
    const [url, request] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent");
    expect(request?.signal).toBe(signal);
    expect(JSON.parse(String(request?.body))).toMatchObject({
      generationConfig: { candidateCount: 1, responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "9:16", imageSize: "1K" } },
      contents: [{ parts: [{ text: expect.stringContaining("A silver platter") }] }],
    });
  });
});

describe("storyboard stills in object storage", () => {
  const key = { projectId: "project-a", storyboardId: "sb-1", shot: 1 };
  const withDb = async (run: (db: ReturnType<typeof pgliteClient>) => Promise<void>) => {
    const lite = new PGlite();
    try {
      await run(pgliteClient(lite as never));
    } finally {
      await lite.close();
    }
  };
  const saved = async (images: SqlStoryboardImages) => {
    const token = (await images.claim(key))!;
    expect(await images.save(key, token, image)).toBe(true);
  };

  it("stores a generated still as an object and serves it only to its own project", () => withDb(async (db) => {
    const objects = new MemoryObjectStore();
    const storyboards = new MemoryStoryboards();
    await storyboards.put(board);
    const app = await buildApp({
      rewind: new Rewind(new MemoryStore()), captures: new MemoryCaptures(), storeKind: "memory",
      provider: new ReplayProvider({ origin: "synthetic", capturedAt: "", note: "", tasks: {} }),
      storyboards, storyboardImages: new SqlStoryboardImages(db, objects), mediaKind: "r2",
      imageGeneration: { provider: { generate: async () => image }, spend: createMemorySpendGuard(100_000) },
    });
    expect((await app.inject({ url: "/v1/health" })).json().media).toBe("r2");
    expect((await app.inject({ method: "POST", url: `${path}/1`, headers: A })).statusCode).toBe(201);
    const [row] = (await db.query<{ bytes: unknown; object_key: string; size_bytes: number; mime_type: string }>(
      "select bytes, object_key, size_bytes, mime_type from storyboard_images")).rows;
    expect(row).toMatchObject({ bytes: null, size_bytes: image.bytes.length, mime_type: "image/png" });
    expect(row!.object_key).toMatch(/^stills\/project-a\/sb-1\/1-[0-9a-f-]{36}\.png$/);
    expect([...objects.objects.keys()]).toEqual([row!.object_key]);
    expect((await app.inject({ url: `${path}/1`, headers: A })).rawPayload).toEqual(image.bytes);
    expect((await app.inject({ url: `${path}/1`, headers: B })).statusCode).toBe(404);
    await app.close();
  }));

  it("moves a still saved in Postgres into object storage the first time it is read", () => withDb(async (db) => {
    await saved(new SqlStoryboardImages(db));
    const inline = () => db.query("select bytes is not null as inline, object_key from storyboard_images");
    expect((await inline()).rows).toEqual([{ inline: true, object_key: null }]);
    const objects = new MemoryObjectStore();
    const images = new SqlStoryboardImages(db, objects);
    expect(await images.get(key)).toEqual(image);
    expect((await inline()).rows).toEqual([{ inline: false, object_key: "stills/project-a/sb-1/1-legacy.png" }]);
    expect(objects.objects.get("stills/project-a/sb-1/1-legacy.png")?.bytes).toEqual(image.bytes);
    expect(await images.get(key)).toEqual(image);
    expect(await images.list(key)).toEqual([1]);
    await expect(new SqlStoryboardImages(db).get(key)).rejects.toThrow(/object storage/);
  }));

  it("keeps a paid image in Postgres when the upload fails and removes an upload that lost its lease", () => withDb(async (db) => {
    const warn = vi.fn();
    const down: ObjectStore = { put: async () => { throw new Error("R2 is down"); }, get: async () => null, delete: async () => {} };
    await saved(new SqlStoryboardImages(db, down, warn));
    expect(warn).toHaveBeenCalledWith(expect.any(Error), expect.stringContaining("keeping it in Postgres"));
    expect((await db.query("select bytes is not null as inline from storyboard_images")).rows).toEqual([{ inline: true }]);
    expect(await new SqlStoryboardImages(db, down, warn).get(key)).toEqual(image);
    await db.query("delete from storyboard_images");

    const objects = new MemoryObjectStore();
    const images = new SqlStoryboardImages(db, objects);
    const stale = (await images.claim(key))!;
    await db.query("update storyboard_images set expires_at = now() - interval '1 second'");
    const current = (await images.claim(key))!;
    expect(await images.save(key, stale, image)).toBe(false);
    expect(objects.objects.size).toBe(0);
    expect(await images.save(key, current, image)).toBe(true);
    expect(objects.objects.size).toBe(1);
  }));

  it("removes a replaced still and its object, and voids a lease still in flight", () => withDb(async (db) => {
    const objects = new MemoryObjectStore();
    const images = new SqlStoryboardImages(db, objects);
    await saved(images);
    await images.remove(key);
    expect(await images.list(key)).toEqual([]);
    expect(objects.objects.size).toBe(0);
    const token = (await images.claim(key))!;
    await images.remove(key);
    expect(await images.save(key, token, image)).toBe(false);
    expect(objects.objects.size).toBe(0);
  }));

  it("clears a pointer whose object has gone so the shot can be generated again", () => withDb(async (db) => {
    const warn = vi.fn();
    const objects = new MemoryObjectStore();
    const images = new SqlStoryboardImages(db, objects, warn);
    await saved(images);
    expect(await images.claim(key)).toBeNull();
    objects.objects.clear();
    expect(await images.get(key)).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.any(Error), expect.stringContaining("missing from object storage"));
    expect(await images.list(key)).toEqual([]);
    expect(await images.claim(key)).toBeTruthy();
  }));
});
