import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Storyboard } from "@scout/contracts";
import { ReplayProvider } from "@scout/research";
import { MemoryStore, Rewind } from "@scout/rewind";
import { describe, expect, it, vi } from "vitest";
import { buildApp, MemoryCaptures } from "../src/app.js";
import type { ShotPromptWriter } from "../src/ai/openai-creative.js";
import { createMemorySpendGuard, type SpendGuard } from "../src/live-guard.js";
import { MemoryObjectStore } from "../src/object-store.js";
import { ClipError, type ClipProvider, type ClipRequest } from "../src/omni.js";
import type { ReelMedia } from "../src/render-routes.js";
import { RenderError, findFfmpeg, findFontsDir, renderReel, type RenderInput, type RenderResult, type Still } from "../src/render.js";
import { MemoryStoryboardImages } from "../src/storyboard-images.js";
import { MemoryStoryboards } from "../src/storyboards.js";

const exec = promisify(execFile);
const ffmpeg = await findFfmpeg();
const fontsDir = await findFontsDir();
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yWnkAAAAASUVORK5CYII=", "base64");

const board = Storyboard.parse({
  id: "sb-1", projectId: "project-a", investigationId: "inv-1", revision: 1, profileId: "bp-1", title: "Chai", idea: "", language: "hi-IN",
  createdAt: "2026-11-30T01:00:00Z", grounding: { verified: 0, dropped: 0 },
  shots: [1, 2, 3].map((n) => ({ n, beat: "hook", seconds: 3, visual: `Steam rises from cup ${n}`, voiceover: "चाय" })),
});

describe.skipIf(!ffmpeg || !fontsDir)("renderReel with AI clips (real ffmpeg)", () => {
  it("uses a clip for a shot, holds a short clip on its last frame, and keeps the still where there is no clip", async () => {
    const dir = await mkdtemp(join(tmpdir(), "scout-motion-test-"));
    try {
      const make = async (name: string, args: string[]) => {
        await exec(ffmpeg!, ["-hide_banner", "-loglevel", "error", "-y", ...args, join(dir, name)]);
        return readFile(join(dir, name));
      };
      const still = await make("still.png", ["-f", "lavfi", "-i", "color=c=0xcc5500:s=1080x1920", "-frames:v", "1"]);
      const wav = await make("voice.wav", ["-f", "lavfi", "-i", "sine=frequency=220:duration=2.4"]);
      // A 4 second clip with a loud 1 kHz audio track, to prove the clip's own sound is never used.
      const clip = await make("clip.mp4", ["-f", "lavfi", "-i", "testsrc2=s=360x640:r=24:d=4", "-f", "lavfi", "-i", "sine=frequency=1000:duration=4", "-shortest", "-pix_fmt", "yuv420p"]);
      const asked: Array<[number, number]> = [];
      const steps: Array<[string, number]> = [];
      const input: RenderInput = {
        board, ffmpeg: ffmpeg!, fontsDir: fontsDir!,
        stills: new Map(board.shots.map((shot): [number, Still] => [shot.n, { bytes: still, mimeType: "image/png" }])),
        voice: async () => ({ bytes: wav }),
        clip: async (shot, _still, seconds) => {
          asked.push([shot.n, Math.round(seconds)]);
          return shot.n === 3 ? null : clip;
        },
        onProgress: (step, percent) => { steps.push([step, percent]); },
      };
      const out = await renderReel(input);
      expect(out.durationSeconds).toBeCloseTo(15, 1);
      expect(asked.sort()).toEqual([[1, 5], [2, 5], [3, 5]]);
      const percents = steps.map(([, p]) => p);
      expect(percents).toEqual([...percents].sort((a, b) => a - b));
      expect(steps.map(([s]) => s)).toEqual(expect.arrayContaining(["Animating shot 1 of 3", "Building scene 3 of 3", "Finishing"]));

      expect(out.reel.subarray(4, 8).toString()).toBe("ftyp");

      // The clips carry a loud 1 kHz tone. With a silent voice-over the finished audio must be silent: the clip's own sound is never used.
      const silent = await make("silent.wav", ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", "2.4"]);
      const quiet = await renderReel({ ...input, voice: async () => ({ bytes: silent }), clip: async () => clip });
      await writeFile(join(dir, "quiet.mp4"), quiet.reel);
      const { stderr } = await exec(ffmpeg!, ["-hide_banner", "-i", join(dir, "quiet.mp4"), "-vn", "-af", "volumedetect", "-f", "null", "-"]);
      const peak = /max_volume:\s*(-?[\d.]+|-inf) dB/.exec(stderr)?.[1];
      expect(peak === "-inf" || Number(peak) < -50).toBe(true);

      await expect(renderReel({ ...input, clip: async () => { throw new RenderError("The daily video-generation limit has been reached."); } })).rejects.toThrow(/video-generation limit/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 180_000);

  it("keeps a speaking clip's own sound, and records a voice-over only for a shot without one", async () => {
    const dir = await mkdtemp(join(tmpdir(), "scout-motion-test-"));
    try {
      const make = async (name: string, args: string[]) => {
        await exec(ffmpeg!, ["-hide_banner", "-loglevel", "error", "-y", ...args, join(dir, name)]);
        return readFile(join(dir, name));
      };
      const still = await make("still.png", ["-f", "lavfi", "-i", "color=c=0xcc5500:s=1080x1920", "-frames:v", "1"]);
      const clip = await make("clip.mp4", ["-f", "lavfi", "-i", "testsrc2=s=360x640:r=24:d=4", "-f", "lavfi", "-i", "sine=frequency=1000:duration=4", "-shortest", "-pix_fmt", "yuv420p"]);
      const silent = await make("silent.wav", ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", "2.4"]);
      const voice = vi.fn(async () => ({ bytes: silent }));
      const input: RenderInput = {
        board, ffmpeg: ffmpeg!, fontsDir: fontsDir!, voice, clipSpeaks: true,
        stills: new Map(board.shots.map((shot): [number, Still] => [shot.n, { bytes: still, mimeType: "image/png" }])),
        clip: async (shot) => (shot.n === 3 ? null : clip),
        onProgress: () => {},
      };
      const out = await renderReel(input);
      expect(voice).toHaveBeenCalledTimes(1);
      await writeFile(join(dir, "spoken.mp4"), out.reel);
      const { stderr } = await exec(ffmpeg!, ["-hide_banner", "-t", "3", "-i", join(dir, "spoken.mp4"), "-vn", "-af", "volumedetect", "-f", "null", "-"]);
      expect(Number(/max_volume:\s*(-?[\d.]+) dB/.exec(stderr)?.[1])).toBeGreaterThan(-30);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 180_000);

  it("uses clips the caller already made and only asks for the shots that have none", async () => {
    const dir = await mkdtemp(join(tmpdir(), "scout-motion-test-"));
    try {
      const make = async (name: string, args: string[]) => {
        await exec(ffmpeg!, ["-hide_banner", "-loglevel", "error", "-y", ...args, join(dir, name)]);
        return readFile(join(dir, name));
      };
      const still = await make("still.png", ["-f", "lavfi", "-i", "color=c=0xcc5500:s=1080x1920", "-frames:v", "1"]);
      const wav = await make("voice.wav", ["-f", "lavfi", "-i", "sine=frequency=220:duration=2.4"]);
      const clip = await make("clip.mp4", ["-f", "lavfi", "-i", "testsrc2=s=1280x720:r=24:d=2", "-pix_fmt", "yuv420p"]);
      const asked: number[] = [];
      const out = await renderReel({
        board, ffmpeg: ffmpeg!, fontsDir: fontsDir!,
        stills: new Map(board.shots.map((shot): [number, Still] => [shot.n, { bytes: still, mimeType: "image/png" }])),
        voice: async () => ({ bytes: wav }), onProgress: () => undefined,
        clips: new Map([[2, { bytes: clip }]]),
        clip: async (shot) => { asked.push(shot.n); return null; },
      });
      expect(asked.sort()).toEqual([1, 3]);
      expect(out.durationSeconds).toBeCloseTo(15, 1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 120_000);
});

const A = { "x-scout-project": "project-a" };
const base = "/v1/investigations/inv-1/storyboards/sb-1";
const output = (): RenderResult => ({ reel: Buffer.from("....ftypmp42 reel"), poster: Buffer.from("poster"), durationSeconds: 30 });

async function make(o: { provider: ClipProvider; spend?: SpendGuard; objects?: MemoryObjectStore; withoutMotion?: boolean; media?: ReelMedia; writeShot?: ShotPromptWriter }) {
  const storyboards = new MemoryStoryboards();
  await storyboards.put(board);
  const images = new MemoryStoryboardImages();
  for (const shot of [1, 2, 3]) {
    const key = { projectId: "project-a", storyboardId: "sb-1", shot };
    await images.save(key, (await images.claim(key))!, { mimeType: "image/png", bytes: png });
  }
  const objects = o.objects ?? new MemoryObjectStore();
  const requested: Array<{ shot: number; seconds: number }> = [];
  const app = await buildApp({
    rewind: new Rewind(new MemoryStore()), captures: new MemoryCaptures(), storeKind: "memory",
    provider: new ReplayProvider({ origin: "synthetic", capturedAt: "", note: "", tasks: {} }),
    storyboards, storyboardImages: images,
    creativePrompting: o.writeShot ? { storyboard: { name: "test", write: vi.fn() }, writeShot: o.writeShot } : undefined,
    render: {
      objects, tools: { ffmpeg: "ffmpeg", fontsDir: "fonts" }, media: o.media,
      motion: o.withoutMotion ? undefined : { provider: o.provider, spend: o.spend ?? createMemorySpendGuard(10_000_000) },
      renderer: async (input: RenderInput) => {
        for (const shot of input.board.shots) {
          requested.push({ shot: shot.n, seconds: 6 });
          await input.clip?.(shot, input.stills.get(shot.n)!, 6);
        }
        return output();
      },
    },
  });
  const get = (url: string) => app.inject({ url: `${base}${url}`, headers: A });
  const post = (url: string) => app.inject({ method: "POST", url: `${base}${url}`, headers: A });
  const settled = async (id: string) => {
    await vi.waitFor(async () => expect(["done", "failed"]).toContain((await get(`/render/${id}`)).json().job.status));
    return (await get(`/render/${id}`)).json().job;
  };
  return { app, objects, get, post, settled, requested };
}

describe("AI motion in a render job", () => {
  const clipProvider = (generate: ClipProvider["generate"]): ClipProvider => ({ microUsdPerSecond: 70_000, generate });

  it("shows the price before rendering, asks for one clip per shot with the visual brief, and keeps the clips", async () => {
    const generate = vi.fn(async (_request: ClipRequest) => Buffer.from("clip-bytes"));
    const { app, objects, get, post, settled } = await make({ provider: clipProvider(generate) });
    try {
      expect((await get("/render")).json().motion).toEqual({ estimateMicroUsd: 30 * 70_000 });
      await post("/approve");
      const job = await settled((await post("/render")).json().job.id);
      expect(job).toMatchObject({ status: "done", step: "Done" });
      expect(generate).toHaveBeenCalledTimes(3);
      const call = generate.mock.calls[0]![0] as unknown as { prompt: string; seconds: number; image: { mimeType: string } };
      expect(call).toMatchObject({ seconds: 6, image: { mimeType: "image/png" } });
      expect(call.prompt).toContain("Steam rises from cup 1");
      expect(call.prompt).toMatch(/No text, captions, logos or speech/);
      // The opening never gives away its payoff; every later clip opens where the last one ended and plays at real speed.
      expect(call.prompt).toMatch(/never reveal its answer or payoff/);
      const second = generate.mock.calls[1]![0].prompt;
      expect(second).toMatch(/previous scene, which ended on: Steam rises from cup 1/);
      expect(second).toMatch(/leads into the next scene: Steam rises from cup 3/);
      expect(second).toMatch(/never slow motion/);
      expect([...objects.objects.keys()].filter((key) => key.startsWith("clips/")).sort()).toEqual(["clips/project-a/sb-1/1.mp4", "clips/project-a/sb-1/2.mp4", "clips/project-a/sb-1/3.mp4"]);
    } finally {
      await app.close();
    }
  });

  it("prompts and renders only the clips that are missing", async () => {
    const generate = vi.fn(async (_request: ClipRequest) => Buffer.from("clip-bytes"));
    const writeShot = vi.fn<ShotPromptWriter>().mockResolvedValue("The camera tracks the rising steam.");
    const objects = new MemoryObjectStore();
    await objects.put("clips/project-a/sb-1/1.mp4", Buffer.from("kept"), "video/mp4");
    const { app, post, settled } = await make({ provider: clipProvider(generate), objects, writeShot });
    try {
      await post("/approve");
      expect((await settled((await post("/render")).json().job.id)).status).toBe("done");
      expect(writeShot).toHaveBeenCalledTimes(2);
      expect(writeShot).toHaveBeenCalledWith("video", expect.objectContaining({ n: 2, seconds: 6, before: expect.stringContaining("cup 1"), after: expect.stringContaining("cup 3") }), expect.any(AbortSignal), expect.anything());
      // The prompt writer reads the whole script and sees this shot's still (the clip's first frame) and the next one.
      const context = writeShot.mock.calls.find(([, shot]) => shot.n === 2)![3]!;
      expect(context.reel).toMatchObject({ title: "Chai", language: "hi-IN" });
      expect(context.reel!.shots.map((shot) => [shot.n, shot.voiceover])).toEqual([[1, "चाय"], [2, "चाय"], [3, "चाय"]]);
      expect(context.frames!.map(({ role, shot }) => [role, shot])).toEqual([["opening", 2], ["next", 3]]);
      const last = writeShot.mock.calls.find(([, shot]) => shot.n === 3)![3]!;
      expect(last.frames!.map(({ role, shot }) => [role, shot])).toEqual([["opening", 3]]);
      expect(generate).toHaveBeenCalledTimes(2);
      expect(generate.mock.calls[0]?.[0].prompt).toContain("The camera tracks the rising steam.");
    } finally {
      await app.close();
    }
  });

  it("passes the written motion prompt to the hook-and-proof renderer", async () => {
    const animate = vi.fn(async (_prompt: string) => ({ bytes: Buffer.from("clip"), mimeType: "video/mp4" }));
    const writeShot = vi.fn<ShotPromptWriter>().mockResolvedValue("The camera tracks the rising steam.");
    const { app, post, settled } = await make({ provider: clipProvider(vi.fn()), withoutMotion: true, media: { video: { animate }, motionShots: 1 }, writeShot });
    try {
      await post("/approve");
      expect((await settled((await post("/render")).json().job.id)).status).toBe("done");
      expect(writeShot).toHaveBeenCalledWith("video", expect.objectContaining({ beat: "hook" }), expect.any(AbortSignal), expect.objectContaining({ reel: expect.objectContaining({ title: "Chai" }) }));
      expect(animate.mock.calls[0]?.[0]).toContain("The camera tracks the rising steam.");
    } finally {
      await app.close();
    }
  });

  it("stops with a clear message when the daily video limit is reached", async () => {
    const generate = vi.fn(async () => Buffer.from("clip-bytes"));
    const { app, post, settled } = await make({ provider: clipProvider(generate), spend: createMemorySpendGuard(420_000) });
    try {
      await post("/approve");
      const job = await settled((await post("/render")).json().job.id);
      expect(generate).toHaveBeenCalledTimes(1);
      expect(job).toMatchObject({ status: "failed", error: expect.stringMatching(/video-generation limit has been reached.*without paying for them twice/) });
    } finally {
      await app.close();
    }
  });

  it("keeps the still for a shot whose clip fails, refunds that reservation, and says so", async () => {
    const settled: number[] = [];
    const spend: SpendGuard = { reserve: async () => ({ settle: async (actual: number) => { settled.push(actual); } }), remaining: async () => null };
    let n = 0;
    const generate = vi.fn(async () => {
      n += 1;
      if (n === 2) throw new ClipError("The video service couldn’t make this clip.", "HTTP 400 blocked");
      return Buffer.from("clip-bytes");
    });
    const { app, post, settled: wait, objects } = await make({ provider: clipProvider(generate), spend });
    try {
      await post("/approve");
      const job = await wait((await post("/render")).json().job.id);
      expect(job).toMatchObject({ status: "done", step: "Done. 1 of 3 shots stayed still images (the AI clip failed or there was no time left)." });
      expect(settled).toEqual([0]);
      expect([...objects.objects.keys()].filter((key) => key.startsWith("clips/"))).toHaveLength(2);
    } finally {
      await app.close();
    }
  });

  it("stops asking for clips once the time budget is spent, so the rest keep their stills and the render still finishes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const generate = vi.fn(async (_request: ClipRequest) => {
      vi.setSystemTime(Date.now() + 190_000); // the first clip is slow: only 10 s of the 200 s budget remain
      return Buffer.from("clip-bytes");
    });
    const { app, post, settled } = await make({ provider: clipProvider(generate) });
    try {
      await post("/approve");
      const job = await settled((await post("/render")).json().job.id);
      expect(generate).toHaveBeenCalledTimes(1);
      expect(job).toMatchObject({ status: "done", step: expect.stringMatching(/2 of 3 shots stayed still images/) });
    } finally {
      vi.useRealTimers();
      await app.close();
    }
  });

  it.each([185_000, 205_000])("keeps the still and refunds motion after a slow prompt (%ims)", async (elapsed) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const generate = vi.fn(async () => Buffer.from("clip-bytes"));
    const refund = vi.fn(async () => undefined);
    const spend: SpendGuard = { reserve: async () => ({ settle: refund }), remaining: async () => null };
    const writeShot = vi.fn<ShotPromptWriter>().mockImplementation(async () => {
      vi.setSystemTime(Date.now() + elapsed);
      return "Steam rises.";
    });
    const { app, post, settled } = await make({ provider: clipProvider(generate), spend, writeShot });
    try {
      await post("/approve");
      const job = await settled((await post("/render")).json().job.id);
      expect(writeShot).toHaveBeenCalledTimes(1);
      expect(generate).not.toHaveBeenCalled();
      expect(refund).toHaveBeenCalledExactlyOnceWith(0);
      expect(job).toMatchObject({ status: "done", step: expect.stringMatching(/3 of 3 shots stayed still images/) });
    } finally {
      vi.useRealTimers();
      await app.close();
    }
  });

  it("skips the music and the hook-and-proof clips when the budget is already spent", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const compose = vi.fn(async () => {
      vi.setSystemTime(Date.now() + 195_000); // a slow music call leaves too little time for optional clips
      return { bytes: Buffer.from("bed"), mimeType: "audio/wav" };
    });
    const animate = vi.fn(async () => ({ bytes: Buffer.from("clip"), mimeType: "video/mp4" }));
    const { app, post, settled } = await make({ provider: clipProvider(vi.fn()), withoutMotion: true, media: { music: { compose }, video: { animate }, motionShots: 2 } });
    try {
      await post("/approve");
      const job = await settled((await post("/render")).json().job.id);
      expect(compose).toHaveBeenCalledTimes(1);
      expect(animate).not.toHaveBeenCalled();
      expect(job.status).toBe("done");
    } finally {
      vi.useRealTimers();
      await app.close();
    }
  });
});
