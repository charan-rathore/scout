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

    # the logo and the header stay put from tab to tab, as on every page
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

    # Scout tapped on another tab opens the talk screen and starts one call. The browser stands in for the mic, the peer
    # connection and sound; no provider is reached.
    CALL_MOCK = """
    window.__mics = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      window.__mics++;
      if (sessionStorage.getItem('test.mic') === 'no') throw new DOMException('denied', 'NotAllowedError');
      return new AudioContext().createMediaStreamDestination().stream;
    };
    window.RTCPeerConnection = class {
      iceGatheringState = 'complete'; connectionState = 'new'; localDescription = { sdp: 'offer' };
      addTrack() {} addEventListener() {} removeEventListener() {} close() {}
      createDataChannel() { return { readyState: 'open', addEventListener() {}, send() {}, close() {} }; }
      async createOffer() { return {}; } async setLocalDescription() {}
      async setRemoteDescription() { this.ontrack({ streams: [new AudioContext().createMediaStreamDestination().stream] }); }
    };
    HTMLMediaElement.prototype.play = async () => {
      if (sessionStorage.getItem('test.sound') === 'no') throw new DOMException('no tap yet', 'NotAllowedError');
    };
    """

    def call_page(demo=False, slow_capabilities=False):
        context = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
        context.add_init_script(f'localStorage.setItem("scout.project", "call-{uuid4().hex}");' + CALL_MOCK)
        held = []
        answer = {"transcribe": "off", "speak": "off", "understand": "off", "label": "test", "realtime": "on"}
        context.route("**/v1/ai/capabilities", lambda route: held.append(route) if slow_capabilities else route.fulfill(json=answer))
        context.route("**/v1/ai/realtime", lambda route: route.fulfill(json={"clientSecret": "test"}))
        context.route("https://api.openai.com/**", lambda route: route.fulfill(body="answer", headers={"access-control-allow-origin": "*"}))
        if demo:
            context.add_init_script('sessionStorage.setItem("scout.demo", "on");')
            context.route("**/v1/auth/session", lambda route: route.fulfill(json={"enabled": True, "signedIn": False, "demo": WORKSPACES[0]}))
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        return page, errors, held, answer

    def mics(page):
        page.wait_for_load_state("networkidle")
        return page.evaluate("window.__mics")

    def ready(page):
        expect(page.get_by_role("button", name="Start voice research")).to_be_visible()
        expect(page.locator(".call")).to_have_count(0)
        expect(page.locator(".talk-state")).to_have_count(0)

    def tap_scout_from(page, path):
        page.goto(base_url + path)
        bar(page).get_by_role("link", name="Scout", exact=True).click()

    page, errors, held, answer = call_page(slow_capabilities=True)
    tap_scout_from(page, "/app/profile")
    ready(page)  # the server has not said what it can do, so nothing starts yet
    assert page.evaluate("window.__mics") == 0
    page.wait_for_timeout(500)
    for route in held:
        route.fulfill(json=answer)
    expect(page.get_by_role("button", name="End call")).to_be_focused()
    assert mics(page) == 1, "one tap, one call"
    page.get_by_role("button", name="End call").click()
    ready(page)
    page.context.unroute("**/v1/ai/capabilities")
    page.context.route("**/v1/ai/capabilities", lambda route: route.fulfill(json=answer))
    for again in (page.reload, lambda: page.goto(base_url + "/app/offer"), page.go_back):
        again()
        page.wait_for_load_state("networkidle")
        if page.url.endswith("talk=1"):
            ready(page)
            assert mics(page) == 0, "a refresh or Back must not start a call"
    page.goto(base_url + "/app?talk=1")  # a shared link, or a restored tab
    ready(page)
    assert mics(page) == 0
    page.goto(base_url + "/app/storyboard")
    page.get_by_role("link", name="Talk to Scout").click()
    expect(page.get_by_role("button", name="End call")).to_be_visible()
    assert mics(page) == 1
    assert not errors, errors
    page.context.close()

    # A browser that refuses the mic or the sound after a page load: Scout stands ready, with no error, for one tap.
    for refused in ("mic", "sound"):
        page, errors, _, _ = call_page()
        page.goto(base_url + "/app/profile")
        page.evaluate(f"sessionStorage.setItem('test.{refused}', 'no')")
        bar(page).get_by_role("link", name="Scout", exact=True).click()
        expect(page.get_by_text("Tap Scout to start talking.")).to_be_visible()
        ready(page)
        expect(page.get_by_role("alert")).to_have_count(0)
        assert mics(page) == 1, "it tries once"
        page.evaluate(f"sessionStorage.removeItem('test.{refused}')")
        page.get_by_role("button", name="Start voice research").click()
        expect(page.get_by_role("button", name="End call")).to_be_visible()
        assert not errors, errors
        page.context.close()

    # Refused after a tap, it says so, and both ways on work.
    page, errors, _, _ = call_page()
    page.goto(base_url + "/app")
    page.evaluate("sessionStorage.setItem('test.mic', 'no')")
    page.get_by_role("button", name="Start voice research").click()
    expect(page.get_by_role("heading", name="Scout cannot hear you")).to_be_focused()
    check_fits(page)
    page.screenshot(path=screenshots / "phone-no-mic.png")
    page.get_by_role("button", name="Type instead").click()
    expect(page.locator("#ask")).to_be_focused()
    page.get_by_role("button", name="Back").click()
    page.get_by_role("button", name="Start voice research").click()
    page.evaluate("sessionStorage.removeItem('test.mic')")
    page.get_by_role("button", name="Try the mic again").click()
    expect(page.get_by_role("button", name="End call")).to_be_visible()
    page.get_by_role("button", name="End call").click()

    # A research that only partly finishes says what is missing, and both ways on work.
    def partly(route):
        reply = route.fetch()
        body = reply.json()
        if body.get("run"):
            body["run"].update(status="partial", errors=[{"task": "comparable_ads", "message": "timed out"}])
        route.fulfill(response=reply, json=body)
    page.context.route(re.compile(r".*/v1/investigations(/inv_[^/?]+)?$"), partly)
    page.get_by_role("button", name="Type instead").click()
    page.locator("#ask").fill("Find similar Indian sunscreen ads and check complaints about white cast.")
    page.get_by_role("button", name="Investigate").click()
    expect(page.get_by_role("heading", name="Some of it did not load")).to_be_focused()
    expect(page.get_by_text("Did not load: Comparable ads.")).to_be_visible()
    expect(page.locator(".talk-state .mode")).to_contain_text("Replay")  # results on screen say they are not current
    page.screenshot(path=screenshots / "phone-partial.png")
    # A retry that fails, or comes back with a question, is shown rather than the old screen again.
    for code, message, options in [("provider_unavailable", "Search is down just now.", []),
                                   ("clarification_needed", "Which sunscreen do you mean?", ["Face", "Body"])]:
        def refuse(route, request, code=code, message=message, options=options):
            if request.method != "POST":
                return route.fallback()
            route.fulfill(status=422, json={"error": {"code": code, "message": message, "details": {"options": options}}})
        page.context.route(re.compile(r".*/v1/investigations$"), refuse)
        page.get_by_role("button", name="Search again").click()
        expect(page.get_by_text(message)).to_be_visible()
        for option in options:
            expect(page.get_by_role("button", name=option, exact=True)).to_be_visible()
        page.context.unroute(re.compile(r".*/v1/investigations$"))
        page.goto(base_url + "/app")
        page.get_by_role("button", name="Type instead").click()
        page.locator("#ask").fill("Find similar Indian sunscreen ads and check complaints about white cast.")
        page.get_by_role("button", name="Investigate").click()
        expect(page.get_by_role("heading", name="Some of it did not load")).to_be_visible()
    held = []
    page.context.route(re.compile(r".*/v1/investigations$"), lambda route: held.append(route) if route.request.method == "POST" else route.fallback())
    page.get_by_role("button", name="Search again").click()
    expect(page.get_by_role("heading", name="Looking around your street")).to_be_visible()  # not the old results
    page.context.unroute(re.compile(r".*/v1/investigations$"))
    held[0].fallback()
    expect(page.get_by_role("heading", name="Some of it did not load")).to_be_visible()
    page.get_by_role("button", name="See what was found").click()
    expect(page.locator(".rp")).to_be_visible()
    assert page.evaluate("getComputedStyle(document.body.appendChild(Object.assign(document.createElement('p'), {className: 'memory-toast'}))).position") == "fixed"
    # Tapping Scout while the first request is out says so, and that note does not outlive the request.
    page.add_init_script("window.__dictations = 0; window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { window.__dictations++; } stop() {} abort() {} };")
    page.goto(base_url + "/app")
    page.get_by_role("button", name="Type instead").click()
    page.locator("#ask").fill("Find similar Indian sunscreen ads and check complaints about white cast.")
    sent = []
    page.context.route(re.compile(r".*/v1/investigations$"), lambda route: sent.append(route) if route.request.method == "POST" else route.fallback())
    page.get_by_role("button", name="Investigate").click()
    page.get_by_role("button", name="Tap Scout").click()
    expect(page.get_by_text("Scout is still searching.").first).to_be_visible()
    page.context.unroute(re.compile(r".*/v1/investigations$"))
    sent[0].fallback()
    expect(page.get_by_role("heading", name="Some of it did not load")).to_be_focused()
    # The ask box is hidden here, so Space must not dictate into it.
    page.keyboard.press("Space")
    page.wait_for_timeout(600)
    assert page.evaluate("window.__dictations") == 0
    # A past search picked from Past searches replaces a problem screen.
    page.get_by_role("button", name="See what was found").click()
    page.evaluate("sessionStorage.setItem('test.mic', 'no')")
    page.locator(".phone-tab-scout").click()
    expect(page.get_by_role("heading", name="Scout cannot hear you")).to_be_visible()
    page.get_by_role("button", name="Past searches").click()
    page.get_by_role("dialog", name="Past searches").locator(".sheet-row").first.click()
    expect(page.get_by_role("heading", name="Scout cannot hear you")).to_have_count(0)
    page.goto(base_url + "/app")  # no research open: the problem screen still leads to past searches
    page.evaluate("sessionStorage.setItem('test.mic', 'no')")
    page.get_by_role("button", name="Start voice research").click()
    page.get_by_role("button", name="Past searches").click()
    page.get_by_role("dialog", name="Past searches").locator(".sheet-row").first.click()
    expect(page.locator(".rp")).to_be_visible()
    page.context.unroute(re.compile(r".*/v1/investigations(/inv_[^/?]+)?$"))

    # A research still running can be stopped, which cancels its run and shows what there is.
    state = {"status": "running"}
    def running(route):
        reply = route.fetch()
        body = reply.json()
        if body.get("run"):
            body["run"]["status"] = state["status"]
        route.fulfill(response=reply, json=body)
    def cancel(route):
        state["status"] = "cancelled"
        route.fulfill(json={})
    page.context.route(re.compile(r".*/v1/investigations(/inv_[^/?]+)?$"), running)
    page.context.route("**/v1/runs/*/cancel", cancel)
    page.goto(base_url + "/app")
    page.get_by_role("button", name="Type instead").click()
    page.locator("#ask").fill("Find similar Indian sunscreen ads and check complaints about white cast.")
    page.get_by_role("button", name="Investigate").click()
    expect(page.get_by_role("heading", name="Looking around your street")).to_be_visible()
    page.get_by_role("button", name="Stop").click()
    expect(page.locator(".rp")).to_be_visible()
    assert state["status"] == "cancelled"

    # On the talk screen, past searches open from their own button and Escape gives it back.
    page.goto(base_url + "/app")
    past = page.get_by_role("button", name="Past searches")
    past.click()
    expect(page.get_by_role("dialog", name="Past searches")).to_be_visible()
    page.keyboard.press("Escape")
    expect(past).to_be_focused()
    check_fits(page)
    assert not errors, errors
    page.context.close()

    # The demo never starts a call by itself.
    page, errors, _, _ = call_page(demo=True)
    tap_scout_from(page, "/app/profile")
    ready(page)
    assert mics(page) == 0
    page.context.close()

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
    expect(sheet.get_by_role("link", name=re.compile("reels", re.I))).to_have_count(0)  # they are on the Reels tab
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

    # A new tab has no research picked: the Reels tab lists the saved reels, and says there are none only when the list is empty.
    reel = {"id": "render_" + "a" * 20, "projectId": WORKSPACES[0]["projectId"], "workspace": WORKSPACES[0]["name"],
            "title": "Filter coffee at 6 am", "completedAt": "2026-12-01T00:00:00.000Z", "durationSeconds": 12,
            "hasPoster": False, "replay": True}
    research = {"id": "inv_saved", "title": "Saved research", "activeRevision": 1, "updatedAt": "2026-12-01T00:00:00.000Z"}

    def reels_page(path, reels, saved=(), confirmed=True):
        page, errors = open_page(browser, "/app/account", session=session)
        if confirmed:
            page.add_init_script(f'sessionStorage.setItem("scout.confirmed", "{WORKSPACES[0]["projectId"]}");')
        else:
            page.route("**/v1/business/profile*", lambda route: route.fulfill(status=404, json={"error": {"code": "not_found", "message": "none"}}))
        page.route("**/v1/account/reels", lambda route: route.fulfill(json={"reels": reels}))
        page.route("**/v1/investigations", lambda route: route.fulfill(json={"investigations": list(saved)}))
        page.goto(base_url + path)
        return page, errors

    # the old profile link lands on the list, for a confirmed owner and for one whose profile is still a draft
    for confirmed in (True, False):
        page, errors = reels_page("/app/profile#generated-reels", [reel], [research], confirmed)
        page.wait_for_url("**/app/storyboard#generated-reels")
        listed = page.get_by_role("list", name="Finished reels")
        expect(listed.get_by_role("heading", name=reel["title"])).to_be_visible()
        expect(listed.get_by_text("Replay", exact=True)).to_be_visible()
        expect(listed.get_by_role("link", name="Download video")).to_be_visible()
        expect(bar(page).get_by_role("link", name="Reels")).to_have_attribute("aria-current", "page")
        past = page.get_by_role("link", name="Latest research")
        expect(past).to_have_attribute("href", "/app?investigation=inv_saved")
        assert past.bounding_box()["height"] >= 44
        check_fits(page)
        if confirmed:
            page.screenshot(path=screenshots / "phone-reels-saved.png")
            page.set_viewport_size({"width": 1440, "height": 900})
            check_fits(page)
            page.screenshot(path=screenshots / "desktop-reels-saved.png")
        assert not errors, errors
        page.close()
    page, errors = reels_page("/app/storyboard", [])
    expect(page.get_by_role("heading", name="No reel yet")).to_be_visible()
    expect(page.get_by_role("link", name="Talk to Scout")).to_be_visible()
    expect(page.get_by_role("link", name="Latest research")).to_have_count(0)
    page.screenshot(path=screenshots / "phone-reels-none.png")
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
