"""Render docs/assets/diagram/scout.html and architecture.html to PNGs (the two diagrams in the README).

    python scripts/render-diagram.py

Fonts, logos and rough.js are bundled next to the sources, so this needs only Python Playwright and Chrome
(or `python -m playwright install chromium`). It makes no network requests.
"""
import pathlib
import shutil

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIAGRAM = ROOT / "docs" / "assets" / "diagram"


def chrome(p):
    for path in ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", shutil.which("google-chrome") or "", "/usr/bin/google-chrome"):
        if path and pathlib.Path(path).exists():
            return p.chromium.launch(executable_path=path)
    return p.chromium.launch()


def render():
    with sync_playwright() as p:
        b = chrome(p)
        page = b.new_page(viewport={"width": 2620, "height": 1800}, device_scale_factor=2)
        for name in ("scout", "architecture"):
            page.goto((DIAGRAM / f"{name}.html").as_uri())
            page.evaluate("document.fonts.ready")
            page.wait_for_timeout(400)
            page.locator("#diagram").screenshot(path=DIAGRAM / f"{name}.png")
            print("wrote", DIAGRAM / f"{name}.png")
        b.close()


if __name__ == "__main__":
    render()
