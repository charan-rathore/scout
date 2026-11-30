"""Render deck.html (built by deck_ribbon.py from deck.base.html) to ../Scout-Round2-Deck.pdf and slide PNGs in /tmp/scout-deck/r2-slides."""
import os, shutil, pathlib
from playwright.sync_api import sync_playwright
d = os.path.dirname(os.path.abspath(__file__))
out = pathlib.Path('/tmp/scout-deck/r2-slides'); out.mkdir(parents=True, exist_ok=True)
def chrome(p):
    for path in ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", shutil.which("google-chrome") or "", "/usr/bin/google-chrome"):
        if path and os.path.exists(path):
            return p.chromium.launch(executable_path=path)
    return p.chromium.launch()
with sync_playwright() as p:
    b = chrome(p)
    pg = b.new_page(viewport={'width': 1920, 'height': 1080})
    pg.goto(f'file://{d}/deck.html'); pg.evaluate('document.fonts.ready'); pg.wait_for_timeout(1500)
    for i, el in enumerate(pg.query_selector_all('section.s'), 1):
        el.screenshot(path=str(out / f'slide-{i:02d}.png'))
    pg.pdf(path=os.path.join(d, '..', 'Scout-Round2-Deck.pdf'), width='1920px', height='1080px', print_background=True)
    b.close()
print('rendered')
