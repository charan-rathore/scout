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

import { createMemorySpendGuard } from "../src/live-guard.js";

afterEach(() => vi.useRealTimers());

describe("a slow AI clip does not make a live render look dead", () => {
  it("keeps the job running while one clip takes longer than the 3-minute stale limit, then finishes it", async () => {
    const work: Promise<unknown>[] = [];
    let finishClip!: (bytes: Buffer) => void;
    const clip = new Promise<Buffer>((resolve) => { finishClip = resolve; });
    const provider = { microUsdPerSecond: 1, generate: () => clip };
    const { app } = await make({
      background: (task) => { work.push(task); },
      render: {
        motion: { provider, spend: createMemorySpendGuard(10_000_000) },
        renderer: async (input: RenderInput) => {
          await input.onProgress("Animating shot 1 of 3", 20);
          await input.clip!(board.shots[0]!, { bytes: png, mimeType: "image/png" }, 3);
          return output();
        },
      },
    });
    try {
      vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
      await post(app, "/approve");
      const id = (await post(app, "/render")).json().job.id;
      await vi.advanceTimersByTimeAsync(50);
      expect((await get(app, `/render/${id}`)).json().job.status).toBe("running");
      // 4 minutes of a single provider call, polled by the page every few seconds.
      for (let i = 0; i < 8; i++) {
        await vi.advanceTimersByTimeAsync(30_000);
        await get(app, `/render/${id}`);
      }
      expect((await get(app, `/render/${id}`)).json().job.status).toBe("running");
      finishClip(Buffer.from("clip"));
      await Promise.all(work);
      expect((await get(app, `/render/${id}`)).json().job.status).toBe("done");
    } finally {
      finishClip(Buffer.from("clip"));
      await Promise.all(work);
      await app.close();
    }
  });
});
