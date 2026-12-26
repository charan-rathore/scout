"""The phone tab bar and account sheet, in Chromium at 390 px, against a replay server.

    python3 scripts/e2e-phone-nav.py <base-url> <screenshot-dir>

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

WORKSPACES = [{"projectId": f"phone-{uuid4().hex}", "name": name, "sourceLink": None, "language": "en-IN", "goal": "Make a reel"}
              for name in ("Masala & Co. Café", "Masala & Co. Koramangala")]
FACTS = [{"id": f"f{i}", "kind": "price", "text": text, "said": None, "source": "chat", "createdAt": "2026-12-01T00:00:00.000Z"}
         for i, text in enumerate(("Filter coffee ₹80", "Open till 10 pm"))]


def open_page(browser, path, session=None, demo=False):
    page = browser.new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    page.add_init_script(f'localStorage.setItem("scout.project", "phone-{uuid4().hex}");')
    if demo:
        # once per tab: an init script runs on every navigation, and Sign in has to be seen to leave the demo
        page.add_init_script('if (!sessionStorage.getItem("test.seeded")) { sessionStorage.setItem("test.seeded", "1"); sessionStorage.setItem("scout.demo", "on"); }')
    if session:
        page.route("**/v1/auth/session", lambda route: route.fulfill(json=session))
        page.route("**/v1/memory", lambda route: route.fulfill(json={"facts": FACTS}))
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base_url + path)
    return page, errors


def bar(page):
    return page.get_by_role("navigation", name="Workspace", exact=True)


def check_fits(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{page.url} scrolls sideways"


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))

    # One current tab per route, Reels open with no research, and Price and stock reached from Shop.
    page, errors = open_page(browser, "/app/storyboard")
    expect(page.get_by_role("heading", name="No reel yet")).to_be_visible()
    expect(page.get_by_role("link", name="Talk to Scout")).to_be_visible()
    expect(bar(page).get_by_role("link", name="Reels")).to_have_attribute("aria-current", "page")
    expect(bar(page).locator("[aria-current]")).to_have_count(1)
    check_fits(page)
    page.screenshot(path=screenshots / "phone-reels-empty.png")
    for tab, path in (("Calls", "/app/outreach"), ("Shop", "/app/profile")):
        bar(page).get_by_role("link", name=tab).click()
        page.wait_for_url(f"**{path}")
        expect(bar(page).get_by_role("link", name=tab)).to_have_attribute("aria-current", "page")
        expect(bar(page).locator("[aria-current]")).to_have_count(1)
    page.get_by_role("link", name="Price and stock offer").click()
    page.wait_for_url("**/app/offer")
    expect(bar(page).get_by_role("link", name="Shop")).to_have_attribute("aria-current", "page")
    # the last thing on the page scrolls clear of the bar and the disc above it
    page.evaluate("scrollTo(0, document.documentElement.scrollHeight)")
    last = page.locator(".offer-main button, .offer-main .btn").last.bounding_box()
    disc = page.locator(".phone-disc").bounding_box()
    assert last["y"] + last["height"] <= disc["y"], (last, disc)
    for box in (bar(page).get_by_role("link"), bar(page).get_by_role("button")):
        for i in range(box.count()):
            size = box.nth(i).bounding_box()
            assert size["width"] >= 44 and size["height"] >= 44, size

    # The keyboard takes the room, so the bar leaves; it returns when the keyboard closes.
    page.evaluate("""() => { Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => innerHeight - 320 });
        visualViewport.dispatchEvent(new Event('resize')); }""")
    expect(bar(page)).to_be_hidden()
    page.evaluate("() => { delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); }")
    expect(bar(page)).to_be_visible()
    assert not errors, errors
    page.close()

    # A demo visitor: five slots ending in Sign in, no Calls, no second Sign in, no Price and stock, no account.
    demo = {"enabled": True, "signedIn": False, "demo": WORKSPACES[0]}
    page, errors = open_page(browser, "/app", session=demo, demo=True)
    expect(bar(page).locator(".phone-tab")).to_have_text(["Findings", "Reels", re.compile("Scout"), "Shop", "Sign in"])
    expect(page.get_by_text("read-only", exact=False)).to_be_visible()
    expect(page.get_by_role("link", name="Sign in")).to_have_count(1)
    expect(page.get_by_role("button", name="Account")).to_have_count(0)
    check_fits(page)
    page.screenshot(path=screenshots / "phone-demo.png")
    bar(page).get_by_role("link", name="Sign in").click()
    page.wait_for_url("**/app/sign-in")
    assert page.evaluate("sessionStorage.getItem('scout.demo')") is None
    assert not errors, errors
    page.close()

    # The account sheet: everything the menu holds, kept inside the sheet by the keyboard, closed back to its button.
    session = {"enabled": True, "signedIn": True, "accountType": "business", "agencyName": None, "workspaces": WORKSPACES}
    page, errors = open_page(browser, "/app", session=session)
    expect(page.get_by_role("link", name="Crack a deal", exact=False)).to_have_count(0)
    button = page.get_by_role("button", name="Account", exact=True)
    size = button.bounding_box()
    assert size["width"] >= 44 and size["height"] >= 44, size
    button.focus()
    page.keyboard.press("Enter")
    sheet = page.get_by_role("dialog")
    expect(sheet.get_by_role("heading", name="Account")).to_be_focused()
    expect(sheet.get_by_role("button", name=re.compile("What Scout remembers.*2 things about this shop"))).to_be_visible()
    expect(sheet.get_by_role("link", name=re.compile("Generated reels"))).to_be_visible()
    expect(sheet.get_by_role("link", name=re.compile("Manage workspaces"))).to_be_visible()
    expect(sheet.get_by_role("button", name="Sign out")).to_be_visible()
    for key in ["Tab"] * 9 + ["Shift+Tab"] * 9:
        page.keyboard.press(key)
        assert page.evaluate("!!document.activeElement.closest('dialog')"), f"{key} left the sheet"
    page.screenshot(path=screenshots / "phone-account.png")

    sheet.get_by_role("button", name=re.compile("^Workspace")).first.click()
    expect(sheet.get_by_role("heading", name="Workspace")).to_be_focused()
    expect(sheet.get_by_role("button", name="Masala & Co. Koramangala")).to_be_visible()
    expect(sheet.get_by_label("Name")).to_have_value(WORKSPACES[0]["name"])
    expect(sheet.get_by_role("button", name="Rename")).to_be_disabled()
    sheet.get_by_role("button", name="Remove from my list").click()
    expect(sheet.get_by_role("button", name="Remove", exact=True)).to_be_visible()
    sheet.get_by_role("button", name="Keep").click()
    page.screenshot(path=screenshots / "phone-account-workspace.png")
    sheet.get_by_role("button", name="Back").click()
    sheet.get_by_role("button", name=re.compile("What Scout remembers")).click()
    expect(sheet.get_by_text("Filter coffee ₹80")).to_be_visible()
    expect(sheet.get_by_role("button", name="Forget Open till 10 pm")).to_be_visible()
    expect(sheet.get_by_role("button", name="Forget everything")).to_be_visible()
    expect(sheet.get_by_role("link", name="Open Scout's memory")).to_be_visible()
    page.screenshot(path=screenshots / "phone-account-memory.png")

    page.keyboard.press("Escape")
    expect(sheet).to_have_count(0)
    expect(button).to_be_focused()
    button.click()
    expect(page.get_by_role("dialog").get_by_role("heading", name="Account")).to_be_visible()  # reopens at the top
    page.get_by_role("dialog").get_by_role("button", name="Close").click()
    expect(button).to_be_focused()
    assert not errors, errors
    page.close()

    # A computer keeps the dropdown and the Profile, Research, Storyboard bar; Business calls stays under Tools.
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.route("**/v1/auth/session", lambda route: route.fulfill(json=session))
    page.goto(base_url + "/app")
    expect(bar(page).get_by_role("link", name="Research")).to_have_attribute("aria-current", "page")
    expect(page.locator("details.account-menu summary", has_text="Account")).to_be_visible()
    expect(page.locator(".phone-tabs")).to_have_count(0)
    bar(page).get_by_role("button", name="Tools").click()
    expect(page.get_by_role("link", name="Business calls")).to_be_visible()
    page.close()
    browser.close()

print("phone navigation checks passed")
