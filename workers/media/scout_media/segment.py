"""Turn word-level timestamps into labelled creative segments.

Pure functions, no I/O, so they are unit-tested without WhisperX or FFmpeg.
Labels are heuristic interpretations (label_source="heuristic"), never facts.
"""
from __future__ import annotations

from dataclasses import dataclass, field, asdict
import re

LABELS = ("hook", "problem", "product_intro", "demonstration", "social_proof", "offer_cta", "other")

# English + Hindi/Hinglish cue words. Extend from labelled examples in evals/fixtures.
CUES: dict[str, tuple[str, ...]] = {
    "problem": ("tired of", "problem", "hate", "white cast", "sticky", "greasy", "pareshan", "dikhta tha", "issue", "ghost"),
    "product_intro": ("introducing", "meet", "new", "our", "presenting", "launch", "spf"),
    "demonstration": ("watch", "see how", "blend", "apply", "test", "seconds", "dekho", "lagao"),
    "social_proof": ("reviews", "customers", "dermatologist", "recommended", "rated", "lakh", "trusted"),
    "offer_cta": ("buy", "shop", "order", "link in bio", "discount", "off", "₹", "rs", "abhi", "today", "free delivery"),
}


@dataclass(frozen=True)
class Word:
    start: float
    end: float
    text: str


@dataclass
class Segment:
    start: float
    end: float
    label: str
    label_source: str = "heuristic"
    transcript: str = ""
    on_screen_text: list[str] = field(default_factory=list)
    frame_refs: list[str] = field(default_factory=list)

    def to_contract(self) -> dict:
        d = asdict(self)
        return {
            "start": round(d["start"], 2),
            "end": round(d["end"], 2),
            "label": d["label"],
            "labelSource": d["label_source"],
            "transcript": d["transcript"],
            "onScreenText": d["on_screen_text"],
            "frameRefs": d["frame_refs"],
        }


def group_words(words: list[Word], pause: float = 0.6, max_len: float = 8.0) -> list[list[Word]]:
    """Split on silences longer than `pause` or when a group would exceed `max_len` seconds."""
    groups: list[list[Word]] = []
    for w in sorted(words, key=lambda x: x.start):
        if not groups:
            groups.append([w])
            continue
        cur = groups[-1]
        if w.start - cur[-1].end > pause or w.end - cur[0].start > max_len:
            groups.append([w])
        else:
            cur.append(w)
    return groups


def _score(text: str) -> dict[str, int]:
    t = text.lower()
    return {lab: sum(1 for c in cues if re.search(rf"(?<!\w){re.escape(c)}(?!\w)", t)) for lab, cues in CUES.items()}


def label_group(text: str, start: float, index: int, total: int) -> str:
    scores = _score(text)
    best = max(scores, key=lambda k: scores[k])
    if index == 0 and start < 5.0:
        # The opening is the hook by position; if it names a problem it is a problem-first hook.
        return "hook"
    if index == total - 1 and scores["offer_cta"] > 0:
        return "offer_cta"
    return best if scores[best] > 0 else "other"


def segment(words: list[Word], pause: float = 0.6, max_len: float = 8.0) -> list[Segment]:
    groups = group_words(words, pause=pause, max_len=max_len)
    out: list[Segment] = []
    for i, g in enumerate(groups):
        text = " ".join(w.text.strip() for w in g).strip()
        out.append(Segment(start=g[0].start, end=g[-1].end, label=label_group(text, g[0].start, i, len(groups)), transcript=text))
    return merge_adjacent(out, pause=pause, max_len=max_len)


def merge_adjacent(segs: list[Segment], pause: float = 0.6, max_len: float = 8.0) -> list[Segment]:
    """Merge equal labels only if the original temporal boundaries remain valid."""
    merged: list[Segment] = []
    for s in segs:
        if (merged and merged[-1].label == s.label and s.label != "hook"
                and s.start - merged[-1].end <= pause
                and max(s.end, merged[-1].end) - merged[-1].start <= max_len):
            m = merged[-1]
            m.end = max(m.end, s.end)
            m.transcript = f"{m.transcript} {s.transcript}".strip()
        else:
            merged.append(s)
    return merged


def retrieve(segments: list[dict], query: str, k: int = 3) -> list[dict]:
    """Keyword retrieval over a fingerprint: process the media once, query it many times."""
    terms = [t for t in re.findall(r"\w+", query.lower()) if len(t) > 2]
    def score(s: dict) -> float:
        hay = f"{s.get('label', '')} {s.get('transcript', '')} {' '.join(s.get('onScreenText', []))}".lower()
        return sum(hay.count(t) for t in terms) + (0.5 if s.get("label") in query.lower() else 0)
    ranked = sorted(segments, key=score, reverse=True)
    return [s for s in ranked[:k] if score(s) > 0]
