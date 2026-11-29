import json
from pathlib import Path

from scout_media.segment import Word, group_words, retrieve, segment

AD = [
    # 0–3.6 s problem-first hook
    Word(0.2, 0.6, "Tired"), Word(0.6, 0.8, "of"), Word(0.8, 1.2, "the"), Word(1.2, 1.7, "white"), Word(1.7, 2.1, "cast?"),
    Word(2.3, 2.9, "Mera"), Word(2.9, 3.6, "sunscreen"),
    # pause → intro
    Word(4.6, 5.1, "Introducing"), Word(5.1, 5.4, "our"), Word(5.4, 5.8, "new"), Word(5.8, 6.4, "gel"), Word(6.4, 7.0, "SPF"),
    # pause → demo
    Word(8.2, 8.6, "Watch"), Word(8.6, 8.8, "it"), Word(8.8, 9.3, "blend"), Word(9.3, 9.5, "in"), Word(9.5, 9.8, "ten"), Word(9.8, 10.4, "seconds"),
    # pause → CTA
    Word(12.0, 12.4, "Shop"), Word(12.4, 12.7, "now,"), Word(12.7, 13.2, "link"), Word(13.2, 13.4, "in"), Word(13.4, 13.8, "bio"),
]


def test_groups_split_on_pauses():
    assert [len(g) for g in group_words(AD)] == [7, 5, 6, 5]


def test_labels_follow_creative_structure():
    labels = [s.label for s in segment(AD)]
    assert labels == ["hook", "product_intro", "demonstration", "offer_cta"]


def test_timestamps_are_preserved():
    segs = segment(AD)
    assert segs[0].start == 0.2 and segs[-1].end == 13.8
    assert all(a.end <= b.start for a, b in zip(segs, segs[1:]))


def test_contract_shape_and_retrieval():
    segs = [s.to_contract() for s in segment(AD)]
    assert set(segs[0]) == {"start", "end", "label", "labelSource", "transcript", "onScreenText", "frameRefs"}
    hits = retrieve(segs, "white cast opening")
    assert hits and hits[0]["label"] == "hook"


def test_sample_fingerprint_matches_contract():
    fp = json.loads((Path(__file__).parent.parent / "samples" / "synthetic-fingerprint.json").read_text())
    assert fp["synthetic"] is True
    assert all(s["labelSource"] in {"heuristic", "model", "human"} for s in fp["segments"])
