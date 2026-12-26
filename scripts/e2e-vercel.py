"""Smoke test Scout's deployed build output with Chromium."""
import os
import re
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
        # Copy changes often; the page is up when it has one headline and the shop box.
        expect(page.get_by_role("heading", level=1)).to_have_count(1)
        expect(page.get_by_label("Your shop's name and area, or its Google Maps link")).to_be_visible()
        expect(page.locator(".move-primary .move-input")).to_be_visible()
        # This build has no Maps key, so "Try" must offer the recorded sample shop (it is the only one the server can answer).
        page.get_by_role("button", name="Try Masala & Co. Café, Indiranagar", exact=True).click()
        expect(page.get_by_text("Replay: invented shop", exact=True)).to_be_visible(timeout=20_000)
        expect(page.locator(".move-answer")).to_be_visible()
        page.screenshot(path=screenshots / f"landing-{width}.png")
        page.locator(".hd-steps").get_by_role("button", name="Get the reel").click()
        page.get_by_label("The reel Scout made, three shots").scroll_into_view_if_needed()
        caption = page.get_by_text("Thap. The block hits the cloth.")
        expect(caption).to_be_in_viewport(ratio=0.99)
        expect(caption).to_have_css("color", "rgb(255, 246, 234)")
        page.screenshot(path=screenshots / f"reel-{width}.png")

        footer = page.get_by_role("contentinfo")
        footer_menu = footer.locator("details > summary")
        # The disclosure is a phone thing: on a desktop the columns are already open and the summary is hidden.
        if footer_menu.count() and footer_menu.first.is_visible():
            footer_menu.first.click()
        # The footer's Resources column links to the how page as "Inside Scout"; the
        # "Under the hood" entry that used to sit in the collapsed menu is gone.
        footer.get_by_role("link", name="Inside Scout", exact=True).click()
        expect(page).to_have_url(f"{base_url.rstrip('/')}/how")
        expect(page.get_by_role("heading", level=1)).to_have_text("How a sentence becomes a weekly move.")
        expect(page.get_by_role("navigation", name="Chapters")).to_be_visible()
        expect(page.locator("#under-the-hood")).to_be_visible()
        page.screenshot(path=screenshots / f"how-{width}.png")

        response = page.goto(f"{base_url}/app")
        assert response and response.ok
        workspace_nav = page.get_by_role("navigation", name="Workspace", exact=True)
        phone = width < 640
        if phone:
            expect(workspace_nav.get_by_role("button", name="Tap Scout")).to_have_attribute("aria-current", "page")
            expect(workspace_nav.get_by_role("link")).to_have_text(["Findings", "Reels", "Calls", "Shop"])
            expect(workspace_nav.get_by_role("link", name="Reels")).to_have_attribute("href", "/app/storyboard")
        else:
            expect(workspace_nav.get_by_role("button", name="Talk", exact=True)).to_have_attribute("aria-current", "page")
            expect(workspace_nav.get_by_role("link")).to_have_text(["Findings", "Reels", "Business calls", "Price and stock", "Your shop"])
            expect(workspace_nav.get_by_role("link", name="Reels")).to_have_attribute("href", "/app/storyboard")
        expect(page.get_by_role("button", name="Start voice research")).to_be_visible()
        expect(page.get_by_label("What caught your attention?")).to_be_hidden()
        page.get_by_role("button", name="Type instead").click()
        page.get_by_role("button", name="The sample sunscreen ad").click()
        page.get_by_label("What caught your attention?").fill(
            "Find similar Indian sunscreen ads and see if customers complain about white cast."
        )
        page.get_by_role("button", name="Investigate").click()
        expect(page.get_by_text("Replay mode: these findings", exact=False)).to_be_visible(timeout=20_000)
        page.get_by_text("What Scout searched", exact=True).click()
        expect(page.get_by_label("Run receipt").get_by_text("Done", exact=True)).to_be_visible(timeout=20_000)
        expect(workspace_nav.get_by_role("link", name="Reels")).to_have_attribute("href", re.compile(r"investigation="))
        expect(workspace_nav.get_by_role("link", name="Findings")).to_have_attribute("aria-current", "page")
        expect(page.get_by_role("link", name="Create storyboard")).to_be_visible()
        expect(page.locator(".card, .find").first).to_be_visible()
        assert not errors, errors
        page.screenshot(path=screenshots / f"workspace-{width}.png")
        page.close()
    for width, height in [(1440, 900), (390, 844)]:
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
        page.route("**/v1/auth/session", lambda route: route.fulfill(json={"enabled": True, "signedIn": False}))
        page.goto(f"{base_url}/#access_token=synthetic&refresh_token=synthetic&type=signup")
        expect(page).to_have_url(f"{base_url}/app/sign-in?signin=email-confirmation")
        expect(page.get_by_role("heading", name="Sign in to Scout")).to_be_visible()
        expect(page.get_by_text("If you confirmed your email, sign in with your password.", exact=False)).to_be_visible()
        page.screenshot(path=screenshots / f"email-confirmation-{width}.png")
        page.goto(f"{base_url}/app/sign-in")
        expect(page.get_by_role("heading", name="Sign in to Scout")).to_be_visible()
        page.get_by_role("button", name="Use email and password").click()
        expect(page.get_by_role("button", name="Sign in", exact=True)).to_be_visible()
        login_password = page.get_by_label("Password", exact=True)
        expect(login_password).to_have_attribute("autocomplete", "current-password")
        page.screenshot(path=screenshots / f"email-sign-in-{width}.png")
        page.get_by_label("Email", exact=True).fill("owner@example.test")
        login_password.fill("synthetic-password")
        page.get_by_role("button", name="New to Scout? Create an account").click()
        expect(page.get_by_role("heading", name="Create your Scout account")).to_be_visible()
        expect(page.get_by_role("button", name="Create account", exact=True)).to_be_visible()
        signup_password = page.get_by_label("Choose a password")
        expect(signup_password).to_have_attribute("autocomplete", "new-password")
        expect(signup_password).to_have_value("")
        expect(page.get_by_label("Email", exact=True)).to_have_value("owner@example.test")
        page.get_by_label("Email", exact=True).clear()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.screenshot(path=screenshots / f"email-sign-up-{width}.png")
        page.get_by_role("button", name="Already have an account? Sign in").click()
        expect(page.get_by_role("heading", name="Sign in to Scout")).to_be_visible()
        page.close()
    # Signed-in first-time account that has not said how it will use Scout: the role question comes first, and
    # "My own business" opens the setup for its own shop.
    for width, height in [(1440, 900), (390, 844)]:
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
        page.route("**/v1/auth/session", lambda route: route.fulfill(json={
            "enabled": True, "signedIn": True, "accountType": None, "agencyName": None, "workspaces": []
        }))
        page.goto(f"{base_url}/app")
        expect(page.get_by_role("heading", level=1)).to_contain_text("How will you use Scout?")
        page.screenshot(path=screenshots / f"role-choice-{width}.png")
        page.get_by_role("listitem").filter(has_text="My own business").click()
        expect(page.get_by_role("heading", level=1)).to_contain_text("Which shop is yours?")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.close()
    # Typed onboarding with guide voice disabled, using a synthetic workspace and no real microphone.
    page = browser.new_page()
    page.add_init_script("""
        navigator.permissions.query = async () => ({state: "prompt"});
        navigator.mediaDevices.getUserMedia = async () => {
            sessionStorage.setItem("test.micRequested", "yes");
            throw new DOMException("Synthetic microphone", "NotAllowedError");
        };
    """)
    workspace = {"projectId": "test-typed-setup", "name": "Test Kirana", "sourceLink": "https://kirana.example/",
                 "language": "hi-IN", "goal": "Make a reel"}
    workspaces = []
    page.route("**/v1/auth/session", lambda route: route.fulfill(json={
        "enabled": True, "signedIn": True, "accountType": "business" if workspaces else None,
        "agencyName": None, "workspaces": workspaces,
    }))

    def create_workspace(route):
        workspaces.append(workspace)
        route.fulfill(json={"projectId": workspace["projectId"]})

    page.route("**/v1/auth/workspaces", create_workspace)
    page.route("**/v1/account/guide", lambda route: route.fulfill(json={"realtime": "off"}))
    page.route(re.compile(r"/v1/business/profile(?:\?.*)?$"), lambda route: route.fulfill(json={
        "id": "test-profile", "projectId": workspace["projectId"], "name": workspace["name"],
        "confirmed": False, "sources": [], "fieldSources": {}, "offerings": [], "languages": [],
        "competitors": [], "customerVoice": [],
    }))
    page.route("**/v1/business/photos", lambda route: route.fulfill(json={"photos": [], "canImport": False}))
    page.goto(f"{base_url}/app")
    page.get_by_role("listitem").filter(has_text="My own business").click()
    expect(page.get_by_role("heading", level=1)).to_contain_text("Which shop is yours?")
    expect(page.locator(".onb-say-form")).to_have_count(0)
    page.get_by_label("Your website").fill(workspace["sourceLink"])
    page.get_by_role("button", name="Let Scout read it").click()
    expect(page.get_by_role("heading", name="Show me your shop")).to_be_visible()
    assert page.evaluate('sessionStorage.getItem("test.micRequested")') is None
    page.get_by_role("button", name=re.compile(r"^Next")).click()
    expect(page.get_by_role("button", name="Quick call")).to_have_attribute("aria-current", "step")
    assert page.evaluate('sessionStorage.getItem("test.micRequested")') is None
    page.close()
    # Signed-in owner who chose "business" and has no workspace yet, synthetic live lookup: no real account or provider.
    for width, height in [(1440, 900), (390, 844)]:
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
        calls = []
        page.route("**/v1/auth/session", lambda route: route.fulfill(json={
            "enabled": True, "signedIn": True, "accountType": "business", "agencyName": None, "workspaces": []
        }))
        def lookup(route):
            calls.append(route.request.post_data_json["query"])
            route.fulfill(json={"mode": "live", "shop": {"title": "Test Kirana", "address": "Test Area, Bengaluru",
                "mapsUrl": "https://www.google.com/maps/search/?api=1&query=Test&query_place_id=test"}})
        page.route("**/v1/shop-lookup", lookup)
        page.route("**/v1/weekly-move", lambda route: route.abort())
        page.goto(f"{base_url}/app")
        page.get_by_role("button", name="English").click()
        expect(page.get_by_role("heading", level=1)).to_contain_text("Which shop is yours?")
        page.get_by_label("Shop name and area").fill("Test Kirana, Test Area")
        page.get_by_role("button", name="Let Scout read it").click()
        expect(page.get_by_role("paragraph").filter(has_text="Test Area, Bengaluru")).to_be_visible()
        assert calls == ["Test Kirana, Test Area"], calls
        expect(page.get_by_role("button", name="Yes, this is my shop")).to_be_visible()
        page.screenshot(path=screenshots / f"owner-match-{width}.png")
        page.get_by_role("button", name="Not my shop").click()
        expect(page.get_by_label("Shop name and area")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.close()
    # Owner-controlled measurement, keyless synthetic browser scenario. No messages sent.
    for width, height in [(1440, 900), (390, 844)]:
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
        page.route("**/v1/auth/session", lambda route: route.fulfill(json={"enabled": False}))
        page.goto(f"{base_url}/app/offer")
        page.get_by_label("Product, brand and pack size").fill("Test paneer 500 g")
        page.get_by_label("Selling price (₹)").fill("190")
        page.get_by_label("Your total variable cost per unit (₹)").fill("175")
        page.get_by_label("Available units").fill("10")
        future = page.evaluate("new Date(Date.now()+3600000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16)")
        page.get_by_label("Offer ends (your device time)").fill(future)
        page.get_by_role("group", name="Language").get_by_role("button", name="English").click()
        page.get_by_label("I confirm the stock, price and terms", exact=False).check()
        page.get_by_role("button", name="Start measurable campaign").click()
        scope = page.get_by_role("region", name="Campaign measurement")
        code = scope.locator(".offer-codes code").first.inner_text()
        expect(scope.get_by_role("link", name="Open tagged WhatsApp")).to_have_attribute("href", re.compile(code))
        scope.get_by_label("Anonymous reference").fill("TEST-R1")
        scope.get_by_label("Code from customer (optional)").fill(code)
        scope.get_by_label("Earlier source (customer-reported)").select_option("reel")
        scope.get_by_role("button", name="Record inquiry").click()
        expect(scope.locator(".offer-outcomes > div").nth(1)).to_contain_text("0")
        scope.get_by_role("button", name="Confirm fulfilled order").click()
        expect(scope.locator(".offer-outcomes > div").nth(1)).to_contain_text("1")
        expect(scope.locator(".offer-outcomes > div").nth(2)).to_contain_text("190.00")
        scope.get_by_label("Revenue credit model").select_option("linear")
        expect(scope.locator(".offer-credit").get_by_text("₹95.00", exact=True)).to_have_count(2)
        page.get_by_label("Selling price (₹)").fill("200")
        expect(scope.get_by_text("Sharing paused:", exact=False)).to_be_visible()
        expect(scope.get_by_role("link", name="Open tagged WhatsApp")).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.screenshot(path=screenshots / f"campaign-outcomes-{width}.png")
        page.close()
    browser.close()
