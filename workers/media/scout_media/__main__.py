"""CLI: python -m scout_media fingerprint ad.mp4 --asset-id media_1 --out fp.json
        python -m scout_media search fp.json "white cast opening"
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .segment import retrieve


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="scout_media")
    sub = p.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fingerprint", help="index an authorised media file once")
    f.add_argument("media", type=Path)
    f.add_argument("--asset-id", required=True)
    f.add_argument("--out", type=Path, required=True)
    f.add_argument("--model", default="small")
    f.add_argument("--language", default=None)
    s = sub.add_parser("search", help="query a fingerprint without reprocessing the media")
    s.add_argument("fingerprint", type=Path)
    s.add_argument("query")
    s.add_argument("-k", type=int, default=3)
    a = p.parse_args(argv)

    if a.cmd == "fingerprint":
        from .pipeline import fingerprint  # heavy deps only when needed

        fp = fingerprint(a.media, a.asset_id, a.out.parent / f"{a.asset_id}_work", model_name=a.model, language=a.language)
        a.out.write_text(json.dumps(fp, ensure_ascii=False, indent=2))
        print(f"{len(fp['segments'])} segments → {a.out}")
        return 0
    fp = json.loads(a.fingerprint.read_text())
    json.dump(retrieve(fp["segments"], a.query, a.k), sys.stdout, ensure_ascii=False, indent=2)
    print()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
