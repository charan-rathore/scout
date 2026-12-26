"""Shop setup, end to end, on a phone and on a desktop.

    python3 scripts/e2e-setup.py <base-url> <screenshot-dir>

The signed-in journey runs on synthetic answers (no account, provider or phone call); the last pass runs the real keyless
replay server with its sample shop.
"""
import base64
import json
import os
import re
import sys
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

base_url, out = sys.argv[1].rstrip("/"), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
PIXEL = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")
MAPS = "https://maps.app.goo.gl/synthetic"
SHOP = {"title": "Masala & Co. Café", "address": "12th Main Rd, Indiranagar, Bengaluru", "mapsUrl": MAPS}
NOW = "2026-12-01T00:00:00.000Z"


def profile():
    return {
        "id": "p1", "projectId": "w1", "name": "Masala & Co. Café", "category": "Café", "confirmed": False,
        "location": {"address": SHOP["address"], "city": "Bengaluru"}, "rating": {"value": 4.4, "count": 1280},
        "offerings": ["Filter coffee", "Masala chai", "Ragi pancakes"], "tone": "Warm and unhurried",
        "audience": "Diners and students", "languages": ["English", "Hindi", "Kannada"], "competitors": [],
        "customerVoice": [], "sources": [], "fieldSources": {"rating": "maps"}, "createdAt": NOW, "updatedAt": NOW,
    }


def mock(page, state):
    """Every /v1 call setup makes, answered from `state`. Anything else is refused, so nothing reaches a provider."""
    def answer(route):
        request = route.request
        path = re.sub(r"^.*?/v1/", "", request.url).split("?")[0]
        method = request.method
        body = request.post_data_json if request.post_data else None
        state["calls"].append((method, path, body))
        send = lambda data, status=200: route.fulfill(status=status, json=data)
        fail = lambda message, status=502, code="provider_unavailable": send({"error": {"code": code, "message": message}}, status)
        if path == "auth/session":
            return send({"enabled": True, "signedIn": True, "agencyName": None, "workspaces": state["workspaces"],
                         "accountType": state["type"]})
        if path == "auth/workspaces":
            state["workspaces"] = [{"projectId": "w1", "name": body["name"], "sourceLink": body["sourceLink"],
                                    "language": body["language"], "goal": body["goal"]}]
            state["type"] = body["accountType"]
            return send({"projectId": "w1"})
        if path == "health":
            return send({"ok": True, "mode": "live"})
        if path == "business/contacts":
            return send(None)
        if path == "account/guide":
            return send({"realtime": "off"})
        if path == "shop-lookup":
            return send({"mode": "live", "shop": SHOP})
        if path == "business/profile" and method == "GET":
            return send(state["profile"]) if state["profile"] else fail("No profile", 404)
        if path == "business/profile" and method == "POST":
            if state.get("unreadable") and "goo.gl/broken" in json.dumps(body):
                return fail("Could not open that short link.", 400, "validation_failed")
            if state.get("unreadable") and "broken-site" in json.dumps(body):
                return fail("Scout could not read that page.")
            state["profile"] = profile()
            return send(state["profile"])
        if path == "business/profile" and method == "PUT":
            if state["refuse_save"]:
                state["refuse_save"] -= 1
                return fail("Could not save just now.")
            state["profile"] = {**state["profile"], **body}
            return send(state["profile"])
        if path == "business/photos":
            return send({"photos": state["photos"], "canImport": False, "limit": 12})
        if path == "business/photos/references":
            for photo in state["photos"]:
                photo["reference"] = photo["id"] in body["ids"]
            return send({"photos": state["photos"], "canImport": False, "limit": 12})
        if path.startswith("business/photos/"):
            return route.fulfill(body=PIXEL, content_type="image/png")
        if path == "onboarding/call":
            return send({"available": True, "mode": "live", "remaining": None})
        if path == "onboarding/call/phone":
            if state["refuse_call"]:
                state["refuse_call"] -= 1
                return fail("Scout couldn’t place the call right now. Check the number, or try again in a moment.")
            return send({"id": "c1", "status": "calling"}, 201)
        if path == "onboarding/call/c1":
            return send({"id": "c1", "channel": "phone", "status": state["call"], "applied": ["offerings"], "error": None})
        return fail("Not part of this check", 503)

    page.route("**/v1/**", answer)


def fresh(**over):
    return {"calls": [], "workspaces": [], "type": None, "profile": None, "photos": [], "refuse_call": 0, "refuse_save": 0, "call": "calling", **over}


def no_overflow(page, label):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{label}: sideways scroll"


def shot(page, width, name):
    no_overflow(page, name)
    page.wait_for_timeout(150)
    page.screenshot(path=out / f"setup-{name}-{width}.png")


def sent(state, method, path):
    return [body for m, p, body in state["calls"] if (m, p) == (method, path)]


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))
    errors = []

    def open_page(width, height):
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(15_000)
        return page

    for width, height in [(1440, 900), (390, 844), (360, 780), (390, 660)]:
        size = f"{width}x{height}" if height == 660 else width
        # Role, then the shop: a link that isn't Maps, a name instead of a link, and the match confirmed.
        page, state = open_page(width, height), fresh(refuse_call=1)
        mock(page, state)
        page.goto(f"{base_url}/app")
        expect(page.get_by_role("heading", level=1)).to_have_text("How will you use Scout?")
        shot(page, size, "role")
        page.get_by_role("listitem").filter(has_text="My own business").click()
        expect(page.get_by_role("heading", level=1)).to_have_text("Which shop is yours?")
        shot(page, size, "shop")
        read = page.get_by_role("button", name="Let Scout read it")
        read.click()
        expect(page.get_by_role("alert")).to_contain_text("name and area")
        page.get_by_label("Shop name and area").fill("Masala & Co., Indiranagar")
        page.get_by_label("Google Maps link").fill("example.com/not-maps")
        read.click()
        expect(page.get_by_role("alert")).to_contain_text("isn’t a Google Maps link")
        shot(page, size, "link-error")
        page.get_by_role("button", name="Continue without the link").click()
        expect(page.get_by_role("group", name="Is this your shop?")).to_contain_text(SHOP["address"])
        # A link pasted after the listing was found replaces it: the old card must not name the new shop.
        page.get_by_label("Google Maps link").evaluate("""(el) => { const data = new DataTransfer(); data.setData('text', 'https://maps.app.goo.gl/other');
            el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }""")
        expect(page.get_by_role("group", name="Is this your shop?")).to_have_count(0)
        page.get_by_label("Google Maps link").fill("")
        # An edit made while the lookup is still out: its late answer is not shown.
        held = []
        page.route("**/v1/shop-lookup*", lambda route: held.append(route))
        read.click()
        expect(page.get_by_role("button", name="Finding your shop…")).to_be_visible()
        page.get_by_label("Shop name and area").fill("Another shop, Indiranagar")
        held[0].fulfill(json={"mode": "live", "shop": SHOP})
        expect(read).to_be_enabled()
        expect(page.get_by_role("group", name="Is this your shop?")).to_have_count(0)
        page.unroute("**/v1/shop-lookup*")
        page.get_by_label("Shop name and area").fill("Masala & Co., Indiranagar")
        read.click()
        page.get_by_role("button", name="Not my shop").click()
        expect(read).to_be_visible()
        read.click()
        page.get_by_role("button", name="Yes, this is my shop").click()

        # Photos: none picked, so the way on says so. A reload comes back to the step it was on.
        expect(page.get_by_role("heading", level=1)).to_have_text("Show me your shop")
        assert sent(state, "POST", "auth/workspaces")[0]["sourceLink"] == MAPS
        assert sent(state, "POST", "business/profile")[0] == {"link": MAPS}
        expect(page.get_by_text("Add your best seller")).to_be_visible()
        shot(page, size, "photos")
        state["photos"] = [{"id": "ph1", "source": "product", "reference": True}]
        page.reload()
        expect(page.get_by_role("button", name="Next", exact=True)).to_be_visible()
        state["photos"] = []
        page.reload()
        page.get_by_role("button", name="Next, without photos").click()

        # The call: grey with a reason until there is a number and a tick, and it survives a refused call.
        expect(page.get_by_role("heading", level=1)).to_have_text("A 3 minute call")
        page.reload()
        expect(page.get_by_role("button", name="Quick call")).to_have_attribute("aria-current", "step")
        call, number = page.get_by_role("button", name="Call my phone"), page.get_by_label("Your mobile number")
        expect(call).to_be_disabled()
        number.fill("98765 43")
        expect(page.get_by_text("Enter your ten-digit mobile number to call.")).to_be_visible()
        number.fill("98765 43210")
        expect(call).to_be_disabled()
        expect(page.get_by_text("Tick the box to let the call be recorded.")).to_be_visible()
        shot(page, size, "call-consent")
        page.get_by_role("checkbox").check()
        expect(call).to_be_enabled()
        shot(page, size, "call-ready")
        call.click()
        expect(page.get_by_role("alert")).to_contain_text("couldn’t place the call")
        expect(number).to_have_value("98765 43210")
        expect(call).to_be_enabled()
        call.click()
        expect(page.get_by_role("heading", name="Scout is calling you")).to_be_visible()
        assert sent(state, "POST", "onboarding/call/phone")[-1] == {"phone": "+919876543210", "consent": True}
        shot(page, size, "calling")
        page.get_by_role("button", name="Back to photos").click()
        page.get_by_role("button", name="Next, without photos").click()
        page.get_by_role("button", name="Skip the call").click()

        # The check: every row can be fixed, the way back works, and yes confirms.
        expect(page.get_by_role("heading", level=1)).to_have_text("Is this right?")
        shot(page, size, "check")
        page.get_by_role("button", name="Edit tone").click()
        tone = page.get_by_label("Tone of voice")
        expect(tone).to_be_focused()
        tone.fill("Cheerful and quick")
        # A refused save re-renders the form; that must not drag focus back to the field first opened.
        state["refuse_save"] = 1
        page.get_by_role("button", name="Save changes").click()
        expect(page.get_by_text("Could not save just now.")).to_be_visible()
        expect(tone).not_to_be_focused()
        page.get_by_role("button", name="Save changes").click()
        expect(page.get_by_text("Cheerful and quick")).to_be_visible()
        page.get_by_role("button", name="Back to the call").click()
        expect(number).to_be_visible()
        state["call"] = "done"
        number.fill("9876543210")
        page.get_by_role("checkbox").check()
        call.click()
        expect(page.get_by_role("heading", level=1)).to_have_text("Is this right?")
        page.get_by_role("button", name="Yes, this is my shop").click()
        expect(page).to_have_url(f"{base_url}/app")
        assert sent(state, "PUT", "business/profile")[-1] == {"confirmed": True}
        page.close()

        # A workspace with no profile: the link couldn't be opened, so try again without it.
        page = open_page(width, height)
        state = fresh(type="business", unreadable=True, workspaces=[
            {"projectId": "w1", "name": "Masala", "sourceLink": "https://masala.example/", "language": "en-IN", "goal": "reels"}])
        mock(page, state)
        page.goto(f"{base_url}/app/onboarding")
        expect(page.get_by_role("heading", level=1)).to_have_text("Which shop is yours?")
        # A share sheet's sentence, pasted whole: the link lands in the Maps box.
        maps = page.get_by_label("Google Maps link")
        maps.evaluate("""(el) => { const data = new DataTransfer(); data.setData('text', 'Masala! https://maps.app.goo.gl/broken');
            el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }""")
        expect(maps).to_have_value("https://maps.app.goo.gl/broken")
        page.get_by_role("button", name="Let Scout read it").click()
        expect(page.get_by_role("alert").filter(has_text="Could not open that short link")).to_be_visible()
        expect(page.get_by_role("button", name="Try again")).to_be_visible()
        shot(page, size, "unreadable")
        page.get_by_role("button", name="Continue without the link").click()
        expect(page.get_by_role("heading", level=1)).to_have_text("Show me your shop")
        assert sent(state, "POST", "business/profile")[-1] == {"link": "https://masala.example/"}
        page.close()

        # It was the website that failed: that is the box "Continue without the link" empties.
        page = open_page(width, height)
        state = fresh(type="business", unreadable=True, workspaces=[
            {"projectId": "w1", "name": "Masala", "sourceLink": "https://broken-site.example/", "language": "en-IN", "goal": "reels"}])
        mock(page, state)
        page.goto(f"{base_url}/app/onboarding")
        page.get_by_role("button", name="Let Scout read it").click()
        website = page.get_by_label("Website")
        expect(website).to_have_attribute("aria-invalid", "true")
        page.get_by_role("button", name="Continue without the link").click()
        expect(website).to_have_value("")
        expect(page.get_by_role("alert")).to_contain_text("name and area")
        page.close()

        # A lost connection says nothing about either box: nothing is marked, and the way on is another try.
        for workspaces, maps_link in [(w, m) for w in ([], [{"projectId": "w1", "name": "Masala", "sourceLink": None, "language": "en-IN", "goal": "reels"}]) for m in ("", MAPS)]:
            page, state = open_page(width, height), fresh(type="business", workspaces=workspaces)
            mock(page, state)
            route = "**/v1/business/profile" if workspaces else "**/v1/auth/workspaces"
            page.route(route, lambda r: r.abort() if r.request.method == "POST" else r.fallback())
            page.goto(f"{base_url}/app/onboarding" if workspaces else f"{base_url}/app/account/business")
            expect(page.get_by_role("heading", level=1)).to_have_text("Which shop is yours?")
            website, maps = page.get_by_label("Website"), page.get_by_label("Google Maps link")
            website.fill("https://masala.example/")
            maps.fill(maps_link)
            page.get_by_role("button", name="Let Scout read it").click()
            expect(page.get_by_role("alert")).to_be_visible()
            expect(website).to_have_value("https://masala.example/")
            expect(maps).to_have_value(maps_link)
            assert website.get_attribute("aria-invalid") is None and maps.get_attribute("aria-invalid") is None
            expect(page.get_by_role("button", name="Continue without the link")).to_have_count(0)
            page.close()

        # A business with no workspace: a pasted Maps link needs no lookup.
        page, state = open_page(width, height), fresh(type="business")
        mock(page, state)
        page.goto(f"{base_url}/app")
        page.get_by_label("Google Maps link").fill(MAPS)
        page.get_by_role("button", name="Let Scout read it").click()
        expect(page.get_by_role("heading", level=1)).to_have_text("Show me your shop")
        assert not sent(state, "POST", "shop-lookup")
        page.close()

    # The keyless replay server itself: the sample shop, a sample call, and the check.
    for width, height in [(1440, 900), (390, 844)]:
        page = open_page(width, height)
        page.add_init_script(f'localStorage.setItem("scout.project", "setup-{uuid4().hex}");')
        page.goto(f"{base_url}/app/onboarding")
        expect(page.get_by_role("heading", level=1)).to_have_text("Which shop is yours?")
        shot(page, width, "replay-shop")
        page.get_by_role("button", name="Use the sample shop").click()
        expect(page.get_by_role("heading", level=1)).to_have_text("Show me your shop", timeout=30_000)
        page.get_by_role("button", name=re.compile("^Next")).click()
        page.get_by_label("Your mobile number").fill("9876543210")
        page.get_by_role("checkbox").check()
        page.get_by_role("button", name="Call my phone").click()
        expect(page.get_by_text("Sample interview. No real call is placed.")).to_be_visible()
        expect(page.get_by_role("heading", level=1)).to_have_text("Is this right?", timeout=30_000)
        shot(page, width, "replay-check")
        page.close()
    browser.close()
    assert not errors, errors
print("setup: ok")
