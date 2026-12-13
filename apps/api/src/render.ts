import { execFile } from "node:child_process";
import { chmod, copyFile, mkdtemp, readFile, rm, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Storyboard } from "@scout/contracts";
import { planCuts, REEL_MAX_SECONDS, REEL_MIN_SECONDS, type BeatGrid } from "@scout/creative";

/**
 * Turns a storyboard, a still for every shot and a voice-over line for every shot into a captioned vertical reel (720x1280, 30 fps,
 * 15 to 44 seconds, the storyboard's own limits). It needs only the ffmpeg binary: durations are read from ffmpeg itself, so no ffprobe is bundled. Every shot lasts
 * as long as its voice-over needs, and the audio is padded to a known length (the `apad` plus `-shortest` idiom never ends on ffmpeg 7.0.2).
 */

const exec = promisify(execFile);
export const FPS = 30;
export const WIDTH = 720;
export const HEIGHT = 1280;
// The same limits the storyboard is written to: a tight 15-second reel stays 15 seconds instead of being padded to 30.
const MIN_FRAMES = REEL_MIN_SECONDS * FPS;
const MAX_FRAMES = REEL_MAX_SECONDS * FPS;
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
  /**
   * Optionally turn a shot's still into a motion clip (an mp4) that will play for `seconds`. Null keeps the still for that shot.
   * The clip's own audio is dropped for the voice-over, unless `clipSpeaks` is set.
   */
  clip?(shot: Storyboard["shots"][number], still: Still, seconds: number): Promise<Buffer | null>;
  /** The clips from `clip` narrate their own line, so `voice` is only asked for shots that end up without a speaking clip. */
  clipSpeaks?: boolean;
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

const header = (ffmpeg: string, file: string) =>
  exec(ffmpeg, ["-hide_banner", ...PROTOCOLS, "-i", file], { timeout: 15_000, maxBuffer: 256 * 1024 })
    .then(({ stderr }) => stderr, (e: { stderr?: string }) => e.stderr ?? "");

/** A clip's length in seconds, read from the header ffmpeg prints (`Duration: 00:00:03.45`). */
async function duration(ffmpeg: string, file: string) {
  const stderr = await header(ffmpeg, file);
  const match = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : NaN;
}

/** Decode the audio stream instead of trusting a possibly valid header on damaged media. */
async function narrationDuration(ffmpeg: string, file: string, shot: number) {
  try {
    const { stdout } = await run(ffmpeg, [
      ...QUIET, "-xerror", ...PROTOCOLS, "-i", file, "-map", "0:a:0",
      "-t", String(MAX_FRAMES / FPS + 1), "-progress", "pipe:1", "-f", "null", "-",
    ], { timeout: 15_000 });
    const last = [...stdout.matchAll(/^out_time_us=(\d+)$/gm)].at(-1);
    const seconds = Number(last?.[1]) / 1_000_000;
    if (Number.isFinite(seconds) && seconds > 0) return seconds;
  } catch {
    // Keep provider media paths and decoder diagnostics out of the public receipt.
  }
  throw new RenderError(`Scout couldn’t read the voice-over for shot ${shot}.`);
}

/** Roughly how long a narrator takes to say a line, used where the audio does not exist yet. */
export const speechSeconds = (text: string) => text.trim().split(/\s+/).length / 2.3 + 0.6;

/** One line at caption size: short captions read cleaner than stacked ones. */
const CAPTION_CHARS = 34;
export function captionParts(text: string) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    if (line && line.length + word.length > CAPTION_CHARS) {
      lines.push(line);
      line = "";
    }
    line += line ? ` ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

type Cue = { from: number; to: number; text: string };
const timecode = (seconds: number) => new Date(Math.round(seconds * 1000)).toISOString().slice(12, 22);
const plain = (text: string) => text.replace(/[<>{}\\]/g, "").replace(/\s+/g, " ");

/** A wide, blurred, mostly transparent edge: it keeps white type readable on bright footage without drawing a visible outline. */
const SHADOW = "\\bord10\\blur14\\3c&H000000&\\3a&H90&\\1a&HFF&";

/**
 * Both text layers as one ASS script, sized in output pixels. White type with a soft shadow, no boxes or outlines: the title sits
 * top-left under a short haldi rule, captions sit centred at the bottom. Both stay clear of the bands Instagram covers with its
 * own controls. ASS colours are &HBBGGRR.
 */
export function ass(captions: Cue[], titles: Cue[]) {
  const style = (name: string, size: number, place: string) =>
    `Style: ${name},Mukta SemiBold,${size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,${place},1`;
  const event = (layer: number, name: string, { from, to }: Cue, tags: string, body: string) =>
    `Dialogue: ${layer},${timecode(from)},${timecode(to)},${name},,0,0,0,,{${tags}}${body}`;
  const lettering = (name: string, fade: string) => (cue: Cue) => [
    event(0, name, cue, `\\fad(${fade})${SHADOW}`, plain(cue.text)),
    event(1, name, cue, `\\fad(${fade})`, plain(cue.text)),
  ];
  const rule = (cue: Cue) => event(1, "Title", cue, "\\fad(180,120)\\an7\\pos(58,128)\\1c&H33C2FF&\\p1", "m 0 0 l 64 0 64 7 0 7");
  return [
    "[Script Info]", "ScriptType: v4.00+", `PlayResX: ${WIDTH}`, `PlayResY: ${HEIGHT}`, "WrapStyle: 0", "ScaledBorderAndShadow: yes", "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    style("Title", 66, "7,56,120,150"),
    style("Caption", 50, "2,72,72,270"),
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...titles.flatMap((cue) => [rule(cue), ...lettering("Title", "180,120")(cue)]),
    ...captions.flatMap(lettering("Caption", "80,0")),
    "",
  ].join("\n");
}
const seconds = (frames: number) => (frames / FPS).toFixed(6);

/** How long one shot takes to hand over to the next (a third of a second). */
export const TRANSITION_FRAMES = 10;
/** How each shot arrives. A dissolve, except where the story moves to the thing itself: then the new shot slides in. */
const ARRIVE: Record<Storyboard["shots"][number]["beat"], "fade" | "smoothleft" | "smoothup"> = {
  hook: "fade", problem: "fade", product: "smoothleft", proof: "fade", offer: "smoothup", cta: "fade",
};
/**
 * A slow camera move on a still, so a picture never just sits there. Shots alternate between pushing in and pulling back, which hands
 * over at the same size across each join; the hook pushes harder. The still is scaled to twice the output first, to keep the move smooth.
 */
function cameraMove(index: number, frames: number) {
  const reach = index === 0 ? 0.14 : 0.09;
  const through = `min(on/${Math.max(1, frames - 1)},1)`;
  const zoom = index % 2 === 0 ? `1+${reach}*${through}` : `${1 + reach}-${reach}*${through}`;
  return `scale=${WIDTH * 2}:${HEIGHT * 2}:force_original_aspect_ratio=increase,crop=${WIDTH * 2}:${HEIGHT * 2},` +
    `zoompan=z='${zoom}':x='iw/2-iw/zoom/2':y='ih*0.45-ih*0.45/zoom':d=${frames}:s=${WIDTH}x${HEIGHT}:fps=${FPS},setsar=1`;
}
const EXTENSION = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;

const CLIP_CONCURRENCY = 3;
/** Where a step's percentage sits between two bounds. */
const between = (from: number, to: number, done: number, total: number) => from + Math.round((done / total) * (to - from));

export async function renderReel(input: RenderInput): Promise<RenderResult> {
  const { board, ffmpeg } = input;
  const shots = [...board.shots].sort((a, b) => a.n - b.n);
  if (new Set(shots.map(({ n }) => n)).size !== shots.length) throw new RenderError("Storyboard shot numbers must be unique.");
  const work = await mkdtemp(join(tmpdir(), "scout-reel-"));
  try {
    const filters = (await exec(ffmpeg, ["-hide_banner", "-filters"], { timeout: 10_000, maxBuffer: 1024 * 1024 })).stdout;
    if (!/^\s*\S+\s+ass\s/m.test(filters)) throw new RenderError("This server’s ffmpeg can’t draw captions (it has no ass filter).");
    // A minimal fontconfig file, so captions find the bundled font even where the machine has no fonts at all.
    await writeFile(join(work, "fonts.conf"), `<?xml version="1.0"?><fontconfig><dir>${input.fontsDir}</dir><cachedir>${join(work, "fc")}</cachedir></fontconfig>`);
    const env = { ...process.env, FONTCONFIG_FILE: join(work, "fonts.conf") };

    // 1. Voice-over for every shot, and how long each takes to say. Speaking clips come later, so their length is estimated.
    const speaking = Boolean(input.clip && input.clipSpeaks);
    const record = async (shot: (typeof shots)[number]) => {
      const voice = await input.voice(shot.voiceover, board.language);
      if (!voice) return { voiceFile: undefined, voiceSeconds: shot.seconds, frames: shot.seconds * FPS };
      const voiceFile = join(work, `voice-${shot.n}.audio`);
      await writeFile(voiceFile, voice.bytes);
      const voiceSeconds = await narrationDuration(ffmpeg, voiceFile, shot.n);
      return { voiceFile, voiceSeconds, frames: Math.ceil(Math.max(shot.seconds, voiceSeconds + 0.35) * FPS) };
    };
    const timeline: Array<{ shot: (typeof shots)[number]; image: string; voiceFile?: string; voiceSeconds: number; frames: number; clipFile?: string; clipAudio?: boolean; still: Still }> = [];
    for (const [index, shot] of shots.entries()) {
      if (!speaking) await input.onProgress(`Recording voice-over ${index + 1} of ${shots.length}`, between(5, input.clip ? 20 : 40, index, shots.length));
      const still = input.stills.get(shot.n);
      if (!still) throw new RenderError(`Shot ${shot.n} has no image.`);
      const image = join(work, `still-${shot.n}.${EXTENSION[still.mimeType]}`);
      await writeFile(image, still.bytes);
      const estimate = speechSeconds(shot.voiceover);
      const sound = speaking
        ? { voiceSeconds: estimate, frames: Math.ceil(Math.max(shot.seconds, estimate) * FPS) }
        : await record(shot);
      timeline.push({ shot, image, still, ...sound });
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

    // 2. Optional footage. Clips the caller already has (`clips`) are used as they are; `clip` asks for the rest, each as long as its scene.
    for (const entry of timeline) {
      const given = input.clips?.get(entry.shot.n);
      if (!given) continue;
      entry.clipFile = join(work, `clip-${entry.shot.n}.mp4`);
      await writeFile(entry.clipFile, given.bytes);
    }
    if (input.clip) {
      let next = 0;
      let done = 0;
      await input.onProgress(`Animating shot 1 of ${timeline.length}`, 20);
      await Promise.all(Array.from({ length: Math.min(CLIP_CONCURRENCY, timeline.length) }, async () => {
        while (next < timeline.length) {
          const entry = timeline[next++]!;
          const bytes = entry.clipFile ? null : await input.clip!(entry.shot, entry.still, entry.frames / FPS);
          if (bytes) {
            entry.clipFile = join(work, `clip-${entry.shot.n}.mp4`);
            await writeFile(entry.clipFile, bytes);
          }
          done += 1;
          await input.onProgress(`Animating shot ${Math.min(done + 1, timeline.length)} of ${timeline.length}`, between(20, 70, done, timeline.length));
        }
      }));
    }

    // Keep every word of a speaking clip. A shot left without one gets the recorded voice-over instead.
    if (speaking) {
      for (const entry of timeline) {
        if (entry.clipFile && /Audio:/.test(await header(ffmpeg, entry.clipFile))) {
          entry.clipAudio = true;
          const whole = Math.round((await duration(ffmpeg, entry.clipFile)) * FPS);
          if (whole > entry.frames && totalFrames + whole - entry.frames <= MAX_FRAMES) {
            totalFrames += whole - entry.frames;
            entry.frames = whole;
          }
          entry.voiceSeconds = Math.min(entry.voiceSeconds, entry.frames / FPS);
        } else {
          const { frames, ...sound } = await record(entry.shot);
          Object.assign(entry, sound);
          if (frames > entry.frames) {
            totalFrames += frames - entry.frames;
            entry.frames = frames;
          }
        }
      }
      if (totalFrames > MAX_FRAMES) throw new RenderError(`The voice-over and shot holds need ${seconds(totalFrames)} seconds. Shorten the storyboard to fit 44 seconds.`);
    }

    // 3. One scene per shot: the clip (or the still moving), scaled to 9:16, with its sound padded to the scene's exact length.
    // Each scene opens by blending from a few extra frames of the one before, still in motion, so the joins are not cuts. The blend
    // sits inside the incoming scene: every scene keeps its length, so the voice-over and captions stay where they were.
    const captions: Cue[] = [];
    const titles: Cue[] = [];
    const concat = ["ffconcat version 1.0"];
    let firstFrame = 0;
    let previousTail: string | undefined;
    for (const [index, entry] of timeline.entries()) {
      await input.onProgress(`Building scene ${index + 1} of ${timeline.length}`, input.clip ? between(70, 85, index, timeline.length) : between(40, 80, index, timeline.length));
      const { shot, image, voiceFile, voiceSeconds, frames, clipFile, clipAudio } = entry;
      const length = seconds(frames);
      const start = firstFrame / FPS;
      const name = `scene-${shot.n}.mkv`;
      const tail = index < timeline.length - 1 ? `tail-${shot.n}.mkv` : undefined;
      const audioIn = clipAudio ? [] : voiceFile ? [...PROTOCOLS, "-i", voiceFile] : ["-f", "lavfi", "-t", length, "-i", "anullsrc=r=48000:cl=stereo"];
      const videoIn = clipFile ? [...PROTOCOLS, "-i", clipFile] : [...PROTOCOLS, "-i", image];
      // A clip is held on its last frame if the scene runs longer. Its own audio is only mapped when it carries the narration,
      // and is levelled per scene because each generated clip comes back at its own loudness.
      const picture = clipFile
        ? `fps=${FPS},scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},setsar=1,tpad=stop_mode=clone:stop_duration=${seconds(frames + TRANSITION_FRAMES)}`
        : cameraMove(index, frames + TRANSITION_FRAMES);
      const even = `fps=${FPS},format=yuv420p,settb=AVTB`;
      const graph = [
        previousTail
          ? `[0:v:0]${picture},${even}[new];[${clipAudio ? 1 : 2}:v:0]${even}[old];[old][new]xfade=transition=${ARRIVE[shot.beat]}:duration=${seconds(TRANSITION_FRAMES)}:offset=0[whole]`
          : `[0:v:0]${picture},${even}[whole]`,
        tail
          ? `[whole]split[a][b];[a]trim=end_frame=${frames}[body];[b]trim=start_frame=${frames}:end_frame=${frames + TRANSITION_FRAMES},setpts=PTS-STARTPTS[tail]`
          : `[whole]trim=end_frame=${frames}[body]`,
      ].join(";");
      const encode = ["-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p"];
      await run(ffmpeg, [...QUIET, ...videoIn, ...audioIn, ...(previousTail ? [...PROTOCOLS, "-i", previousTail] : []),
        "-filter_complex", graph,
        "-map", "[body]", "-map", clipAudio ? "0:a:0" : "1:a:0",
        "-af", `${clipAudio ? "loudnorm=I=-16:TP=-1.5:LRA=11," : ""}aresample=48000,apad=whole_dur=${length}`, "-t", length,
        ...encode, "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", name,
        ...(tail ? ["-map", "[tail]", ...encode, tail] : [])], { cwd: work, timeout: 60_000, env });
      previousTail = tail;
      concat.push(`file '${name}'`, `duration ${length}`);
      // One layer of words at a time: a shot with its own label shows the label, which is written to carry the ad with the sound off;
      // only a shot without one spells out its voice-over at the bottom. Two layers at once read as clutter, not as a film.
      if (shot.onScreenText?.trim()) titles.push({ text: shot.onScreenText, from: start, to: start + frames / FPS });
      else {
        const parts = captionParts(shot.voiceover);
        parts.forEach((text, i) => captions.push({ text, from: start + (i * voiceSeconds) / parts.length, to: start + ((i + 1) * voiceSeconds) / parts.length }));
      }
      firstFrame += frames;
    }

    // 4. Join, caption, even out the loudness once, and end exactly on the last frame.
    await input.onProgress("Adding captions and sound", 85);
    await writeFile(join(work, "scenes.ffconcat"), concat.join("\n") + "\n");
    await writeFile(join(work, "text.ass"), ass(captions, titles));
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
      // Complex shaping puts Hindi vowel signs where they belong; the `subtitles` filter cannot ask for it.
      "-vf", `ass=text.ass:fontsdir=${input.fontsDir}:shaping=complex`,
      ...sound, "-t", seconds(totalFrames),
      "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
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
