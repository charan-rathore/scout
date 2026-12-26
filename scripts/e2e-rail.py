"""The computer rail and account panel, in Chromium, against a replay server.

    python3 scripts/e2e-rail.py <base-url> <screenshot-dir>

Accounts, the demo and the shop memory are stood in by routed responses: no real account, provider or write.
"""
import os
import re
import sys
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

base_url, screenshot_dir = sys.argv[1].rstrip("/"), sys.argv[2]
screenshots = Path(screenshot_dir)
screenshots.mkdir(parents=True, exist_ok=True)

WORKSPACES = [{"projectId": f"rail-{uuid4().hex}", "name": name, "sourceLink": None, "language": "en-IN", "goal": "Make a reel"}
              for name in ("Masala & Co. Café", "Masala & Co. Koramangala")]
FACTS = [{"id": f"f{i}", "kind": "price", "text": text, "said": None, "source": "chat", "createdAt": "2026-12-01T00:00:00.000Z"}
         for i, text in enumerate(("Filter coffee ₹80", "Open till 10 pm"))]
OWNER = {"enabled": True, "signedIn": True, "accountType": "business", "agencyName": None, "workspaces": WORKSPACES}
PLACES = ["Findings", "Reels", "Business calls", "Price and stock", "Your shop"]
ROUTES = {"Reels": "/app/storyboard", "Business calls": "/app/outreach", "Price and stock": "/app/offer", "Your shop": "/app/profile"}


def open_page(browser, path, width=1440, session=None, demo=False):
    page = browser.new_page(viewport={"width": width, "height": 900}, reduced_motion="reduce")
    page.add_init_script(f'localStorage.setItem("scout.project", "rail-{uuid4().hex}");')
    if demo:
        page.add_init_script('if (!sessionStorage.getItem("test.seeded")) { sessionStorage.setItem("test.seeded", "1"); sessionStorage.setItem("scout.demo", "on"); }')
    if session:
        page.route("**/v1/auth/session", lambda route: route.fulfill(json=session))
        page.route("**/v1/memory", lambda route: route.fulfill(json={"facts": FACTS}))
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base_url + path)
    return page, errors


def nav(page):
    return page.get_by_role("navigation", name="Workspace", exact=True)


def check_fits(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{page.url} scrolls sideways"


def check_clear_of_rail(page):
    """Nothing on the page starts under the rail."""
    left = page.locator("main").first.bounding_box()["x"]
    assert left >= 248, (page.url, left)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))

    for width in (1440, 1280, 1024):
        page, errors = open_page(browser, "/app", width=width)
        expect(nav(page).get_by_role("link")).to_have_text(PLACES)
        expect(nav(page).get_by_role("button", name="Talk", exact=True)).to_have_attribute("aria-current", "page")
        expect(nav(page).locator("[aria-current]")).to_have_count(1)
        expect(page.locator(".phone-tabs")).to_have_count(0)
        expect(page.locator(".side-mode")).to_contain_text("Replay")
        expect(page.locator(".desk.is-fresh .mode")).to_be_hidden()  # said once, by the rail
        check_fits(page)
        page.screenshot(path=screenshots / f"talk-{width}.png")
        for name, path in ROUTES.items():
            nav(page).get_by_role("link", name=name).click()
            page.wait_for_url(f"**{path}")
            expect(nav(page).get_by_role("link", name=name)).to_have_attribute("aria-current", "page")
            expect(nav(page).locator("[aria-current]")).to_have_count(1)
            expect(nav(page).get_by_role("link", name=re.compile("Talk to Scout"))).to_be_visible()
            page.wait_for_load_state("networkidle")
            check_fits(page)
            check_clear_of_rail(page)
            if name == "Your shop":
                expect(page.get_by_role("link", name="Price and stock offer")).to_have_count(0)  # the rail has it
            page.screenshot(path=screenshots / f"{path.rsplit('/', 1)[1]}-{width}.png")
        # the old address of the dock's first step still lands on the shop, and Talk to Scout reaches the talk screen
        nav(page).get_by_role("link", name=re.compile("Talk to Scout")).click()
        page.wait_for_url("**/app?talk=1")
        expect(nav(page).get_by_role("button", name="Talk", exact=True)).to_have_attribute("aria-current", "page")
        expect(page.locator(".desk.is-fresh")).to_be_visible()
        assert not errors, errors
        page.close()

    # Below the rail's width the tab bar carries the same places, and Price and stock is reached from Shop.
    for width in (1023, 700):
        page, errors = open_page(browser, "/app/profile", width=width)
        expect(nav(page).get_by_role("link")).to_have_text(["Findings", "Reels", "Scout", "Calls", "Shop"])
        expect(page.locator(".side-rail")).to_have_count(0)
        expect(page.get_by_role("link", name="Price and stock offer")).to_be_visible()
        check_fits(page)
        assert not errors, errors
        page.close()

    # A research: Findings is current, and Scout is a card that starts the call here.
    page, errors = open_page(browser, "/app")
    page.get_by_role("button", name="Type instead").click()
    page.locator("#ask").fill("Find similar Indian sunscreen ads and check complaints about white cast.")
    page.get_by_role("button", name="Investigate").click()
    expect(page.locator(".card, .find").first).to_be_visible(timeout=20_000)
    expect(nav(page).get_by_role("link", name="Findings")).to_have_attribute("aria-current", "page")
    expect(nav(page).get_by_role("button", name=re.compile("Talk to Scout"))).to_be_visible()
    expect(nav(page).get_by_role("link", name="Reels")).to_have_attribute("href", re.compile("investigation="))
    check_fits(page)
    check_clear_of_rail(page)
    page.screenshot(path=screenshots / "findings-1440.png")
    assert not errors, errors
    page.close()

    # A demo visitor: no calls, no price and stock, no account, one Sign in that leaves the demo.
    demo = {"enabled": True, "signedIn": False, "demo": WORKSPACES[0]}
    page, errors = open_page(browser, "/app/storyboard", session=demo, demo=True)
    expect(nav(page).get_by_role("link")).to_have_text([re.compile("Talk to Scout"), "Findings", "Reels", "Your shop"])
    rail = page.locator(".side-rail")
    expect(rail.get_by_text("read-only", exact=False)).to_be_visible()
    expect(page.get_by_role("button", name="Account")).to_have_count(0)
    expect(page.get_by_role("link", name="Sign in")).to_have_count(1)
    page.screenshot(path=screenshots / "demo-1440.png")
    rail.get_by_role("link", name="Sign in").click()
    page.wait_for_url("**/app/sign-in")
    assert page.evaluate("sessionStorage.getItem('scout.demo')") is None
    expect(page.locator(".side-rail")).to_have_count(0)
    assert not errors, errors
    page.close()

    # The account panel: a card beside the rail, everything in it, kept by the keyboard, Escape back to its row.
    for width in (1440, 1024):
        page, errors = open_page(browser, "/app", width=width, session=OWNER)
        button = page.get_by_role("button", name="Account", exact=True)
        expect(button).to_contain_text(WORKSPACES[0]["name"])
        box = button.bounding_box()
        assert box["x"] + box["width"] <= 248 and box["height"] >= 48, box
        button.focus()
        page.keyboard.press("Enter")
        panel = page.get_by_role("dialog")
        expect(panel.get_by_role("heading", name="Account")).to_be_focused()
        card = panel.bounding_box()
        assert card["x"] >= 248 and card["width"] <= 360, card
        expect(panel.get_by_role("button", name=re.compile("What Scout remembers.*2 things about this shop"))).to_be_visible()
        expect(panel.get_by_role("link", name=re.compile("Generated reels"))).to_be_visible()
        expect(panel.get_by_role("link", name=re.compile("Manage workspaces"))).to_be_visible()
        expect(panel.get_by_role("button", name="Sign out")).to_be_visible()
        for key in ["Tab"] * 9 + ["Shift+Tab"] * 9:
            page.keyboard.press(key)
            assert page.evaluate("!!document.activeElement.closest('dialog')"), f"{key} left the panel"
        page.screenshot(path=screenshots / f"account-{width}.png")
        panel.get_by_role("button", name=re.compile("^Workspace")).first.click()
        expect(panel.get_by_role("button", name="Masala & Co. Koramangala")).to_be_visible()
        expect(panel.get_by_label("Name")).to_have_value(WORKSPACES[0]["name"])
        panel.get_by_role("button", name="Remove from my list").click()
        expect(panel.get_by_role("button", name="Remove", exact=True)).to_be_visible()
        page.screenshot(path=screenshots / f"account-remove-{width}.png")
        panel.get_by_role("button", name="Keep").click()
        panel.get_by_role("button", name="Back").click()
        panel.get_by_role("button", name=re.compile("What Scout remembers")).click()
        expect(panel.get_by_role("button", name="Forget Filter coffee ₹80")).to_be_visible()
        expect(panel.get_by_role("button", name="Forget everything")).to_be_visible()
        page.screenshot(path=screenshots / f"account-memory-{width}.png")
        page.keyboard.press("Escape")
        expect(panel).to_have_count(0)
        expect(button).to_be_focused()
        assert not errors, errors
        page.close()

    # On /app/account (no rail), the same account panel opens under the top-right header.
    page, errors = open_page(browser, "/app/account", width=1440, session=OWNER)
    expect(page.locator(".side-rail")).to_have_count(0)
    page.get_by_role("button", name="Account", exact=True).click()
    panel = page.get_by_role("dialog")
    card = panel.bounding_box()
    assert card["x"] > 900 and card["y"] < 120, card
    expect(panel.get_by_role("link", name=re.compile("Back to research"))).to_be_visible()
    page.keyboard.press("Escape")
    assert not errors, errors
    page.close()

    browser.close()
print("rail ok")
