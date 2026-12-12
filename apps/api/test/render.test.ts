import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Storyboard } from "@scout/contracts";
import { describe, expect, it } from "vitest";
import { RenderError, ass, captionParts, findFfmpeg, findFontsDir, renderReel, type RenderInput, type Still } from "../src/render.js";

const exec = promisify(execFile);
const ffmpeg = await findFfmpeg();
const fontsDir = await findFontsDir();

const board = (voiceover: string, count = 3) => Storyboard.parse({
  id: "sb-1", projectId: "project-a", investigationId: "inv-1", revision: 1, profileId: "bp-1", title: "Chai reel", idea: "",
  language: "hi-IN", createdAt: "2026-11-30T01:00:00Z", grounding: { verified: 0, dropped: 0 },
  shots: Array.from({ length: count }, (_, i) => ({ n: i + 1, beat: "hook", seconds: 3, visual: `Shot ${i + 1}`, voiceover, onScreenText: i === 0 ? "ताज़ा चाय" : undefined })),
});

describe("caption helpers", () => {
  it("breaks a line at about two rows of caption text", () => {
    expect(captionParts("one two three four five six seven eight nine ten eleven twelve thirteen")).toEqual([
      "one two three four five six seven", "eight nine ten eleven twelve", "thirteen",
    ]);
  });

  it("writes titles and captions as styled cues, with override characters removed", () => {
    const script = ass([{ from: 0, to: 1.5, text: "a <b> {c} \\N" }], [{ from: 61.25, to: 63, text: "ताज़ा चाय" }]);
    expect(script).toContain("PlayResX: 720\nPlayResY: 1280");
    expect(script).toContain("Dialogue: 1,0:00:00.00,0:00:01.50,Caption,,0,0,0,,{\\fad(80,0)}a b c N");
    expect(script).toContain("Dialogue: 1,0:01:01.25,0:01:03.00,Title,,0,0,0,,{\\fad(180,120)}ताज़ा चाय");
  });
});

describe.skipIf(!ffmpeg || !fontsDir)("renderReel with a real ffmpeg", () => {
  async function assets() {
    const dir = await mkdtemp(join(tmpdir(), "scout-render-test-"));
    const make = async (name: string, args: string[]) => {
      await exec(ffmpeg!, ["-hide_banner", "-loglevel", "error", "-y", ...args, join(dir, name)]);
      return readFile(join(dir, name));
    };
    const png = await make("still.png", ["-f", "lavfi", "-i", "color=c=0xcc5500:s=1080x1920", "-frames:v", "1"]);
    const wav = await make("voice.wav", ["-f", "lavfi", "-i", "sine=frequency=220:duration=2.4"]);
    const long = await make("long.wav", ["-f", "lavfi", "-i", "sine=frequency=220:duration=6"]);
    return { dir, png, wav, long };
  }
  const input = (sb: Storyboard, png: Buffer, wav: Buffer | null, steps: Array<[string, number]> = []): RenderInput => ({
    board: sb, ffmpeg: ffmpeg!, fontsDir: fontsDir!,
    stills: new Map(sb.shots.map((shot): [number, Still] => [shot.n, { bytes: png, mimeType: "image/png" }])),
    voice: async () => wav && { bytes: wav }, onProgress: (step, percent) => { steps.push([step, percent]); },
  });

  it("makes a 15 second vertical reel (the storyboard floor) with sound and Hindi captions, reporting progress", async () => {
    const { dir, png, wav } = await assets();
    try {
      const steps: Array<[string, number]> = [];
      const out = await renderReel(input(board("आपकी पसंदीदा चाय, अब हर सुबह ताज़ा"), png, wav, steps));
      expect(out.durationSeconds).toBeCloseTo(15, 1);
      expect(out.reel.subarray(4, 8).toString()).toBe("ftyp");
      expect(out.poster.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
      const percents = steps.map(([, p]) => p);
      expect(percents).toEqual([...percents].sort((a, b) => a - b));
      expect(steps.map(([s]) => s)).toEqual(expect.arrayContaining(["Recording voice-over 1 of 3", "Building scene 3 of 3", "Adding captions and sound", "Finishing"]));
      if (process.env.SCOUT_KEEP_RENDER) {
        const { writeFile } = await import("node:fs/promises");
        await writeFile(join(process.env.SCOUT_KEEP_RENDER, "poster.jpg"), out.poster);
        await writeFile(join(process.env.SCOUT_KEEP_RENDER, "reel.mp4"), out.reel);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it("cuts on the beat of a music bed, ducks it under the voice, and uses moving footage where a shot has a clip", async () => {
    const { dir, png, wav } = await assets();
    try {
      const music = await (async () => {
        await exec(ffmpeg!, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=30:beep_factor=4", join(dir, "bed.wav")]);
        return readFile(join(dir, "bed.wav"));
      })();
      await exec(ffmpeg!, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1280x720:r=24:d=2", "-pix_fmt", "yuv420p", join(dir, "clip.mp4")]);
      const clip = await readFile(join(dir, "clip.mp4"));
      const sb = Storyboard.parse({ ...board("आपकी पसंदीदा चाय"), shots: board("आपकी पसंदीदा चाय").shots.map((s, i) => ({ ...s, beat: ["hook", "proof", "cta"][i] })) });
      const { gridFromBpm } = await import("@scout/creative");
      const grid = gridFromBpm(120, 40, { dropBar: 2 }); // 2 s bars, drop at 4 s
      const out = await renderReel({ ...input(sb, png, wav), music: { bytes: music, grid }, clips: new Map([[2, { bytes: clip }]]) });
      expect(out.durationSeconds % 2).toBeCloseTo(0, 1); // ends on a bar line
      expect(out.durationSeconds).toBeGreaterThanOrEqual(15);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it("hands each shot over to the next with a blend, not a cut, without moving the voice-over", async () => {
    const { dir, wav } = await assets();
    try {
      const colour = async (name: string, c: string) => {
        await exec(ffmpeg!, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=${c}:s=720x1280`, "-frames:v", "1", join(dir, name)]);
        return { bytes: await readFile(join(dir, name)), mimeType: "image/png" as const };
      };
      const sb = board("चाय");
      const stills = new Map<number, Still>([[1, await colour("red.png", "red")], [2, await colour("blue.png", "blue")], [3, await colour("red2.png", "red")]]);
      const out = await renderReel({ ...input(sb, Buffer.alloc(0), wav), stills });
      expect(out.durationSeconds).toBeCloseTo(15, 1); // the blend lives inside a shot, so the reel is no longer
      await writeFile(join(dir, "reel.mp4"), out.reel);
      // The middle of the top quarter of one frame, clear of captions, as red and blue amounts. Shots are 150 frames each.
      const pixel = async (frame: number) => {
        await exec(ffmpeg!, ["-hide_banner", "-loglevel", "error", "-y", "-i", join(dir, "reel.mp4"), "-vf", `select=eq(n\\,${frame}),crop=2:2:360:320`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", join(dir, "px.rgb")]);
        const [r, , b] = await readFile(join(dir, "px.rgb"));
        return { r: r!, b: b! };
      };
      expect((await pixel(149)).b).toBeLessThan(40); // still the first shot
      const middle = await pixel(155);
      expect(middle.r).toBeGreaterThan(60);
      expect(middle.b).toBeGreaterThan(60);
      expect((await pixel(165)).r).toBeLessThan(40); // the second shot has arrived
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it("rejects corrupt audio even when FFmpeg can read the WAV header", async () => {
    const { dir, png, wav } = await assets();
    try {
      const truncated = wav.subarray(0, wav.length / 2);
      await expect(renderReel(input(board("चाय"), png, truncated))).rejects.toThrow(/couldn’t read the voice-over for shot 1/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 120_000);

  it("uses silent audio when there is no voice, and refuses a script that cannot fit in 44 seconds", async () => {
    const { dir, png, wav, long } = await assets();
    try {
      const silent = await renderReel(input(board("चाय"), png, null));
      expect(silent.durationSeconds).toBeCloseTo(15, 1);
      await expect(renderReel(input(board("शब्द", 8), png, long))).rejects.toThrow(/Shorten the storyboard/);
      await expect(renderReel({ ...input(board("चाय"), png, wav), stills: new Map() })).rejects.toBeInstanceOf(RenderError);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
