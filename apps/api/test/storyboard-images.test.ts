import { describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { Storyboard } from "@scout/contracts";
import { geminiImageProvider } from "@scout/creative";
import { ReplayProvider } from "@scout/research";
import { MemoryStore, Rewind, pgliteClient } from "@scout/rewind";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { createMemorySpendGuard } from "../src/live-guard.js";
import { MemoryStoryboards } from "../src/storyboards.js";
import { SqlStoryboardImages } from "../src/storyboard-images.js";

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
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent");
    expect(request?.signal).toBe(signal);
    expect(JSON.parse(String(request?.body))).toMatchObject({
      generationConfig: { candidateCount: 1, responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "9:16", imageSize: "1K" } },
      contents: [{ parts: [{ text: expect.stringContaining("A silver platter") }] }],
    });
  });
});
