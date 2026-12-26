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


def check_reels_empty(page):
    """With no research picked, Reels cannot know there are none, so it must not say so."""
    expect(page.get_by_role("heading", name="Pick up a reel or start one")).to_be_visible()
    expect(page.get_by_text(re.compile("no reel", re.I))).to_have_count(0)
    expect(page.get_by_role("link", name="Talk to Scout")).to_be_visible()


def check_fits(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{page.url} scrolls sideways"


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))

    # One current tab per route, Reels open with no research, and Price and stock reached from Shop.
    page, errors = open_page(browser, "/app/storyboard")
    check_reels_empty(page)
    expect(page.get_by_role("link", name="Saved reels")).to_have_count(0)  # no account, nothing to list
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
    # the demo has research, which Research opens on its own
    page.route("**/v1/investigations", lambda route: route.fulfill(json={"investigations": [{"id": "inv_demo", "title": "Demo research", "activeRevision": 1}]}))
    page.route("**/v1/investigations/inv_demo*", lambda route: route.fulfill(status=404, json={"error": {"code": "not_found", "message": "Not found"}}))
    page.reload()
    expect(page).to_have_url(re.compile("investigation=inv_demo"))

    # asking for Scout from another tab reaches the talk screen instead, without starting a call
    for path, name in (("/app/profile", "Scout"), ("/app/storyboard", "Talk to Scout")):
        page.goto(base_url + path)
        if path == "/app/storyboard":
            check_reels_empty(page)
            page.wait_for_load_state("networkidle")
            for quiet in ("Saved reels", "Latest research"):
                expect(page.get_by_role("link", name=quiet)).to_have_count(0)
        page.get_by_role("link", name=name, exact=True).click()
        expect(page.get_by_role("button", name="Start voice research")).to_be_visible()
        page.wait_for_load_state("networkidle")
        assert "investigation=" not in page.url, page.url
        expect(page.locator(".ws.is-voice-session")).to_have_count(0)

    # the logo and the header stay put from tab to tab, with the sidebar button on Research
    heads = {}
    for path in ("/app?talk=1", "/app/storyboard", "/app/profile", "/app/offer"):
        page.goto(base_url + path)
        page.wait_for_load_state("networkidle")
        heads[path] = (page.get_by_role("link", name="Scout home").locator("svg").bounding_box(), round(page.locator("header.workspace-header").bounding_box()["height"]))
    expect(page.get_by_role("link", name="Scout home")).to_be_visible()
    assert len({(round(box["x"]), round(box["y"]), height) for box, height in heads.values()}) == 1, heads
    page.goto(base_url + "/app?talk=1")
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

    # text buttons start on the same left edge as the rows above them
    def left(locator):
        return locator.evaluate("e => { const r = document.createRange(); r.selectNodeContents(e.querySelector('small') || e); return Math.round(r.getBoundingClientRect().left); }")
    assert left(sheet.get_by_role("button", name="Sign out")) == left(sheet.locator(".account-row").first)

    sheet.get_by_role("button", name=re.compile("^Workspace")).first.click()
    expect(sheet.get_by_role("heading", name="Workspace")).to_be_focused()
    expect(sheet.get_by_role("button", name="Masala & Co. Koramangala")).to_be_visible()
    expect(sheet.get_by_label("Name")).to_have_value(WORKSPACES[0]["name"])
    expect(sheet.get_by_role("button", name="Rename")).to_be_disabled()
    sheet.get_by_role("button", name="Remove from my list").click()
    expect(sheet.get_by_role("button", name="Remove", exact=True)).to_be_visible()
    sheet.get_by_role("button", name="Keep").click()
    edge = left(sheet.get_by_text("Name", exact=True))
    for name in ("Back", "Remove from my list"):
        assert left(sheet.get_by_role("button", name=name)) == edge, name
    page.screenshot(path=screenshots / "phone-account-workspace.png")
    sheet.get_by_role("button", name="Back").click()
    sheet.get_by_role("button", name=re.compile("What Scout remembers")).click()
    expect(sheet.get_by_text("Filter coffee ₹80")).to_be_visible()
    expect(sheet.get_by_role("button", name="Forget Open till 10 pm")).to_be_visible()
    expect(sheet.get_by_role("button", name="Forget everything")).to_be_visible()
    expect(sheet.get_by_role("link", name="Open Scout's memory")).to_be_visible()
    assert left(sheet.get_by_role("button", name="Forget everything")) == left(sheet.get_by_text("Only you see this", exact=True))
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

    # A new tab has no research picked: an owner with saved reels is not told there are none, and can reach them.
    reel = {"id": "render_" + "a" * 20, "projectId": WORKSPACES[0]["projectId"], "workspace": WORKSPACES[0]["name"],
            "title": "Filter coffee at 6 am", "completedAt": "2026-12-01T00:00:00.000Z", "durationSeconds": 12,
            "hasPoster": False, "replay": True}
    research = {"id": "inv_saved", "title": "Saved research", "activeRevision": 1, "updatedAt": "2026-12-01T00:00:00.000Z"}
    for saved in ([research], []):
        page, errors = open_page(browser, "/app/account", session=session)
        page.add_init_script(f'sessionStorage.setItem("scout.confirmed", "{WORKSPACES[0]["projectId"]}");')
        page.route("**/v1/account/reels", lambda route: route.fulfill(json={"reels": [reel]}))
        page.route("**/v1/investigations", lambda route: route.fulfill(json={"investigations": saved}))
        page.goto(base_url + "/app/storyboard")
        check_reels_empty(page)
        link = page.get_by_role("link", name="Saved reels")
        expect(link).to_be_visible()
        past = page.get_by_role("link", name="Latest research")
        if saved:
            expect(past).to_have_attribute("href", "/app?investigation=inv_saved")
            assert past.bounding_box()["height"] >= 44 and link.bounding_box()["height"] >= 44
            page.screenshot(path=screenshots / "phone-reels-signed-in.png")
            page.set_viewport_size({"width": 1440, "height": 900})
            check_fits(page)
            page.screenshot(path=screenshots / "desktop-reels-signed-in.png")
            page.set_viewport_size({"width": 390, "height": 844})
        else:
            page.wait_for_load_state("networkidle")
            expect(past).to_have_count(0)
        check_fits(page)
        link.click()
        page.wait_for_url("**/app/profile#generated-reels")
        expect(page.get_by_role("list", name="Finished reels").get_by_role("heading", name=reel["title"])).to_be_visible()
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
