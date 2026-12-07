"""Smoke test Scout's deployed build output with Chromium."""
import os
import sys
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

base_url, screenshot_dir = sys.argv[1:]
screenshots = Path(screenshot_dir)
screenshots.mkdir(parents=True, exist_ok=True)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))
    for width, height in [(1440, 900), (390, 844)]:
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
        page.add_init_script(f'localStorage.setItem("scout.project", "smoke-{uuid4().hex}");')
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        response = page.goto(base_url)
        assert response and response.ok
        expect(page.get_by_role("heading", level=1)).to_contain_text("Iss hafte kya promote karein?")
        expect(page.get_by_placeholder("Google Maps link, or shop name and area")).to_be_visible()
        page.get_by_role("button", name="Masala & Co. Café, Indiranagar").click()
        expect(page.get_by_text("Replay: invented shop", exact=True)).to_be_visible(timeout=20_000)
        expect(page.locator(".move-answer")).to_be_visible()
        page.screenshot(path=screenshots / f"landing-{width}.png")
        page.locator(".hd-steps").get_by_role("button", name="Get the reel").click()
        page.get_by_label("The reel Scout made, three shots").scroll_into_view_if_needed()
        caption = page.get_by_text("Thap. The block hits the cloth.")
        expect(caption).to_be_in_viewport(ratio=1)
        expect(caption).to_have_css("color", "rgb(255, 246, 234)")
        page.screenshot(path=screenshots / f"reel-{width}.png")

        page.get_by_role("contentinfo").get_by_role("link", name="Under the hood").click()
        expect(page.locator("#under-the-hood")).to_be_visible()
        assert page.url.split("#")[0].rstrip("/") == base_url.rstrip("/")
        page.screenshot(path=screenshots / f"how-{width}.png")

        response = page.goto(f"{base_url}/app")
        assert response and response.ok
        expect(page.get_by_label("What caught your attention?")).to_be_visible()
        page.get_by_role("button", name="The sample sunscreen ad").click()
        page.get_by_label("What caught your attention?").fill(
            "Find similar Indian sunscreen ads and see if customers complain about white cast."
        )
        page.get_by_role("button", name="Investigate").click()
        expect(page.get_by_text("Replay mode: these findings", exact=False)).to_be_visible(timeout=20_000)
        expect(page.get_by_label("Run receipt").get_by_text("Done", exact=True)).to_be_visible(timeout=20_000)
        expect(page.locator(".card").first).to_be_visible()
        assert not errors, errors
        page.screenshot(path=screenshots / f"workspace-{width}.png")
        page.close()
    browser.close()
