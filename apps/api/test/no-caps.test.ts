import { PGlite } from "@electric-sql/pglite";
import { Storyboard } from "@scout/contracts";
import { ReplayProvider } from "@scout/research";
import { MemoryStore, Rewind, pgliteClient } from "@scout/rewind";
import { describe, expect, it } from "vitest";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createMemorySpendGuard, createSqlSpendGuard } from "../src/live-guard.js";
import { MemoryObjectStore } from "../src/object-store.js";
import { RenderError } from "../src/render.js";
import { MemoryStoryboardImages } from "../src/storyboard-images.js";
import { MemoryStoryboards } from "../src/storyboards.js";

describe("a cap of 0 means no cap", () => {
  it("is accepted for the generation caps, and a number between 1 and 99999 is still refused", () => {
    expect(loadConfig({ GEMINI_IMAGE_DAILY_CAP_MICRO_USD: "0", GEMINI_VIDEO_DAILY_CAP_MICRO_USD: "0", RENDER_PER_PROJECT_PER_DAY: "0", RENDER_PER_DAY: "0" }))
      .toMatchObject({ GEMINI_IMAGE_DAILY_CAP_MICRO_USD: 0, GEMINI_VIDEO_DAILY_CAP_MICRO_USD: 0, RENDER_PER_PROJECT_PER_DAY: 0, RENDER_PER_DAY: 0 });
    expect(() => loadConfig({ GEMINI_IMAGE_DAILY_CAP_MICRO_USD: "50000" })).toThrow(/Use 0 for no cap/);
    // The Treg research cap: 0 is accepted, and bootstrap only builds a guard for a positive value, so 0 is uncapped like unset.
    expect(loadConfig({ LIVE_DAILY_COST_MICRO_USD: "0" }).LIVE_DAILY_COST_MICRO_USD).toBe(0);
    expect(loadConfig({ LIVE_DAILY_COST_MICRO_USD: "" }).LIVE_DAILY_COST_MICRO_USD).toBeUndefined();
    expect(loadConfig({}).GEMINI_IMAGE_DAILY_CAP_MICRO_USD).toBe(100_000);
  });

  it("never refuses in memory, but a real cap still does", async () => {
    const open = createMemorySpendGuard(0);
    for (let i = 0; i < 25; i += 1) expect(await open.reserve(100_000)).not.toBeNull();
    const capped = createMemorySpendGuard(100_000);
    expect(await capped.reserve(100_000)).not.toBeNull();
    expect(await capped.reserve(100_000)).toBeNull();
  });

  it("never refuses in the database, keeps counting, and is not stopped by an unreachable counter", async () => {
    const lite = new PGlite();
    try {
      const db = pgliteClient(lite as never);
      const open = createSqlSpendGuard(db, 0, Date.now, "gemini-image-cost");
      const tickets = [];
      for (let i = 0; i < 12; i += 1) tickets.push(await open.reserve(100_000));
      expect(tickets.every(Boolean)).toBe(true);
      const day = new Date().toISOString().slice(0, 10);
      expect((await db.query<{ n: number }>("select n from ai_usage where bucket = $1", [`gemini-image-cost:${day}`])).rows[0]?.n).toBe(1_200_000);
      await tickets[0]!.settle(0);
      expect((await db.query<{ n: number }>("select n from ai_usage where bucket = $1", [`gemini-image-cost:${day}`])).rows[0]?.n).toBe(1_100_000);
    } finally {
      await lite.close();
    }
    const down = { query: async () => { throw new Error("EMAXCONNSESSION: max clients reached"); } } as never;
    expect(await createSqlSpendGuard(down, 0).reserve(100_000)).not.toBeNull();
    expect(await createSqlSpendGuard(down, 1_000_000).reserve(100_000)).toBeNull();
  });
});

describe("render limits of 0 mean unlimited", () => {
  const board = Storyboard.parse({
    id: "sb-1", projectId: "project-a", investigationId: "inv-1", revision: 1, profileId: "bp-1", title: "Chai", idea: "", language: "hi-IN",
    createdAt: "2026-11-30T01:00:00Z", grounding: { verified: 0, dropped: 0 },
    shots: [1, 2, 3].map((n) => ({ n, beat: "hook", seconds: 3, visual: `Shot ${n}`, voiceover: "चाय" })),
  });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yWnkAAAAASUVORK5CYII=", "base64");
  const A = { "x-scout-project": "project-a" };
  const base = "/v1/investigations/inv-1/storyboards/sb-1";

  async function run(limits: { perProjectPerDay: number; perDay: number }, tries: number) {
    const storyboards = new MemoryStoryboards();
    await storyboards.put(board);
    const images = new MemoryStoryboardImages();
    for (const shot of [1, 2, 3]) {
      const key = { projectId: "project-a", storyboardId: "sb-1", shot };
      await images.save(key, (await images.claim(key))!, { mimeType: "image/png", bytes: png });
    }
    const app = await buildApp({
      rewind: new Rewind(new MemoryStore()), captures: new MemoryCaptures(), storeKind: "memory",
      provider: new ReplayProvider({ origin: "synthetic", capturedAt: "", note: "", tasks: {} }),
      storyboards, storyboardImages: images,
      render: { objects: new MemoryObjectStore(), tools: { ffmpeg: "ffmpeg", fontsDir: "fonts" }, limits, renderer: async () => { throw new RenderError("try again"); } },
    });
    try {
      await app.inject({ method: "POST", url: `${base}/approve`, headers: A });
      const codes: number[] = [];
      for (let i = 0; i < tries; i += 1) {
        const res = await app.inject({ method: "POST", url: `${base}/render`, headers: A });
        codes.push(res.statusCode);
        const id = res.json().job?.id;
        for (let wait = 0; id && wait < 50; wait += 1) {
          if (["done", "failed"].includes((await app.inject({ url: `${base}/render/${id}`, headers: A })).json().job.status)) break;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
      }
      return codes;
    } finally {
      await app.close();
    }
  }

  it("lets a workspace render as many times as it likes with no limit, and still stops at a real one", async () => {
    expect(await run({ perProjectPerDay: 0, perDay: 0 }, 6)).toEqual([202, 202, 202, 202, 202, 202]);
    expect(await run({ perProjectPerDay: 2, perDay: 0 }, 4)).toEqual([202, 202, 429, 429]);
  });
});
