"""The cleaner cuts exactly the bad spans of a synthetic clip, the same way every time."""
import shutil
import subprocess

import pytest

cv2 = pytest.importorskip("cv2")
pytestmark = pytest.mark.skipif(not shutil.which("ffmpeg"), reason="needs ffmpeg")

from scout_media.clean import CleanSettings, plan, render  # noqa: E402

V = "testsrc2=size=360x640:rate=30"
A = "sine=frequency=440:sample_rate=48000"


def make(tmp, name, video, audio, seconds, vf=None):
    out = tmp / f"{name}.mp4"
    args = ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"{video}:d={seconds}", "-f", "lavfi", "-i", audio, "-t", str(seconds)]
    if vf:
        args += ["-vf", vf]
    subprocess.run(args + ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "48000", str(out)], check=True)
    return out


@pytest.fixture(scope="module")
def raw(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("clean")
    parts = [
        make(tmp, "good1", V, A, 2),
        make(tmp, "black", "color=black:size=360x640:rate=30", "anullsrc=r=48000:cl=mono", 1),
        make(tmp, "good2", V, A, 2, "hue=h=90"),
        make(tmp, "frozen", V, A, 1.5, "select=eq(n\\,0),loop=-1:1:0,setpts=N/30/TB"),
        make(tmp, "blurred", V, A, 1.5, "boxblur=25:3"),
        make(tmp, "silent", V, "anullsrc=r=48000:cl=mono", 2),
        make(tmp, "good3", V, A, 2),
    ]
    (tmp / "list.txt").write_text("".join(f"file {p.name}\n" for p in parts))
    out = tmp / "raw.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(tmp / "list.txt"),
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "48000", str(out)], check=True)
    return out


def test_keeps_only_the_good_spans(raw):
    p = plan(str(raw))
    kept = [(round(k.start), round(k.end)) for k in p.keep]
    assert kept == [(0, 2), (3, 5), (10, 12)]
    reasons = {r for span in p.removed for r in span.reasons}
    assert {"black", "frozen", "blurred", "silent"} <= reasons


def test_same_input_same_cut(raw):
    assert plan(str(raw)).to_json() == plan(str(raw)).to_json()


def test_renders_a_reel_of_the_kept_length(raw, tmp_path):
    p = plan(str(raw), CleanSettings(width=360, height=640))
    out = render(p, str(tmp_path / "cut.mp4"))
    duration = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out],
                                    check=True, capture_output=True, text=True).stdout)
    fades = sum(1 for a, b in zip(p.keep, p.keep[1:]) if b.start - a.end > 0.05) * p.settings.crossfade
    assert abs(duration - (sum(k.length for k in p.keep) - fades)) < 0.5
