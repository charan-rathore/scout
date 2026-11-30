import { execFile } from "node:child_process";
import { chmod, copyFile, mkdtemp, readFile, rm, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Storyboard } from "@scout/contracts";
import { planCuts, type BeatGrid } from "@scout/creative";

/**
 * Turns a storyboard, a still for every shot and a voice-over line for every shot into a captioned vertical reel (720x1280, 30 fps,
 * 30 to 44 seconds). It needs only the ffmpeg binary: durations are read from ffmpeg itself, so no ffprobe is bundled. Every shot lasts
 * as long as its voice-over needs, and the audio is padded to a known length (the `apad` plus `-shortest` idiom never ends on ffmpeg 7.0.2).
 */

const exec = promisify(execFile);
export const FPS = 30;
export const WIDTH = 720;
export const HEIGHT = 1280;
const MIN_FRAMES = 30 * FPS;
const MAX_FRAMES = 44 * FPS;
const HERE = dirname(fileURLToPath(import.meta.url));
const PROTOCOLS = ["-protocol_whitelist", "file,pipe"];
const QUIET = ["-hide_banner", "-loglevel", "error", "-nostdin"];

export interface Voice {
  bytes: Buffer;
}
export interface Still {
  bytes: Buffer;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
}
export interface RenderInput {
  board: Storyboard;
  /** One still per shot number. */
  stills: Map<number, Still>;
  /** The voice-over for a line, or null for silence (only used by the replay sample). */
  voice(text: string, language: Storyboard["language"]): Promise<Voice | null>;
  ffmpeg: string;
  /** A directory holding a font with Devanagari and Latin glyphs, used for captions. */
  fontsDir: string;
  onProgress(step: string, percent: number): Promise<void> | void;
  /**
   * An optional music bed. With a beat grid, cuts land on its beats (the hook ends on the first bar,
   * the proof opens on the drop) and the bed ducks under the voice-over; without one it only ducks.
   */
  music?: { bytes: Buffer; grid?: BeatGrid };
  /** Optional moving footage per shot (from a video model); a shot without a clip uses its still. */
  clips?: Map<number, { bytes: Buffer }>;
}
export interface RenderResult {
  reel: Buffer;
  poster: Buffer;
  durationSeconds: number;
}

/** Why a reel could not be made, in words the owner can act on. */
export class RenderError extends Error {}

const exists = (path: string) => access(path).then(() => true, () => false);

async function run(binary: string, args: string[], o: { cwd?: string; timeout?: number; env?: NodeJS.ProcessEnv } = {}) {
  try {
    return await exec(binary, args, { cwd: o.cwd, timeout: o.timeout ?? 60_000, killSignal: "SIGKILL", maxBuffer: 1024 * 1024, env: o.env ?? process.env });
  } catch (error) {
    const e = error as Error & { stderr?: string; killed?: boolean };
    if (e.killed) throw new RenderError("The video step took too long and was stopped.");
    throw new RenderError(`ffmpeg failed: ${(e.stderr ?? e.message).trim().slice(-300)}`);
  }
}

/** Where the ffmpeg binary is: FFMPEG_BIN, the copy bundled next to this function (moved to /tmp, because the function directory is read-only), or the PATH. */
let resolved: Promise<string | undefined> | undefined;
export function findFfmpeg(): Promise<string | undefined> {
  return (resolved ??= (async () => {
    const candidates: Array<() => Promise<string | undefined>> = [
      async () => process.env.FFMPEG_BIN?.trim() || undefined,
      async () => {
        const bundled = join(HERE, "ffmpeg");
        if (!(await exists(bundled))) return undefined;
        const copy = join(tmpdir(), "scout-ffmpeg");
        if (!(await exists(copy))) {
          await copyFile(bundled, copy);
          await chmod(copy, 0o755);
        }
        return copy;
      },
      async () => "ffmpeg",
    ];
    for (const candidate of candidates) {
      const path = await candidate().catch(() => undefined);
      if (path && (await exec(path, ["-version"], { timeout: 10_000 }).then(() => true, () => false))) return path;
    }
    return undefined;
  })());
}

/** The bundled caption font, whether running from source (`apps/api/assets/fonts`) or from the built function (`fonts/` next to it). */
export async function findFontsDir(): Promise<string | undefined> {
  for (const dir of [process.env.SCOUT_FONTS_DIR, join(HERE, "fonts"), join(HERE, "..", "assets", "fonts")]) {
    if (dir && (await exists(join(dir, "Mukta-SemiBold.ttf")))) return dir;
  }
  return undefined;
}

/** A clip's length in seconds, read from the header ffmpeg prints (`Duration: 00:00:03.45`). */
async function duration(ffmpeg: string, file: string) {
  const { stderr } = await exec(ffmpeg, ["-hide_banner", ...PROTOCOLS, "-i", file], { timeout: 15_000, maxBuffer: 256 * 1024 }).catch((e: { stderr?: string }) => ({ stderr: e.stderr ?? "" }));
  const match = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : NaN;
}

export function captionParts(text: string) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    if (line && line.length + word.length > 42) {
      lines.push(line);
      line = "";
    }
    line += line ? ` ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

type Cue = { from: number; to: number; text: string };
const timecode = (seconds: number) => new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23).replace(".", ",");
export const srt = (cues: Cue[]) => cues.map(({ from, to, text }, i) =>
  `${i + 1}\n${timecode(from)} --> ${timecode(to)}\n${text.replace(/[<>{}\\]/g, "").replace(/\s+/g, " ")}\n`).join("\n");
const seconds = (frames: number) => (frames / FPS).toFixed(6);
const EXTENSION = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;

export async function renderReel(input: RenderInput): Promise<RenderResult> {
  const { board, ffmpeg } = input;
  const shots = [...board.shots].sort((a, b) => a.n - b.n);
  if (new Set(shots.map(({ n }) => n)).size !== shots.length) throw new RenderError("Storyboard shot numbers must be unique.");
  const work = await mkdtemp(join(tmpdir(), "scout-reel-"));
  try {
    const filters = (await exec(ffmpeg, ["-hide_banner", "-filters"], { timeout: 10_000, maxBuffer: 1024 * 1024 })).stdout;
    if (!/^\s*\S+\s+subtitles\s/m.test(filters)) throw new RenderError("This server’s ffmpeg can’t draw captions (it has no subtitles filter).");
    // A minimal fontconfig file, so captions find the bundled font even where the machine has no fonts at all.
    await writeFile(join(work, "fonts.conf"), `<?xml version="1.0"?><fontconfig><dir>${input.fontsDir}</dir><cachedir>${join(work, "fc")}</cachedir></fontconfig>`);
    const env = { ...process.env, FONTCONFIG_FILE: join(work, "fonts.conf") };

    // 1. Voice-over for every shot, and how long each takes to say.
    const timeline = [];
    for (const [index, shot] of shots.entries()) {
      await input.onProgress(`Recording voice-over ${index + 1} of ${shots.length}`, 5 + Math.round((index / shots.length) * 35));
      const still = input.stills.get(shot.n);
      if (!still) throw new RenderError(`Shot ${shot.n} has no image.`);
      const image = join(work, `still-${shot.n}.${EXTENSION[still.mimeType]}`);
      await writeFile(image, still.bytes);
      const voice = await input.voice(shot.voiceover, board.language);
      let voiceFile: string | undefined;
      let voiceSeconds = shot.seconds;
      if (voice) {
        voiceFile = join(work, `voice-${shot.n}.audio`);
        await writeFile(voiceFile, voice.bytes);
        voiceSeconds = await duration(ffmpeg, voiceFile);
        if (!Number.isFinite(voiceSeconds) || voiceSeconds <= 0) throw new RenderError(`Scout couldn’t read the voice-over for shot ${shot.n}.`);
      }
      timeline.push({ shot, image, voiceFile, voiceSeconds, frames: Math.ceil(Math.max(shot.seconds, voiceSeconds + (voice ? 0.35 : 0)) * FPS) });
    }
    const measured = timeline.reduce((total, entry) => total + entry.frames, 0);
    if (measured > MAX_FRAMES) throw new RenderError(`The voice-over and shot holds need ${seconds(measured)} seconds. Shorten the storyboard to fit 44 seconds.`);
    let totalFrames: number;
    if (input.music?.grid) {
      // on the beat: every shot keeps at least the frames its voice-over needs, then snaps forward
      let cuts;
      try {
        cuts = planCuts(timeline.map((e) => ({ n: e.shot.n, beat: e.shot.beat, need: e.frames / FPS })), input.music.grid, { min: MIN_FRAMES / FPS, max: MAX_FRAMES / FPS });
      } catch (e) {
        throw new RenderError((e as Error).message);
      }
      let at = 0;
      timeline.forEach((entry, i) => {
        const end = Math.round(cuts[i]!.to * FPS);
        entry.frames = end - at;
        at = end;
      });
      totalFrames = at;
    } else {
      const extra = Math.max(0, MIN_FRAMES - measured);
      totalFrames = measured + extra;
      timeline.forEach((entry, index) => {
        entry.frames += Math.floor(extra / timeline.length) + Number(index < extra % timeline.length);
      });
    }

    // 2. One scene per shot: the still, scaled to 9:16, with its voice-over padded to the scene's exact length.
    const captions: Cue[] = [];
    const titles: Cue[] = [];
    const concat = ["ffconcat version 1.0"];
    let firstFrame = 0;
    for (const [index, entry] of timeline.entries()) {
      await input.onProgress(`Building scene ${index + 1} of ${timeline.length}`, 40 + Math.round((index / timeline.length) * 40));
      const { shot, image, voiceFile, voiceSeconds, frames } = entry;
      const length = seconds(frames);
      const start = firstFrame / FPS;
      const name = `scene-${shot.n}.mkv`;
      const audioIn = voiceFile ? [...PROTOCOLS, "-i", voiceFile] : ["-f", "lavfi", "-t", length, "-i", "anullsrc=r=48000:cl=stereo"];
      const clip = input.clips?.get(shot.n);
      let videoIn = ["-loop", "1", "-framerate", String(FPS), "-i", image];
      if (clip) {
        const clipFile = join(work, `clip-${shot.n}.mp4`);
        await writeFile(clipFile, clip.bytes);
        videoIn = ["-stream_loop", "-1", "-i", clipFile]; // loop a short clip to fill a longer line; its own sound is dropped
      }
      await run(ffmpeg, [...QUIET, ...PROTOCOLS, ...videoIn, ...audioIn,
        "-map", "0:v:0", "-map", "1:a:0",
        "-vf", `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},setsar=1,fps=${FPS}`,
        "-af", `aresample=48000,apad=whole_dur=${length}`, "-t", length,
        "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-pix_fmt", "yuv420p",
        "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", name], { cwd: work, timeout: 40_000, env });
      concat.push(`file '${name}'`, `duration ${length}`);
      const parts = captionParts(shot.voiceover);
      parts.forEach((text, i) => captions.push({ text, from: start + (i * voiceSeconds) / parts.length, to: start + ((i + 1) * voiceSeconds) / parts.length }));
      if (shot.onScreenText?.trim()) titles.push({ text: shot.onScreenText, from: start, to: start + frames / FPS });
      firstFrame += frames;
    }

    // 3. Join, caption, even out the loudness once, and end exactly on the last frame.
    await input.onProgress("Adding captions and sound", 85);
    await writeFile(join(work, "scenes.ffconcat"), concat.join("\n") + "\n");
    await writeFile(join(work, "captions.srt"), srt(captions));
    const font = `FontName=Mukta SemiBold,Outline=2`;
    const dir = `fontsdir=${input.fontsDir}`;
    const caption = `subtitles=captions.srt:${dir}:force_style='${font},Alignment=2,MarginV=26,MarginL=18,MarginR=18,FontSize=11'`;
    const title = `subtitles=titles.srt:${dir}:force_style='${font},Alignment=6,MarginV=18,MarginL=18,MarginR=18,FontSize=14'`;
    if (titles.length) await writeFile(join(work, "titles.srt"), srt(titles));
    const end = totalFrames / FPS;
    let sound = ["-af", "loudnorm=I=-16:TP=-1.5:LRA=11"];
    const musicIn: string[] = [];
    if (input.music) {
      await writeFile(join(work, "music.audio"), input.music.bytes);
      musicIn.push("-stream_loop", "-1", "-i", "music.audio");
      // the bed ducks whenever the voice speaks (sidechain), fades on the last bar, and the mix is set to -14 LUFS for social feeds
      sound = ["-filter_complex",
        `[0:a]asplit=2[vo][key];[1:a]aresample=48000,volume=0.6,afade=t=out:st=${Math.max(0, end - 1.2).toFixed(3)}:d=1.2[bed];` +
        `[bed][key]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=350[duck];` +
        `[vo][duck]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[mix]`,
        "-map", "0:v:0", "-map", "[mix]"];
    }
    await run(ffmpeg, [...QUIET, ...PROTOCOLS, "-f", "concat", "-safe", "1", "-i", "scenes.ffconcat", ...musicIn,
      "-vf", titles.length ? `${title},${caption}` : caption,
      ...sound, "-t", seconds(totalFrames),
      "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", "reel.mp4"], { cwd: work, timeout: 90_000, env });
    await input.onProgress("Finishing", 95);
    await run(ffmpeg, [...QUIET, ...PROTOCOLS, "-i", "reel.mp4", "-frames:v", "1", "-update", "1", "poster.jpg"], { cwd: work, timeout: 15_000, env });

    const finished = join(work, "reel.mp4");
    const length = await duration(ffmpeg, finished);
    const { stderr } = await exec(ffmpeg, ["-hide_banner", "-i", finished], { timeout: 15_000, maxBuffer: 256 * 1024 }).catch((e: { stderr?: string }) => ({ stderr: e.stderr ?? "" }));
    if (!stderr.includes(`${WIDTH}x${HEIGHT}`) || !/Audio:/.test(stderr) || !Number.isFinite(length) || Math.abs(length - totalFrames / FPS) > 0.15) {
      throw new RenderError("The finished video did not match the expected size, sound and length.");
    }
    return { reel: await readFile(finished), poster: await readFile(join(work, "poster.jpg")), durationSeconds: Math.round(length * 100) / 100 };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
