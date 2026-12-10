"""Render docs/assets/diagram/scout.html and architecture.html to PNGs (the two diagrams in the README).

    python scripts/render-diagram.py                          # re-render from the saved screenshots
    python scripts/render-diagram.py --shots http://localhost:5173   # first re-capture the four app screenshots

For --shots, run the app on the recorded live data first:
    SCOUT_MODE=replay SCOUT_REPLAY_FIXTURE=evals/fixtures/captured-sunscreen.json pnpm dev

Needs Python Playwright and Chrome (or `python -m playwright install chromium`).
"""
import argparse
import pathlib
import shutil

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIAGRAM = ROOT / "docs" / "assets" / "diagram"
SHOTS = DIAGRAM / "shots"
TILE = {"width": 640, "height": 360}  # every screenshot tile has the same frame


def chrome(p):
    for path in ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", shutil.which("google-chrome") or "", "/usr/bin/google-chrome"):
        if path and pathlib.Path(path).exists():
            return p.chromium.launch(executable_path=path)
    return p.chromium.launch()


def clip_from(page, selector, dx=-16, dy=-16):
    box = page.locator(selector).first.bounding_box()
    return {"x": max(0, box["x"] + dx), "y": max(0, box["y"] + dy), **TILE}


def capture(base: str):
    SHOTS.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        b = chrome(p)
        page = b.new_page(viewport={"width": 1280, "height": 900}, device_scale_factor=2, reduced_motion="reduce")
        # A: the business profile, so the storyboard has someone to write for
        page.goto(f"{base}/app/profile")
        page.get_by_role("button", name="Use sample business").click()
        page.wait_for_selector(".creative-fields, dl", timeout=20000)
        page.wait_for_timeout(600)
        page.screenshot(path=SHOTS / "profile.png", clip=clip_from(page, ".creative-fields, dl"))
        confirm = page.get_by_role("button", name="Confirm profile")
        if confirm.count():
            confirm.first.click()
            page.wait_for_timeout(1200)
        # 1: notice and say
        page.goto(f"{base}/app")
        page.get_by_role("button", name="The sample sunscreen ad").click()
        page.wait_for_timeout(500)
        page.screenshot(path=SHOTS / "say.png", clip=clip_from(page, ".context"))
        # 5: every card has a source
        page.get_by_role("button", name="Investigate").click()
        page.wait_for_selector(".insight", timeout=30000)
        page.wait_for_timeout(1200)
        page.screenshot(path=SHOTS / "evidence.png", clip=clip_from(page, ".insights"))
        # 6: the storyboard behind the reel
        page.get_by_role("link", name="Open storyboard").first.click()
        page.wait_for_load_state("networkidle")
        if not page.locator(".creative-shot").count():
            page.locator(".creative-form .btn-primary").first.click()
        page.wait_for_selector(".creative-shot", timeout=30000)
        page.wait_for_timeout(800)
        page.screenshot(path=SHOTS / "storyboard.png", clip=clip_from(page, ".creative-shot"))
        b.close()


def render():
    with sync_playwright() as p:
        b = chrome(p)
        page = b.new_page(viewport={"width": 2620, "height": 1460}, device_scale_factor=2)
        for name in ("scout", "architecture"):
            page.goto((DIAGRAM / f"{name}.html").as_uri())
            page.evaluate("document.fonts.ready")
            page.wait_for_timeout(400)
            page.locator("#diagram").screenshot(path=DIAGRAM / f"{name}.png")
            print("wrote", DIAGRAM / f"{name}.png")
        b.close()


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--shots", metavar="BASE_URL", help="re-capture the app screenshots from a running Scout")
    args = ap.parse_args()
    if args.shots:
        capture(args.shots.rstrip("/"))
    render()
