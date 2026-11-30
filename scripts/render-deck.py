"""Render docs/deck/src/pitch.html to the submission PDF and slide images.

    python scripts/render-deck.py [OUT_DIR]

Writes docs/deck/Scout-Technical-Deck.pdf (selectable text) and one 1920x1080 PNG per slide in OUT_DIR
(default /tmp/scout-deck/slides), which the PowerPoint build uses. Needs Python Playwright and Chrome.
"""
import json
import pathlib
import shutil
import sys

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "docs" / "deck" / "src" / "pitch.html"
PDF = ROOT / "docs" / "deck" / "Scout-Technical-Deck.pdf"
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/scout-deck/slides")


def chrome(p):
    for path in ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", shutil.which("google-chrome") or "", "/usr/bin/google-chrome"):
        if path and pathlib.Path(path).exists():
            return p.chromium.launch(executable_path=path)
    return p.chromium.launch()


with sync_playwright() as p:
    b = chrome(p)
    page = b.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page.goto(SRC.as_uri())
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(600)
    page.pdf(path=str(PDF), width="1920px", height="1080px", print_background=True)
    OUT.mkdir(parents=True, exist_ok=True)
    slides = page.locator("section.s")
    notes = []
    for i in range(slides.count()):
        s = slides.nth(i)
        s.screenshot(path=str(OUT / f"slide-{i + 1:02d}.png"))
        notes.append(s.inner_text())
    (OUT / "notes.json").write_text(json.dumps(notes, ensure_ascii=False, indent=1))
    b.close()
print("wrote", PDF, "and", slides.count() if False else "", OUT)
