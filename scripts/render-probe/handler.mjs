// Render probe: how long does a reel assemble take inside one serverless function?
// Synthetic inputs only (no keys, no network): per-shot stills with a slow zoom, a voice-like track per shot, then the same assemble
// steps a real reel needs: normalise, join, loudness once, and end on video.
// NOTE: the final pass pads audio to the KNOWN duration (apad=whole_dur + -t). The common `apad` + `-shortest` + `-c:v copy` idiom never
// terminates on ffmpeg 7.0.2 (found by this probe); it only worked on 7.1.1. Query: ?seconds=30&shots=6&w=720&h=1280&par=0
import { spawn } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("./ffmpeg", import.meta.url));
const BIN = process.env.FFMPEG_BIN || "/tmp/ffmpeg";
let invocations = 0;
let peakRss = 0;
let peakChild = 0;
const sampleMem = () => (peakRss = Math.max(peakRss, process.memoryUsage().rss));
/** ffmpeg is a child process, so Node's own RSS misses it: read the child's resident memory from /proc (Linux only). */
const sampleChild = (pid) => {
  try {
    const m = /VmRSS:\s+(\d+) kB/.exec(readFileSync(`/proc/${pid}/status`, "utf8"));
    if (m) peakChild = Math.max(peakChild, Number(m[1]) / 1024);
  } catch {
    /* not Linux, or the process just exited */
  }
};

function ensureBin() {
  if (process.env.FFMPEG_BIN) return 0;
  const t0 = Date.now();
  if (!existsSync(BIN)) {
    copyFileSync(SRC, BIN); // the function directory is read-only: copy the binary to /tmp once per instance
    chmodSync(BIN, 0o755);
  }
  return Date.now() - t0;
}

const KILL_AFTER_MS = Number(process.env.FFMPEG_KILL_MS ?? 45_000);
function run(args, { timeoutMs = KILL_AFTER_MS } = {}) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    // stdin ignored and -nostdin: an open stdin pipe can leave ffmpeg waiting for interactive commands in a non-terminal runtime.
    const p = spawn(BIN, ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    const timer = setInterval(() => (sampleMem(), sampleChild(p.pid)), 100);
    // a render that does not finish is killed and reported, never left to run into the function's own timeout
    const killer = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.on("error", (e) => (clearInterval(timer), clearTimeout(killer), reject(e)));
    p.on("close", (code, signal) => {
      clearInterval(timer);
      clearTimeout(killer);
      sampleMem();
      code === 0 ? resolve(Date.now() - t0) : reject(new Error(`ffmpeg ${signal ? `killed (${signal}) after ${Date.now() - t0} ms` : `exit ${code}`}: ${err.slice(0, 400)}`));
    });
  });
}

/** `?mode=diag`: a ladder of tiny ffmpeg jobs, each with its own short timeout, to find which operation stalls. */
export async function diag() {
  ensureBin();
  const dir = path.join(os.tmpdir(), `diag-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  const steps = [
    ["color to png 64x64", ["-f", "lavfi", "-i", "color=c=red:s=64x64:d=1", "-frames:v", "1", `${dir}/a.png`]],
    ["testsrc2 to png 64x64", ["-f", "lavfi", "-i", "testsrc2=size=64x64:rate=1", "-frames:v", "1", `${dir}/b.png`]],
    ["testsrc2 to png 1080x1920", ["-f", "lavfi", "-i", "testsrc2=size=1080x1920:rate=1", "-frames:v", "1", `${dir}/c.png`]],
    ["testsrc2 1080x1920 + hue to png", ["-f", "lavfi", "-i", "testsrc2=size=1080x1920:rate=1", "-vf", "hue=h=45", "-frames:v", "1", `${dir}/d.png`]],
    ["x264 1 s 720x1280 color, threads auto", ["-f", "lavfi", "-i", "color=c=blue:s=720x1280:r=30:d=1", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", `${dir}/e.mp4`]],
    ["x264 1 s 720x1280 color, -threads 1", ["-f", "lavfi", "-i", "color=c=blue:s=720x1280:r=30:d=1", "-threads", "1", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", `${dir}/f.mp4`]],
    ["sine to wav 1 s", ["-f", "lavfi", "-i", "sine=frequency=220:duration=1", "-ar", "48000", `${dir}/g.wav`]],
  ];
  const out = [];
  for (const [name, args] of steps) {
    try {
      out.push({ name, ms: await run(["-loglevel", "info", ...args], { timeoutMs: 8000 }) });
    } catch (e) {
      out.push({ name, error: String(e.message).slice(0, 300) });
    }
  }
  rmSync(dir, { recursive: true, force: true });
  return { ok: true, mode: "diag", steps: out };
}

/** `?mode=version`: does the binary start at all, and how fast? Returns its first line of output. */
export async function version() {
  const t0 = Date.now();
  const binMs = ensureBin();
  const out = await new Promise((resolve) => {
    const p = spawn(BIN, ["-nostdin", "-version"], { stdio: ["ignore", "pipe", "pipe"] });
    let s = "";
    p.stdout.on("data", (d) => (s += d));
    p.on("error", (e) => resolve(`spawn error: ${e.message}`));
    p.on("close", (code) => resolve(`exit ${code}: ${s.split("\n")[0]}`));
    setTimeout(() => (p.kill("SIGKILL"), resolve("timed out after 10 s")), 10_000);
  });
  return { ok: true, mode: "version", binaryCopyMs: binMs, ms: Date.now() - t0, ffmpeg: out, region: process.env.VERCEL_REGION, cpus: os.cpus().length, totalMemMb: Math.round(os.totalmem() / 1048576), node: process.version };
}

const dirBytes = (d) => readdirSync(d).reduce((n, f) => n + statSync(path.join(d, f)).size, 0);

export async function probe({ seconds = 30, shots = 6, w = 720, h = 1280, par = false, keep = false }) {
  const warm = invocations++ > 0;
  const total0 = Date.now();
  const binMs = ensureBin();
  const dir = path.join(os.tmpdir(), `probe-${total0}`);
  mkdirSync(dir, { recursive: true });
  const d = seconds / shots;
  const idx = [...Array(shots).keys()];
  const t = {};
  const timed = async (name, fn) => {
    const t0 = Date.now();
    try {
      const r = await fn();
      t[name] = (t[name] ?? 0) + (Date.now() - t0);
      return r;
    } catch (e) {
      throw new Error(`[phase ${name}] ${e.message} (phases so far: ${JSON.stringify(t)})`);
    }
  };
  try {
    // stand-ins for generated images and synthesised voice lines
    await timed("stills", () => Promise.all(idx.map((i) => run(["-f", "lavfi", "-i", `testsrc2=size=1080x1920:rate=1`, "-vf", `hue=h=${i * 45}`, "-frames:v", "1", path.join(dir, `s${i}.png`)]))));
    await timed("voice", () => Promise.all(idx.map((i) => run(["-f", "lavfi", "-i", `sine=frequency=${180 + i * 25}:duration=${d}`, "-af", "tremolo=f=6:d=0.7", "-ar", "48000", "-ac", "2", path.join(dir, `v${i}.wav`)]))));

    const clip = (i) =>
      run(["-loglevel", "info", "-stats",
        "-i", path.join(dir, `s${i}.png`), "-i", path.join(dir, `v${i}.wav`),
        "-filter_complex", `[0:v]scale=${w * 2}:-2,zoompan=z='min(zoom+0.0012,1.18)':d=${Math.round(d * 30)}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${w}x${h}:fps=30,setsar=1,format=yuv420p[v]`,
        "-map", "[v]", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-t", String(d),
        path.join(dir, `c${i}.mp4`),
      ]);
    if (par) await timed("clips", () => Promise.all(idx.map(clip)));
    else for (const i of idx) await timed("clips", () => clip(i));

    const list = idx.map((i) => `file '${path.join(dir, `c${i}.mp4`)}'`).join("\n");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(path.join(dir, "list.txt"), list);
    await timed("join", () => run(["-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"), "-c", "copy", path.join(dir, "joined.mp4")]));
    await timed("final", () => run(["-i", path.join(dir, "joined.mp4"), "-af", `loudnorm=I=-14:TP=-1.5:LRA=11,apad=whole_dur=${seconds}`, "-t", String(seconds), "-c:v", "copy", "-c:a", "aac", "-ar", "48000", "-movflags", "+faststart", path.join(dir, "reel.mp4")]));
    const out = statSync(path.join(dir, "reel.mp4")).size;
    const info = await new Promise((resolve) => {
      const p = spawn(BIN, ["-nostdin", "-hide_banner", "-i", path.join(dir, "reel.mp4")], { stdio: ["ignore", "ignore", "pipe"] });
      let e = "";
      p.stderr.on("data", (d) => (e += d));
      p.on("close", () => resolve({ size: /Video:.*?, (\d+x\d+)/.exec(e)?.[1], duration: /Duration: ([\d:.]+)/.exec(e)?.[1] }));
    });
    const { readFileSync: rf } = await import("node:fs");
    const bytes = keep ? rf(path.join(dir, "reel.mp4")) : undefined;
    const tmpBytes = dirBytes(dir);
    return {
      ok: true, warm, ms: Date.now() - total0, phases: { binary: binMs, ...t }, request: { seconds, shots, w, h, par },
      reelBytes: out, outputSize: info.size, outputDuration: info.duration, bytes, tmpBytes, peakNodeRssMb: Math.round(peakRss / 1048576), peakFfmpegRssMb: Math.round(peakChild), cpus: os.cpus().length, totalMemMb: Math.round(os.totalmem() / 1048576),
      lambdaMemMb: process.env.AWS_LAMBDA_FUNCTION_MEMORY_SIZE, region: process.env.VERCEL_REGION, node: process.version,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export default async function handler(req, res) {
  const q = new URL(req.url ?? "/", "http://x").searchParams;
  // each parameter has its own bound (an earlier shared clamp of 120 silently turned a 720x1280 request into 120x120)
  const n = (k, def, max) => Math.max(1, Math.min(max, Number(q.get(k) ?? def) || def));
  try {
    if (q.get("mode") === "echo") return void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true, mode: "echo", t: Date.now(), region: process.env.VERCEL_REGION }));
    if (q.get("mode") === "diag") return void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(await diag()));
    if (q.get("mode") === "version") return void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(await version()));
    const keep = q.get("mode") === "reel";
    const r = await probe({ seconds: n("seconds", 30, 120), shots: n("shots", 6, 24), w: n("w", 720, 2160), h: n("h", 1280, 3840), par: q.get("par") === "1", keep });
    if (keep) return void res.writeHead(200, { "content-type": "video/mp4", "x-probe-ms": String(r.ms) }).end(r.bytes);
    delete r.bytes;
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(r));
  } catch (e) {
    res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, error: String(e.message ?? e).slice(0, 600) }));
  }
}
