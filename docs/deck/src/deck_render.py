import sys
from playwright.sync_api import sync_playwright
d='/tmp/deck'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome")
    pg=b.new_page(viewport={'width':1920,'height':1080})
    pg.goto(f'file://{d}/deck.html'); pg.wait_for_timeout(1500)
    for i,el in enumerate(pg.query_selector_all('section.s'),1):
        el.screenshot(path=f'{d}/slide-{i:02d}.png')
    pg.pdf(path=f'{d}/Scout-Round2-Deck.pdf', width='1920px', height='1080px', print_background=True)
    b.close()
