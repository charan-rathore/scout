"""The findings page, in Chromium at 390 px and 1440 px, against a replay server.

    python3 scripts/e2e-findings.py <base-url> <screenshot-dir>

Research is made through the replay API. States the recorded data cannot produce (thin evidence, a weekly move,
nothing found, the demo) are stood in by routed responses: no real account, provider or write.
"""
import json
import os
import re
import sys
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

base_url, screenshot_dir = sys.argv[1].rstrip("/"), sys.argv[2]
screenshots = Path(screenshot_dir)
screenshots.mkdir(parents=True, exist_ok=True)

FIRST = "Find similar Indian sunscreen ads and check whether customers actually complain about white cast."
SECOND = "Actually, focus on products below ₹500, but keep the earlier customer research."


def research(request):
    """A two-revision research in a project of its own, finished."""
    project = f"findings-{uuid4().hex}"
    headers = {"x-scout-project": project}

    def done(view):
        investigation = view["investigation"]["id"]
        for _ in range(60):
            view = request.get(f"{base_url}/v1/investigations/{investigation}", headers=headers).json()
            if view.get("run", {}).get("status") not in ("queued", "running"):
                return view
            page_wait(0.5)
        raise AssertionError("the replay run did not finish")

    view = done(request.post(f"{base_url}/v1/investigations", headers=headers,
                             data={"text": FIRST, "idempotencyKey": uuid4().hex}).json())
    view = done(request.post(f"{base_url}/v1/investigations/{view['investigation']['id']}/revise", headers=headers,
                             data={"text": SECOND, "baseRevision": 1, "idempotencyKey": uuid4().hex}).json())
    return project, view


def page_wait(seconds):
    import time
    time.sleep(seconds)


def open_page(browser, project, path, width=390, height=844, view=None, demo=None):
    page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
    page.add_init_script(f'localStorage.setItem("scout.project", "{project}");')
    if demo:
        page.add_init_script('sessionStorage.setItem("scout.demo", "on");')
        page.route("**/v1/auth/session", lambda route: route.fulfill(json=demo))
    if view:
        page.route(re.compile(rf"/v1/investigations/{view['investigation']['id']}(\?.*)?$"), lambda route: route.fulfill(json=view))
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base_url + path)
    return page, errors


def check_page(page, errors, name):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{name} scrolls sideways"
    assert not errors, (name, errors)
    page.screenshot(path=screenshots / f"findings-{name}.png")


def heading(page):
    return page.get_by_role("heading", level=1)


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))
    context = playwright.request.new_context()
    project, view = research(context)
    investigation = view["investigation"]["id"]
    path = f"/app?investigation={investigation}"

    # A conclusion leads, under its label; receipts name their source and say replay; the next step stays on screen.
    for width, height, name in ((390, 844, "phone"), (360, 780, "narrow"), (390, 660, "short"), (1440, 900, "desktop")):
        page, errors = open_page(browser, project, path, width, height)
        expect(heading(page)).to_have_text(view["insights"][0]["text"])
        expect(page.get_by_role("button", name=re.compile(r"^(Inferred|Hypothesis) · \d+ sources?$"))).to_be_visible()
        expect(page.get_by_role("tab", name=re.compile(r"^Customers \d+$"))).to_have_attribute("aria-selected", "true")
        expect(page.locator(".finds-list .find").first).to_contain_text("replay")
        create = page.get_by_role("link", name="Create storyboard", exact=True)
        if width <= 640:
            expect(create).to_be_in_viewport()
            bird = page.locator(".phone-disc").bounding_box()
            box = create.bounding_box()
            assert box["y"] + box["height"] <= bird["y"], (box, bird)
        else:
            expect(page.locator(".rp-detail")).to_be_visible()
        check_page(page, errors, name)
        page.close()

    # A receipt opens as a sheet on a phone, with its source link, and Escape hands focus back to the card.
    page, errors = open_page(browser, project, path)
    card = page.locator(".finds-list .find").first
    card.press("Enter")
    sheet = page.get_by_role("dialog", name="Receipt")
    expect(sheet.get_by_role("link", name="Open the source")).to_have_attribute("href", re.compile("^https?://"))
    expect(sheet).to_contain_text("Recorded replay")
    check_page(page, errors, "receipt")
    page.keyboard.press("Escape")
    expect(sheet).to_have_count(0)
    expect(card).to_be_focused()

    # What was searched, with the revision's changes, stays one tap away.
    page.get_by_text("What Scout searched").click()
    expect(page.locator(".rp-searched .diff")).to_be_visible()

    # History spells out the revision on screen; an older one opens read-only, and bringing it back adds a new one.
    button(page, "Revision 2").click()
    sheet = page.get_by_role("dialog", name="History")
    expect(sheet.locator(".hist")).to_have_count(2)
    expect(sheet.locator(".hist.is-shown")).to_contain_text("Revision 2 · current")
    expect(sheet.locator(".hist.is-shown")).to_contain_text("replay")
    check_page(page, errors, "history")
    sheet.get_by_role("button", name=re.compile("^Revision 1")).click()
    expect(page.locator(".old-strip")).to_contain_text("Your current work is still revision 2.")
    expect(heading(page)).to_have_text(view["investigation"]["title"])
    check_page(page, errors, "old-revision")
    # A restore that fails says so beside its button, and can be tried again.
    page.route("**/restore", lambda route: route.fulfill(status=503, json={"error": {"code": "provider_unavailable", "message": "Scout is busy."}}))
    button(page, "Bring back revision 1").click()
    expect(page.get_by_role("alert")).to_have_text("Revision 1 did not come back. Scout is busy.")
    check_page(page, [], "restore-failed")
    page.unroute("**/restore")
    button(page, "Bring back revision 1").click()
    expect(button(page, "Revision 3")).to_be_visible()
    expect(page.get_by_text("Revision 1 is back, as revision 3.")).to_be_visible()
    expect(page.locator(".old-strip")).to_have_count(0)
    page.close()

    # Past searches: every one of this workspace is offered, and a new search is one tap.
    page, errors = open_page(browser, project, "/app?talk=1")
    button(page, "Past searches").click()
    sheet = page.get_by_role("dialog", name="Past searches")
    check_page(page, errors, "past-searches")
    sheet.get_by_role("button", name=re.compile(view["investigation"]["title"])).click()
    expect(button(page, "Revision 3")).to_be_visible()
    button(page, "Past searches").click()
    expect(sheet.locator("[aria-current]")).to_contain_text("Open now")
    sheet.get_by_role("button", name="New search").click()
    expect(page.get_by_role("button", name="Start voice research")).to_be_visible()
    page.close()

    # A list that cannot be read is said to have failed, never to be empty.
    page, errors = open_page(browser, project, "/app?talk=1")
    page.route(re.compile(r"/v1/investigations$"), lambda route: route.fulfill(status=500, json={"error": {"code": "internal", "message": "No."}}))
    page.reload()
    button(page, "Past searches").click()
    sheet = page.get_by_role("dialog", name="Past searches")
    expect(sheet.get_by_role("alert")).to_contain_text("did not load")
    expect(sheet).not_to_contain_text("No searches yet")
    page.unroute(re.compile(r"/v1/investigations$"))
    sheet.get_by_role("button", name="Try again").click()
    expect(sheet.locator(".sheet-row")).to_have_count(1)
    page.close()

    # Export: the choice, the wait, a failure, the brief, the vault and the Google Docs results.
    for width, height, name in ((390, 844, "phone"), (1440, 900, "desktop")):
        page, errors = open_page(browser, project, path, width, height)
        button(page, "Export").click()
        sheet = page.get_by_role("dialog", name="Export")
        expect(sheet).to_contain_text("Revision 3 of this search.")
        check_page(page, errors, f"export-{name}")
        held = []
        page.route("**/export", lambda route: held.append(route))
        sheet.get_by_role("button", name="Make the brief").click()
        expect(sheet.get_by_role("button", name="Making the brief…")).to_be_disabled()
        held[0].fulfill(status=500, json={"error": {"code": "internal", "message": "Try again in a minute."}})
        expect(sheet.get_by_role("alert")).to_have_text("The export did not work. Try again in a minute.")
        check_page(page, [], f"export-failed-{name}")
        page.unroute("**/export")
        sheet.get_by_role("button", name="Make the brief").click()
        brief = page.get_by_role("dialog", name="Creative brief")
        expect(brief.get_by_role("region", name="The brief")).to_contain_text("Replay data")
        with page.expect_download() as download:
            brief.get_by_role("button", name="Download brief.md").click()
        assert download.value.suggested_filename == "scout-brief.md"
        check_page(page, errors, f"brief-{name}")
        brief.get_by_role("button", name="Close").click()
        button(page, "Export").click()
        with page.expect_download() as download:
            page.get_by_role("button", name="Download Obsidian vault").click()
        assert download.value.suggested_filename == "Scout-Vault.zip"
        vault = page.get_by_role("dialog", name="Obsidian vault")
        expect(vault).to_contain_text("Unzip it into your vault.")
        expect(vault.locator(".sheet-files")).to_contain_text("notes)")
        check_page(page, errors, f"vault-{name}")
        page.close()

    # A slow export belongs to the search it was made from: nothing of it, brief or error, shows over another search.
    other = context.post(f"{base_url}/v1/investigations", headers={"x-scout-project": project},
                         data={"text": "Find Indian sunscreen ads about white cast for my shop.", "idempotencyKey": uuid4().hex}).json()
    late = ({"status": 200, "json": {"export": {"format": "markdown", "files": [{"path": "brief.md", "content": "# Late brief"}]}}},
            {"status": 500, "json": {"error": {"code": "internal", "message": "Late failure."}}})
    for reply in late:
        page, errors = open_page(browser, project, path)
        held = []
        page.route("**/export", lambda route: held.append(route))
        button(page, "Export").click()
        button(page, "Make the brief").click()
        button(page, "Close").click()
        button(page, "Past searches").click()
        page.get_by_role("dialog", name="Past searches").locator(".sheet-row:not([aria-current])").first.click()
        expect(page.get_by_role("dialog")).to_have_count(0)
        expect(button(page, "Revision 1")).to_be_visible()
        button(page, "Export").click()
        sheet = page.get_by_role("dialog", name="Export")
        expect(sheet.get_by_role("button", name="Make the brief")).to_be_enabled()
        held[0].fulfill(**reply)
        page.wait_for_timeout(500)
        expect(sheet.get_by_role("button", name="Make the brief")).to_be_enabled()
        expect(sheet).not_to_contain_text("Late")
        expect(sheet.get_by_role("alert")).to_have_count(0)
        page.close()

    files = [{"path": "brief.md", "content": "# Creative brief\n\nReplay data."}]
    docs = {"format": "google_docs", "url": "https://docs.google.com/document/d/sample", "files": files}
    fallback = {"format": "markdown", "fallbackFrom": "google_docs", "reason": "Google Docs did not respond.", "files": files}
    for result, name in ((docs, "google-docs"), (fallback, "fallback")):
        page, errors = open_page(browser, project, path)
        page.route("**/v1/health", lambda route: route.fulfill(json={**context.get(f"{base_url}/v1/health").json(), "googleDocs": True}))
        page.route("**/export", lambda route, request, result=result: route.fulfill(json={"export": result}))
        page.reload()
        button(page, "Export").click()
        button(page, "Send brief to Google Docs").click()
        brief = page.get_by_role("dialog", name="Creative brief")
        if result is docs:
            expect(brief.get_by_role("link", name="Open in Google Docs")).to_have_attribute("href", docs["url"])
        else:
            expect(brief).to_contain_text("Google Docs did not respond. Here's the brief as Markdown instead.")
        check_page(page, errors, name)
        page.close()

    # Too little to pick: say so, ask again first, and keep the storyboard one quiet tap away.
    one = [e for e in view["evidence"] if e["taskKind"] == "consumer_discussions"][:1]
    thin = {**view, "evidence": one, "insights": []}
    page, errors = open_page(browser, project, path, view=thin)
    expect(page.get_by_text("Scout found too little to pick for you.")).to_be_visible()
    expect(page.get_by_role("link", name="Create storyboard anyway")).to_be_visible()
    check_page(page, errors, "thin")
    button(page, "Ask again").click()
    expect(page.get_by_role("textbox", name="Change this investigation")).to_be_focused()
    page.close()

    # A source known only by a long hostname gives way on its card and is written out in the receipt.
    host = "a-very-long-neighbourhood-shop-name-with-no-short-form.example.co.in"
    first = next(e for e in view["evidence"] if e["taskKind"] == "consumer_discussions")
    long = {**view, "evidence": [{**first, "url": f"https://{host}/p", "attributes": {}, "applicability": "preserved"}], "insights": []}
    for width in (360, 390):
        page, errors = open_page(browser, project, path, width, view=long)
        card = page.locator(".finds-list .find").first
        expect(card.locator(".find-src-name")).to_have_text(host)
        assert card.evaluate("n => { const edge = n.getBoundingClientRect().right; return [...n.querySelectorAll('.find-src *')].every(c => c.getBoundingClientRect().right <= edge); }"), width
        assert page.locator(".finds-status").evaluate("n => [...n.querySelectorAll('*')].every(c => c.getBoundingClientRect().right <= n.getBoundingClientRect().right + 1)"), width
        check_page(page, errors, f"long-source-{width}")
        card.click()
        name = page.locator(".receipt-detail .find-src-name")
        expect(name).to_contain_text(host)
        assert name.evaluate("n => n.scrollWidth <= n.clientWidth + 1"), width
        page.close()

    # Nothing found at all.
    nothing = {**view, "evidence": [], "insights": []}
    page, errors = open_page(browser, project, path, view=nothing)
    expect(heading(page)).to_have_text("Nothing matched yet")
    expect(page.get_by_role("link", name="Make a reel from my profile")).to_be_visible()
    check_page(page, errors, "nothing")
    button(page, "Ask again").click()
    expect(page.get_by_role("textbox", name="Change this investigation")).to_be_focused()
    page.close()

    # A search that only partly ran says why, and does not claim that nothing matches.
    broke = {**nothing, "run": {**view["run"], "status": "partial", "errors": [{"task": "comparable_ads", "message": "The ad search timed out."}]}}
    page, errors = open_page(browser, project, path, view=broke)
    expect(heading(page)).to_have_text("The search did not finish")
    expect(page.get_by_role("alert")).to_have_text("The ad search timed out.")
    page.close()

    # Between the phone and the three columns, the receipt is a sheet; where it is a column it is wide enough to read.
    # The columns follow the findings' own width.
    for width in (1000, 1024, 1100, 1200, 1280, 1440):
        page, errors = open_page(browser, project, path, width, 800)
        expect(page.locator(".rp-claim")).to_be_visible()
        room = page.locator(".rp-box").bounding_box()["width"]
        expect(page.locator(".rp-detail")).to_have_count(1 if room >= 880 else 0)
        if room >= 880:
            assert page.locator(".rp-detail").bounding_box()["width"] >= 340, (width, room)
        side = page.locator(".rp-side").bounding_box()
        box = page.locator(".rp-box").bounding_box()
        assert side["x"] + side["width"] <= box["x"] + box["width"] + 1, (width, side, box)
        assert page.evaluate("() => [...document.querySelectorAll('.desk-scroll')].every(n => n.scrollWidth <= n.clientWidth)"), width
        check_page(page, errors, f"mid-{width}")
        page.close()

    # This week's move leads with the pick when there is one, and asks Scout's question when there is not.
    move = {"id": "mov_1", "reportId": "rep_1", "generatedAt": "2026-12-01T00:00:00.000Z", "shop": "Masala & Co.", "vertical": "cafe",
            "promote": {"what": "filter coffee", "hook": "best filter coffee", "basis": "customer_phrase"},
            "reasons": [{"kind": "reviews", "text": "Reviews praise the coffee.", "spoken": "Reviews praise the coffee.", "evidence": []}],
            "format": {"kind": "reel", "seconds": 15, "cta": "Visit", "channels": ["instagram"]},
            "confidence": "fair", "confidenceWhy": "Customers name it.", "alternatives": [], "spoken": "Promote filter coffee."}
    weekly = {**view, "revision": {**view["revision"], "move": move, "plan": []}, "evidence": [], "insights": []}
    weekly.pop("run", None)
    page, errors = open_page(browser, project, path, view=weekly)
    expect(heading(page)).to_have_text("Try promoting filter coffee.")
    expect(page.get_by_role("link", name="Create storyboard", exact=True)).to_have_attribute("href", re.compile("fromMove=1"))
    check_page(page, errors, "move")
    page.close()
    unsure = {**move, "promote": {**move["promote"], "basis": "ask_owner"}, "confidence": "thin",
              "askOwner": "Which dish do you want more people to try this week?"}
    page, errors = open_page(browser, project, path, view={**weekly, "revision": {**weekly["revision"], "move": unsure}})
    expect(heading(page)).to_have_text(unsure["askOwner"])
    # no street report, so no card to answer on: nothing is offered that could not work
    expect(button(page, "Answer Scout")).to_have_count(0)
    expect(page.locator(".research-next")).to_have_count(0)
    check_page(page, errors, "move-question")
    page.close()
    # With its street report the question is answered on the card, and no storyboard is offered that the server would refuse.
    street = {"report": {"shop": {"title": "Masala & Co."}, "search": "cafe", "mode": "replay", "reviewsRead": 8,
                         "rivals": [], "findings": [], "phrases": [], "notes": []}}
    asked = {**weekly, "revision": {**weekly["revision"], "move": unsure, "street": street}}
    page, errors = open_page(browser, project, path, view=asked)
    expect(page.get_by_role("link", name=re.compile("Create storyboard"))).to_have_count(0)
    page.locator(".research-next").get_by_role("button", name="Answer Scout").click()
    page.get_by_role("textbox", name="What can you offer today?").fill("filter coffee")
    button(page, "Use this").click()
    expect(heading(page)).to_have_text("Try promoting filter coffee.")
    expect(page.get_by_role("link", name=re.compile("Create storyboard"))).to_have_count(0)
    check_page(page, errors, "move-answered")
    button(page, "Search again with this").click()
    expect(page.get_by_role("textbox", name=re.compile("."))).to_have_value("Find ads and customer posts about filter coffee")
    page.close()

    # The same on a move Scout did pick: the replaced product gets no reel, and Undo brings the button back.
    picked = {**weekly, "revision": {**weekly["revision"], "street": street}}
    page, errors = open_page(browser, project, path, view=picked)
    expect(page.get_by_role("link", name="Create storyboard", exact=True)).to_be_visible()
    button(page, "Change product").click()
    page.get_by_role("textbox", name="What can you offer today?").fill("masala chai")
    button(page, "Use this").click()
    expect(heading(page)).to_have_text("Try promoting masala chai.")
    expect(page.get_by_role("link", name=re.compile("Create storyboard"))).to_have_count(0)
    expect(button(page, "Search again with this")).to_be_visible()
    button(page, "Undo").click()
    expect(page.get_by_role("link", name="Create storyboard", exact=True)).to_be_visible()
    expect(button(page, "Search again with this")).to_have_count(0)
    page.close()

    # The demo can look, and is offered nothing that would write.
    demo = {"enabled": True, "signedIn": False,
            "demo": {"projectId": project, "name": "Masala & Co. Café", "sourceLink": None, "language": "en-IN", "goal": "Make a reel"}}
    page, errors = open_page(browser, project, f"{path}&revision=1", demo=demo)
    expect(button(page, "Back to current")).to_be_visible()
    expect(page.get_by_role("button", name=re.compile("Bring back"))).to_have_count(0)
    expect(page.locator(".rp-ask")).to_have_count(0)
    check_page(page, errors, "demo")
    button(page, "Export").click()
    sheet = page.get_by_role("dialog", name="Export")
    expect(sheet).to_contain_text("The demo is read-only.")
    expect(sheet.get_by_role("button", name=re.compile("brief|vault"))).to_have_count(0)
    page.close()

    context.dispose()
    browser.close()
print("findings page: all checks passed")
