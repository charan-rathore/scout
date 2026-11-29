"""Smoke test Scout's deployed build output with Chromium."""
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

base_url, screenshot_dir = sys.argv[1:]
screenshots = Path(screenshot_dir)
screenshots.mkdir(parents=True, exist_ok=True)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch()
    for width, height in [(1440, 900), (390, 844)]:
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        response = page.goto(base_url)
        assert response and response.ok
        expect(page.get_by_role("heading", level=1)).to_contain_text("Say what you saw.")
        page.screenshot(path=screenshots / f"landing-{width}.png")

        response = page.goto(f"{base_url}/app")
        assert response and response.ok
        expect(page.get_by_role("heading", name="New investigation")).to_be_visible()
        page.get_by_role("button", name="Use the sample sunscreen ad").click()
        page.get_by_label("What caught your attention?").fill(
            "Find similar Indian sunscreen ads and see if customers complain about white cast."
        )
        page.get_by_role("button", name="Investigate").click()
        expect(page.get_by_text("Replay mode: these findings", exact=False)).to_be_visible(timeout=20_000)
        expect(page.get_by_role("button", name="Update", exact=True)).to_be_enabled(timeout=20_000)
        expect(page.locator(".card").first).to_be_visible()
        assert not errors, errors
        page.screenshot(path=screenshots / f"workspace-{width}.png")
        page.close()
    browser.close()
