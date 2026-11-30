import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { Storyboard } from "@scout/contracts";

const exec = promisify(execFile);
const FPS = 30;
const WIDTH = 720;
const HEIGHT = 1280;
const MIN_FRAMES = 30 * FPS;
const MAX_FRAMES = 44 * FPS;
const ffmpeg = process.env.FFMPEG_BIN || "ffmpeg";
const ffprobe = process.env.FFPROBE_BIN || "ffprobe";
const FILE_PROTOCOLS = ["-protocol_whitelist", "file,pipe"];

async function run(binary: string, args: string[], cwd?: string, timeout = 60_000) {
  return exec(binary, args, { cwd, timeout, killSignal: "SIGKILL", maxBuffer: 512 * 1024 });
}

async function probe(file: string) {
  const result = await run(ffprobe, ["-v", "error", ...FILE_PROTOCOLS, "-show_entries",
    "format=duration:stream=codec_type,width,height,r_frame_rate,sample_rate,channels", "-of", "json", file], undefined, 12_000);
  return JSON.parse(result.stdout) as {
    format?: { duration?: string };
    streams?: Array<{ codec_type: string; width?: number; height?: number; r_frame_rate?: string; sample_rate?: string; channels?: number }>;
  };
}

function asset(files: string[], dir: string, shot: number, types: readonly string[]) {
  const allowed = types.map((ext) => `shot-${shot}.${ext}`);
  const matches = files.filter((name) => allowed.includes(name.toLowerCase()));
  if (matches.length > 1) throw new Error(`Shot ${shot} has multiple matching files. Keep one ${types.join("/")} file.`);
  return matches[0] && join(dir, matches[0]);
}

function voiceEndpoint(value: string) {
  const url = new URL(value);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("--voice-api must point to a local Scout API on loopback.");
  }
  return new URL("/v1/ai/speak", url);
}

async function narrate(url: URL, board: Storyboard, shot: Storyboard["shots"][number], dir: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json", "x-scout-project": board.projectId };
  if (process.env.SCOUT_API_KEY) headers.Authorization = `Bearer ${process.env.SCOUT_API_KEY}`;
  const response = await fetch(url, {
    method: "POST", headers, body: JSON.stringify({ text: shot.voiceover, lang: board.language }),
    signal: AbortSignal.timeout(30_000), redirect: "error",
  });
  const mime = response.headers.get("content-type")?.split(";")[0];
  const ext = mime === "audio/mpeg" ? "mp3" : mime === "audio/mp4" ? "m4a"
    : mime === "audio/wav" || mime === "audio/x-wav" ? "wav" : undefined;
  if (!response.ok || !ext) throw new Error(`Scout could not return supported narration for shot ${shot.n} (HTTP ${response.status}).`);
  const data = Buffer.from(await response.arrayBuffer());
  if (data.length === 0 || data.length > 10 * 1024 * 1024) throw new Error(`Scout returned an invalid narration size for shot ${shot.n}.`);
  const file = join(dir, `shot-${shot.n}.${ext}`);
  await writeFile(file, data, { flag: "wx" });
  return file;
}

function captionParts(text: string) {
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
const srt = (cues: Cue[]) => cues.map(({ from, to, text }, i) =>
  `${i + 1}\n${timecode(from)} --> ${timecode(to)}\n${text.replace(/[<>{}\\]/g, "").replace(/\s+/g, " ")}\n`).join("\n");
const seconds = (frames: number) => (frames / FPS).toFixed(6);

async function main() {
  const [from, to, option, api] = process.argv.slice(2);
  if (!from || !to || (option !== undefined && (option !== "--voice-api" || !api)) || process.argv.length > 6) {
    throw new Error("Usage: pnpm reel:render <unpacked-storyboard-dir> <new-output-dir> [--voice-api http://127.0.0.1:8787]");
  }
  const dir = resolve(from), output = resolve(to);
  if (existsSync(output)) throw new Error("Choose a new output directory.");
  const endpoint = api ? voiceEndpoint(api) : undefined;
  const board = Storyboard.parse(JSON.parse(await readFile(join(dir, "storyboard.json"), "utf8")));
  const shots = [...board.shots].sort((a, b) => a.n - b.n);
  if (new Set(shots.map(({ n }) => n)).size !== shots.length) throw new Error("Storyboard shot numbers must be unique.");
  const files = await readdir(dir);
  const inputs = shots.map((shot) => {
    const image = asset(files, dir, shot.n, ["png", "jpg", "jpeg", "webp"]);
    if (!image) throw new Error(`Add an image named shot-${shot.n}.png, .jpg, or .webp.`);
    const voice = asset(files, dir, shot.n, ["wav", "mp3", "m4a"]);
    if (!voice && !endpoint) throw new Error(`Add narration for shot ${shot.n} or specify --voice-api.`);
    return { shot, image, voice };
  });
  const { stdout: filters } = await run(ffmpeg, ["-hide_banner", "-filters"], undefined, 10_000);
  if (!/^\s*[^\s]+\s+subtitles\s/m.test(filters)) throw new Error("Install FFmpeg with the libass subtitles filter enabled.");
  const encoded = ["-hide_banner", "-loglevel", "error", "-nostdin"];
  for (const item of inputs) {
    const metadata = await probe(item.image);
    if (!metadata.streams?.some((stream) => stream.codec_type === "video" && stream.width && stream.height)) {
      throw new Error(`Could not read the image for shot ${item.shot.n}.`);
    }
  }

  const timeline = [];
  for (const item of inputs) {
    const voice = item.voice ?? await narrate(endpoint!, board, item.shot, dir);
    const metadata = await probe(voice);
    const voiceSeconds = Number(metadata.format?.duration);
    if (!Number.isFinite(voiceSeconds) || voiceSeconds <= 0 || !metadata.streams?.some((s) => s.codec_type === "audio")) {
      throw new Error(`Could not measure narration for shot ${item.shot.n}.`);
    }
    timeline.push({ ...item, voice, voiceSeconds, frames: Math.ceil(Math.max(item.shot.seconds, voiceSeconds + 0.35) * FPS) });
  }
  const measured = timeline.reduce((total, shot) => total + shot.frames, 0);
  if (measured > MAX_FRAMES) throw new Error(`The narration and shot holds need ${seconds(measured)} seconds. Shorten the storyboard to fit 44 seconds.`);
  const extra = Math.max(0, MIN_FRAMES - measured);
  const totalFrames = measured + extra;
  timeline.forEach((entry, index) => {
    entry.frames += Math.floor(extra / timeline.length) + Number(index < extra % timeline.length);
  });

  const work = await mkdtemp(join(tmpdir(), "scout-reel-"));
  try {
    const captions: Cue[] = [], titles: Cue[] = [];
    const manifest = [];
    const concat = ["ffconcat version 1.0"];
    let firstFrame = 0;
    for (const entry of timeline) {
      const { shot, image, voice, voiceSeconds, frames } = entry;
      const length = seconds(frames);
      const start = firstFrame / FPS;
      const name = `scene-${shot.n}.mkv`;
      await run(ffmpeg, [...encoded, ...FILE_PROTOCOLS, "-loop", "1", "-framerate", String(FPS), "-i", image,
        ...FILE_PROTOCOLS, "-i", voice, "-map", "0:v:0", "-map", "1:a:0",
        "-vf", `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},setsar=1`,
        "-af", `aresample=48000,apad=whole_dur=${length}`, "-t", length,
        "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-pix_fmt", "yuv420p",
        "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", name], work);
      concat.push(`file '${name}'`, `duration ${length}`);
      const parts = captionParts(shot.voiceover);
      parts.forEach((text, i) => captions.push({
        text, from: start + i * voiceSeconds / parts.length,
        to: start + (i + 1) * voiceSeconds / parts.length,
      }));
      if (shot.onScreenText?.trim()) titles.push({ text: shot.onScreenText, from: start, to: start + frames / FPS });
      manifest.push({ shot: shot.n, startSeconds: start, seconds: frames / FPS, narrationSeconds: voiceSeconds });
      firstFrame += frames;
    }

    await writeFile(join(work, "scenes.ffconcat"), concat.join("\n") + "\n");
    await writeFile(join(work, "captions.srt"), srt(captions));
    const titleFilter = "subtitles=titles.srt:force_style='Alignment=6,MarginV=18,MarginL=18,MarginR=18,FontSize=14,Outline=2'";
    const captionFilter = "subtitles=captions.srt:force_style='Alignment=2,MarginV=26,MarginL=18,MarginR=18,FontSize=11,Outline=2'";
    if (titles.length) await writeFile(join(work, "titles.srt"), srt(titles));
    await run(ffmpeg, [...encoded, ...FILE_PROTOCOLS, "-f", "concat", "-safe", "1", "-i", "scenes.ffconcat",
      "-vf", titles.length ? `${titleFilter},${captionFilter}` : captionFilter,
      "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-t", seconds(totalFrames),
      "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", "reel.mp4"], work);
    await run(ffmpeg, [...encoded, ...FILE_PROTOCOLS, "-i", "reel.mp4", "-frames:v", "1", "poster.jpg"], work, 15_000);
    const info = await probe(join(work, "reel.mp4"));
    const video = info.streams?.find((s) => s.codec_type === "video");
    const audio = info.streams?.find((s) => s.codec_type === "audio");
    const duration = Number(info.format?.duration);
    if (video?.width !== WIDTH || video.height !== HEIGHT || video.r_frame_rate !== "30/1" ||
        audio?.sample_rate !== "48000" || audio.channels !== 2 ||
        !Number.isFinite(duration) || Math.abs(duration - totalFrames / FPS) > 0.12) {
      throw new Error("The finished reel did not match the expected video, audio and timeline.");
    }
    await writeFile(join(work, "timeline.json"), JSON.stringify({
      storyboardId: board.id, revision: board.revision, durationSeconds: duration, shots: manifest,
    }, null, 2) + "\n");
    await mkdir(output);
    for (const name of ["reel.mp4", "poster.jpg", "captions.srt", "timeline.json"]) {
      await copyFile(join(work, name), join(output, name));
    }
    console.log(`Saved a ${duration.toFixed(2)} s, ${WIDTH}×${HEIGHT} reel at ${join(output, "reel.mp4")}`);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  const diagnostic = error as Error & { stderr?: string };
  console.error(diagnostic.stderr?.trim() || diagnostic.message);
  process.exitCode = 1;
});
