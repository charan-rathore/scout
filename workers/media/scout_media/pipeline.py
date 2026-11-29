"""Media Fingerprint pipeline: decode once, align speech, segment, keep timestamps.

Only process media you own, licensed, or a consented sample (see docs/security.md).
WhisperX is optional at import time so tests and CI run without a GPU.
"""
from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
from pathlib import Path

from .segment import Segment, Word, segment

PIPELINE_VERSION = "0.1.0"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _need(binary: str) -> str:
    found = shutil.which(binary)
    if not found:
        raise RuntimeError(f"{binary} not found on PATH. Install FFmpeg.")
    return found


def probe_duration(path: Path) -> float:
    out = subprocess.run(
        [_need("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)],
        check=True, capture_output=True, text=True,
    )
    return float(json.loads(out.stdout)["format"]["duration"])


def extract_audio(path: Path, out_wav: Path) -> Path:
    """16 kHz mono PCM: what WhisperX (and Wispr's API) expect."""
    subprocess.run(
        [_need("ffmpeg"), "-y", "-loglevel", "error", "-i", str(path), "-ac", "1", "-ar", "16000", "-vn", str(out_wav)],
        check=True,
    )
    return out_wav


def extract_frame(path: Path, at: float, out_jpg: Path) -> Path:
    subprocess.run(
        [_need("ffmpeg"), "-y", "-loglevel", "error", "-ss", f"{at:.2f}", "-i", str(path), "-frames:v", "1", "-q:v", "4", str(out_jpg)],
        check=True,
    )
    return out_jpg


def transcribe_words(wav: Path, model_name: str = "small", language: str | None = None, device: str = "cpu") -> tuple[list[Word], str, str]:
    """WhisperX: batched transcription + forced alignment → word timestamps.

    Returns (words, detected_language, aligner_name). Hindi alignment quality depends on
    the wav2vec2 model WhisperX picks for 'hi'; check its licence before shipping (docs/licensing.md).
    """
    try:
        import whisperx  # type: ignore
    except ImportError as e:  # pragma: no cover - exercised only with the [asr] extra
        raise RuntimeError("WhisperX not installed. pip install -e 'workers/media[asr]'") from e
    audio = whisperx.load_audio(str(wav))
    model = whisperx.load_model(model_name, device, compute_type="int8" if device == "cpu" else "float16", language=language)
    result = model.transcribe(audio, batch_size=8)
    lang = result.get("language", language or "unknown")
    align_model, meta = whisperx.load_align_model(language_code=lang, device=device)
    aligned = whisperx.align(result["segments"], align_model, meta, audio, device, return_char_alignments=False)
    words = [
        Word(float(w["start"]), float(w["end"]), str(w["word"]))
        for seg in aligned["segments"]
        for w in seg.get("words", [])
        if "start" in w and "end" in w
    ]
    return words, lang, getattr(align_model, "name_or_path", "wav2vec2")


def fingerprint(path: Path, asset_id: str, work_dir: Path, model_name: str = "small", language: str | None = None) -> dict:
    work_dir.mkdir(parents=True, exist_ok=True)
    duration = probe_duration(path)
    wav = extract_audio(path, work_dir / "audio.wav")
    words, lang, aligner = transcribe_words(wav, model_name=model_name, language=language)
    segs: list[Segment] = segment(words)
    for i, s in enumerate(segs):
        mid = (s.start + s.end) / 2
        frame = extract_frame(path, mid, work_dir / f"frame_{i:02d}.jpg")
        s.frame_refs.append(frame.name)
    return {
        "assetId": asset_id,
        "contentHash": sha256_file(path),
        "durationSeconds": round(duration, 2),
        "language": lang,
        "pipeline": {"asr": f"whisperx:{model_name}", "aligner": aligner, "version": PIPELINE_VERSION},
        "segments": [s.to_contract() for s in segs],
        "synthetic": False,
    }
