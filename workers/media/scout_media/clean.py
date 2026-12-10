"""Deterministic clean-up of an owner's raw clip into a tight cut.

The same input and settings always give the same cut. Every step runs in a fixed order and writes down why it
removed each span, so a person (or Scout, out loud) can say exactly what was cut and undo it:

  1. probe        duration, frame rate, whether there is sound
  2. look         every frame at 160 px: black, frozen, blurred, shaky, and where the scene changes
  3. listen       silences longer than `min_silence` (FFmpeg silencedetect)
  4. decide       keep the spans that are not bad on any count; join tiny gaps, drop slivers, pad the edges
  5. cut          trim each kept span; a short crossfade only where the cut jumps (not at a real scene change)
  6. finish       9:16 at 1080x1920, loudness to -14 LUFS, H.264 + AAC

Needs ffmpeg/ffprobe on PATH and `opencv-python-headless` + `numpy` (the `clean` extra).
"""
from __future__ import annotations

import json
import re
import subprocess
from dataclasses import asdict, dataclass, field
from pathlib import Path

ANALYSIS_FPS = 10
ANALYSIS_WIDTH = 160


@dataclass(frozen=True)
class CleanSettings:
    black_luma: float = 18.0          # mean luma (0-255) under this is a black frame
    frozen_diff: float = 0.6          # mean abs difference to the previous frame under this is frozen
    frozen_min_s: float = 0.5         # only a freeze at least this long is cut
    blur_ratio: float = 0.25          # sharpness under this share of the clip's median is blurred
    shake_px: float = 6.0             # frame-to-frame jitter (in 160 px frames) above this is shaky
    scene_cut: float = 0.45           # histogram distance above this is a scene change
    silence_db: float = -35.0
    min_silence: float = 0.6          # only silences at least this long are cut (needs sound in the clip)
    cut_silence: bool = True
    join_gap: float = 0.25            # kept spans closer than this are joined
    min_keep: float = 0.6             # kept spans shorter than this are dropped
    pad: float = 0.08                 # breathing room either side of a kept span
    crossfade: float = 0.18           # crossfade at a jump cut, seconds
    width: int = 1080
    height: int = 1920
    loudness: float = -14.0


@dataclass
class Span:
    start: float
    end: float
    reasons: list[str] = field(default_factory=list)

    @property
    def length(self) -> float:
        return self.end - self.start


@dataclass
class CleanPlan:
    source: str
    duration: float
    has_audio: bool
    keep: list[Span]
    removed: list[Span]
    scene_changes: list[float]
    settings: CleanSettings

    def to_json(self) -> str:
        return json.dumps({
            "source": self.source, "duration": round(self.duration, 3), "has_audio": self.has_audio,
            "kept_seconds": round(sum(s.length for s in self.keep), 3),
            "keep": [asdict(s) for s in self.keep], "removed": [asdict(s) for s in self.removed],
            "scene_changes": self.scene_changes, "settings": asdict(self.settings),
        }, indent=2)


def _run(args: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(args, check=True, capture_output=True, text=True)


def probe(path: str) -> tuple[float, bool]:
    out = json.loads(_run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type",
                           "-of", "json", path]).stdout)
    duration = float(out["format"]["duration"])
    return duration, any(s.get("codec_type") == "audio" for s in out.get("streams", []))


def look(path: str, s: CleanSettings) -> tuple[list[dict], list[float]]:
    """Per analysed frame: time and which bad kinds it is. Also the times of scene changes."""
    import cv2
    import numpy as np

    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vf",
                          f"fps={ANALYSIS_FPS},scale={ANALYSIS_WIDTH}:-2,format=gray", "-f", "rawvideo", "-"],
                         check=True, capture_output=True).stdout
    w = ANALYSIS_WIDTH
    # The analysed height follows the source's aspect; work it out from the byte count of one frame.
    probe_h = json.loads(_run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                               "stream=width,height", "-of", "json", path]).stdout)["streams"][0]
    h = int(round(probe_h["height"] * w / probe_h["width"] / 2) * 2)
    frames = np.frombuffer(raw, dtype=np.uint8)[: (len(raw) // (w * h)) * w * h].reshape(-1, h, w)

    sharp = np.array([cv2.Laplacian(f, cv2.CV_64F).var() for f in frames]) if len(frames) else np.array([])
    median_sharp = float(np.median(sharp)) if len(sharp) else 0.0
    rows: list[dict] = []
    scenes: list[float] = []
    prev = None
    prev_hist = None
    shifts: list[float] = []
    for i, f in enumerate(frames):
        t = i / ANALYSIS_FPS
        bad: list[str] = []
        if f.mean() < s.black_luma:
            bad.append("black")
        if median_sharp > 0 and sharp[i] < s.blur_ratio * median_sharp and "black" not in bad:
            bad.append("blurred")
        hist = cv2.calcHist([f], [0], None, [32], [0, 256])
        cv2.normalize(hist, hist)
        if prev is not None:
            diff = float(np.abs(f.astype(np.int16) - prev.astype(np.int16)).mean())
            if diff < s.frozen_diff:
                bad.append("frozen")
            change = cv2.compareHist(prev_hist, hist, cv2.HISTCMP_BHATTACHARYYA)
            if change > s.scene_cut:
                scenes.append(round(t, 3))
            else:
                (dx, dy), _ = cv2.phaseCorrelate(np.float32(prev), np.float32(f))
                shifts.append((dx * dx + dy * dy) ** 0.5)
        rows.append({"t": t, "bad": bad})
        prev, prev_hist = f, hist

    # Shake is jitter, not a steady pan: a large change in motion from one frame to the next.
    if len(shifts) > 2:
        motion = np.array(shifts)
        jitter = np.abs(np.diff(motion))
        for i, j in enumerate(jitter):
            if j > s.shake_px and i + 2 < len(rows):
                rows[i + 2]["bad"].append("shaky")

    # A freeze only counts when it lasts; a single repeated frame is fine.
    run_start = None
    for i, r in enumerate(rows + [{"t": len(rows) / ANALYSIS_FPS, "bad": []}]):
        if "frozen" in r["bad"]:
            run_start = i if run_start is None else run_start
            continue
        if run_start is not None and (i - run_start) / ANALYSIS_FPS < s.frozen_min_s:
            for k in range(run_start, i):
                rows[k]["bad"].remove("frozen")
        run_start = None
    return rows, scenes


def listen(path: str, s: CleanSettings) -> list[Span]:
    err = subprocess.run(["ffmpeg", "-v", "info", "-i", path, "-af",
                          f"silencedetect=noise={s.silence_db}dB:d={s.min_silence}", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    starts = [float(x) for x in re.findall(r"silence_start: (-?[\d.]+)", err)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", err)]
    out: list[Span] = []
    for i, start in enumerate(starts):
        end = ends[i] if i < len(ends) else float("inf")
        out.append(Span(max(0.0, start), end, ["silent"]))
    return out


def decide(duration: float, rows: list[dict], silences: list[Span], s: CleanSettings) -> tuple[list[Span], list[Span]]:
    step = 1 / ANALYSIS_FPS
    bad_at: list[set[str]] = [set(r["bad"]) for r in rows]
    for sil in silences:
        for i, r in enumerate(rows):
            if sil.start <= r["t"] < min(sil.end, duration):
                bad_at[i].add("silent")

    removed: list[Span] = []
    keep: list[Span] = []
    for i, reasons in enumerate(bad_at):
        t0, t1 = rows[i]["t"], min(duration, rows[i]["t"] + step)
        target = removed if reasons else keep
        if target and abs(target[-1].end - t0) < 1e-6 and (not reasons or set(target[-1].reasons) == reasons):
            target[-1].end = t1
        else:
            target.append(Span(t0, t1, sorted(reasons)))

    joined: list[Span] = []
    for span in keep:
        if joined and span.start - joined[-1].end < s.join_gap:
            joined[-1].end = span.end
        else:
            joined.append(Span(span.start, span.end))
    final = [Span(max(0.0, k.start - s.pad), min(duration, k.end + s.pad)) for k in joined if k.length >= s.min_keep]
    merged: list[Span] = []
    for span in final:
        if merged and span.start <= merged[-1].end:
            merged[-1].end = max(merged[-1].end, span.end)
        else:
            merged.append(span)
    return merged, removed


def plan(path: str, s: CleanSettings = CleanSettings()) -> CleanPlan:
    duration, has_audio = probe(path)
    rows, scenes = look(path, s)
    silences = listen(path, s) if has_audio and s.cut_silence else []
    keep, removed = decide(duration, rows, silences, s)
    return CleanPlan(path, duration, has_audio, keep, removed, scenes, s)


def render(p: CleanPlan, out: str) -> str:
    """Cut the kept spans together. Joins that skip time get a short crossfade; the rest butt-join."""
    s = p.settings
    if not p.keep:
        raise ValueError("Nothing left to keep: the whole clip was black, frozen, blurred, shaky or silent.")
    fit = (f"scale={s.width}:{s.height}:force_original_aspect_ratio=increase,crop={s.width}:{s.height},"
           f"setsar=1,fps=30,format=yuv420p")
    parts, labels = [], []
    for i, k in enumerate(p.keep):
        parts.append(f"[0:v]trim={k.start:.3f}:{k.end:.3f},setpts=PTS-STARTPTS,{fit}[v{i}]")
        if p.has_audio:
            parts.append(f"[0:a]atrim={k.start:.3f}:{k.end:.3f},asetpts=PTS-STARTPTS,aresample=48000[a{i}]")
        labels.append(i)

    v, a, t = "[v0]", "[a0]" if p.has_audio else None, p.keep[0].length
    for i in labels[1:]:
        prev, cur = p.keep[i - 1], p.keep[i]
        jump = cur.start - prev.end > 0.05 and not any(prev.end - 0.2 <= c <= cur.start + 0.2 for c in p.scene_changes)
        fade = min(s.crossfade, prev.length / 2, cur.length / 2) if jump else 0.0
        if fade > 0:
            parts.append(f"{v}[v{i}]xfade=transition=fade:duration={fade:.3f}:offset={t - fade:.3f}[vx{i}]")
            if p.has_audio:
                parts.append(f"{a}[a{i}]acrossfade=d={fade:.3f}[ax{i}]")
        else:
            parts.append(f"{v}[v{i}]concat=n=2:v=1:a=0[vx{i}]")
            if p.has_audio:
                parts.append(f"{a}[a{i}]concat=n=2:v=0:a=1[ax{i}]")
        v, a, t = f"[vx{i}]", f"[ax{i}]" if p.has_audio else None, t + cur.length - fade
    if p.has_audio:
        parts.append(f"{a}loudnorm=I={s.loudness}:TP=-1.5:LRA=11[aout]")
    args = ["ffmpeg", "-y", "-v", "error", "-i", p.source, "-filter_complex", ";".join(parts), "-map", v]
    args += ["-map", "[aout]", "-c:a", "aac", "-b:a", "160k"] if p.has_audio else ["-an"]
    args += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-movflags", "+faststart", out]
    _run(args)
    return out


def main(argv: list[str] | None = None) -> None:
    import argparse
    ap = argparse.ArgumentParser(description="Clean a raw clip: cut black, frozen, blurred, shaky and silent spans.")
    ap.add_argument("input")
    ap.add_argument("output", nargs="?", help="where to write the cut (omit to print the plan only)")
    ap.add_argument("--plan-json", help="also write the plan with every cut and its reason here")
    ap.add_argument("--keep-silence", action="store_true", help="don't cut silences (music-only clips)")
    a = ap.parse_args(argv)
    p = plan(a.input, CleanSettings(cut_silence=not a.keep_silence))
    if a.plan_json:
        Path(a.plan_json).write_text(p.to_json())
    if a.output:
        render(p, a.output)
    print(p.to_json())


if __name__ == "__main__":
    main()
