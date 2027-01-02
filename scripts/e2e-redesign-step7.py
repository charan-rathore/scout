"""Business calls, price and stock and the public feed (redesign step 7), in Chromium, against a replay server.

    python3 scripts/e2e-redesign-step7.py <base-url> <screenshot-dir>

Calls run on the server's own sample profile, sample prospects and simulated calls. The public feed is stood in by routed
responses, because a disposable server has posted nothing. No real call, message, provider or account.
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

SHOP_LINK = "https://www.google.com/maps/place/Masala+%26+Co.+Caf%C3%A9/@12.97,77.64,17z"
SIZES = {"390": (390, 844), "360": (360, 800), "short": (390, 660), "desktop": (1440, 900)}
BUSINESS = {"handle": "masala-co", "name": "Masala & Co. Café", "city": "Bengaluru", "bio": "Filter coffee, masala chai and all-day breakfast."}
POSTS = [{"id": f"post_{i:020x}", "business": BUSINESS, "caption": "The filter coffee here is the best I have had.", "language": "en-IN",
          "durationSeconds": 22, "replay": True, "publishedAt": "2026-12-01T00:00:00.000Z",
          "videoPath": f"/v1/feed/post_{i:020x}/video", "posterPath": f"/v1/feed/post_{i:020x}/poster"} for i in (1, 2)]
# a drawn cup, so the screenshots show how a picture sits without borrowing anyone's photo
POSTER = ('<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><rect width="360" height="640" fill="#8a5f0f"/>'
          '<path d="M90 300h180l-24 190H114z" fill="#ffc233"/><ellipse cx="180" cy="300" rx="90" ry="24" fill="#fff6ea"/></svg>')


def open_page(browser, size, project):
    width, height = SIZES[size]
    page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
    page.add_init_script(f'localStorage.setItem("scout.project", "{project}");')
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    return page, errors


def check(page, errors):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{page.url} scrolls sideways"
    assert not errors, errors


def uncovered(locator):
    """The control's centre is the control itself: nothing pinned or fixed sits over it."""
    assert locator.evaluate("""el => { el.scrollIntoView({ block: 'nearest' }); const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!hit && (el === hit || el.contains(hit)); }"""), locator


def pinned(page):
    """On a phone the pinned area reaches the tab bar, and everything else on the page scrolls clear above it."""
    gap, hidden, last = page.evaluate("""() => { scrollTo(0, document.documentElement.scrollHeight);
        const pin = document.querySelector('.pin-action'), box = pin.getBoundingClientRect();
        const rest = [...document.querySelectorAll('#main *')].filter(el => !pin.contains(el) && !el.contains(pin) && el.checkVisibility() && el.getClientRects().length && getComputedStyle(el).position !== 'fixed');
        const last = rest.reduce((a, b) => b.getBoundingClientRect().bottom > a.getBoundingClientRect().bottom ? b : a);
        return [document.querySelector('.phone-tabs').getBoundingClientRect().top - box.bottom,
                last.getBoundingClientRect().bottom - box.top, location.pathname + ' ' + last.tagName + '.' + last.className]; }""")
    assert gap <= 1, f"{gap}px of page shows under the pinned action"
    assert hidden <= 1, f"the last {hidden}px cannot be scrolled clear of the pinned action: {last}"


def shot(page, name):
    page.screenshot(path=screenshots / f"{name}.png")


def calls(browser, size, project):
    page, errors = open_page(browser, size, project)
    phone = size != "desktop"
    page.goto(base_url + "/app/outreach")
    expect(page.get_by_role("heading", name="Who should buy from you?")).to_be_visible()
    expect(page.get_by_text("Simulated calls")).to_be_visible()
    if not phone:
        expect(page.get_by_text("Example with a sample business name")).to_be_visible()
    page.get_by_role("button", name="Cafés and bakeries").click()
    find = page.get_by_role("button", name="Find businesses")
    uncovered(find)
    check(page, errors)
    shot(page, f"calls-find-{size}")
    if phone:
        pinned(page)
    find.click()
    expect(page.get_by_role("heading", name="Pick who to call")).to_be_visible()
    expect(page.get_by_text("Replay: sample", exact=True)).to_be_visible()
    review = page.get_by_role("button", name="Review call script")
    uncovered(review)
    check(page, errors)
    shot(page, f"calls-pick-{size}")
    if phone:
        pinned(page)
    review.click()
    expect(page.get_by_role("heading", name="Approve what Scout says")).to_be_visible()
    approve = page.get_by_role("button", name=re.compile("^Approve and rehearse"))
    uncovered(approve)
    check(page, errors)
    shot(page, f"calls-script-{size}")
    approve.click()
    more = page.get_by_role("button", name="Call more businesses")
    expect(more).to_be_visible(timeout=30_000)
    for label in ("interested", "later", "no"):
        expect(page.locator(".ox-score dt", has_text=re.compile(f"^{label}$"))).to_be_visible()
    expect(page.get_by_text("Invented business · simulated call").first).to_be_visible()
    done = int(re.match(r"(\d+) of", page.get_by_text(re.compile(r"\d+ of \d+ calls done")).inner_text()).group(1))
    counted = sum(int(n) for n in page.locator(".ox-score dd").all_inner_texts())
    rest = page.locator(".ox-rest")
    counted += sum(int(n) for n in re.findall(r"\d+", rest.inner_text())) if rest.count() else 0
    assert counted == done, f"{counted} calls counted of {done} done"
    uncovered(more)
    check(page, errors)
    shot(page, f"calls-results-{size}")
    if phone:
        pinned(page)
    if phone:
        page.get_by_text("Read the call").first.click()
        expect(page.locator(".ox-calls .ox-transcript").first).to_be_visible()
    else:
        second = page.locator(".ox-open").nth(1)
        name = second.inner_text()
        second.click()
        expect(page.get_by_role("region", name=f"The call to {name}")).to_be_visible()
    more.click()
    expect(page.get_by_role("heading", name="Pick who to call")).to_be_visible()
    page.close()


def offer(browser, size, project):
    page, errors = open_page(browser, size, project)
    page.goto(base_url + "/app/offer")
    whatsapp = page.get_by_role("button", name="Open WhatsApp")
    expect(whatsapp).to_be_disabled()
    page.get_by_role("textbox", name="Product, brand and pack size").fill("Filter coffee powder, 250 g")
    page.get_by_role("textbox", name="Selling price (₹)").fill("120")
    page.get_by_role("textbox", name="Your total variable cost per unit (₹)").fill("130")
    expect(page.get_by_text("Selling price must exceed your per-unit cost")).to_be_visible()
    page.get_by_role("textbox", name="Selling price (₹)").fill("180")
    page.get_by_role("textbox", name="Available units").fill("20")
    page.get_by_label("Offer ends (your device time)").fill(
        page.evaluate("() => { const d = new Date(Date.now() + 2 * 864e5); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }"))
    expect(page.get_by_text("You keep ₹50.00 a unit, before fixed costs")).to_be_visible()
    page.get_by_role("button", name="English").click()
    expect(page.locator(".offer-message")).to_contain_text("At our shop: Filter coffee powder, 250 g")
    page.locator(".offer-price").get_by_role("button", name="Edit").click()
    expect(page.get_by_role("textbox", name="Selling price (₹)")).to_be_focused()
    consent = page.get_by_role("checkbox", name=re.compile("I confirm the stock"))
    consent.check()
    link = page.get_by_role("link", name="Open WhatsApp")
    assert link.get_attribute("href").startswith("https://wa.me/?text=")
    uncovered(link)
    page.get_by_role("button", name="हिन्दी").click()
    expect(consent).not_to_be_checked()
    expect(whatsapp).to_be_disabled()
    page.get_by_role("button", name="English").click()
    page.evaluate("scrollTo(0, 0); document.activeElement.blur()")
    check(page, errors)
    shot(page, f"price-stock-{size}")
    # the date and time field takes its row, so the time is not cut off under the calendar button
    ends, tile = page.get_by_label("Offer ends (your device time)").bounding_box(), page.locator(".offer-stock").bounding_box()
    assert ends["width"] >= tile["width"] - 34, (ends, tile)
    if size != "desktop":
        pinned(page)
        shot(page, f"price-stock-{size}-end")
    if size != "desktop":
        page.screenshot(path=screenshots / f"price-stock-{size}-full.png", full_page=True)
    page.close()


def owner(browser):
    """On a computer the owner's details and the edit form stay above a long grid of reels."""
    page, errors = open_page(browser, "desktop", f"owner-{uuid4().hex}")
    posts = [{**POSTS[0], "id": f"post_{i:020x}"} for i in range(8)]
    page.route("**/v1/auth/session", lambda route: route.fulfill(json={"enabled": False}))
    page.route("**/v1/business/page", lambda route: route.fulfill(json={"page": {"business": BUSINESS, "posts": posts}}))
    page.route("**/v1/businesses/masala-co", lambda route: route.fulfill(json={"business": BUSINESS, "posts": posts}))
    page.route("**/v1/feed/*/poster", lambda route: route.fulfill(body=POSTER, content_type="image/svg+xml"))
    page.goto(base_url + "/b/masala-co")
    edit = page.get_by_role("button", name="Edit your page")
    expect(edit).to_be_in_viewport()
    expect(page.get_by_role("heading", name=BUSINESS["name"])).to_be_in_viewport()
    edit.click()
    form = page.get_by_role("button", name="Save page")
    expect(form).to_be_in_viewport()
    assert form.bounding_box()["y"] < page.locator(".tile").first.bounding_box()["y"]
    check(page, errors)
    shot(page, "business-owner-desktop")
    page.close()


def feed(browser, size):
    page, errors = open_page(browser, size, f"feed-{uuid4().hex}")
    page.route("**/v1/feed?**", lambda route: route.fulfill(json={"posts": POSTS, "nextCursor": None}))
    page.route("**/v1/feed", lambda route: route.fulfill(json={"posts": POSTS, "nextCursor": None}))
    page.route("**/v1/feed/*/poster", lambda route: route.fulfill(body=POSTER, content_type="image/svg+xml"))
    page.route("**/v1/feed/*/video", lambda route: route.fulfill(status=404))
    page.route("**/v1/businesses/masala-co", lambda route: route.fulfill(json={"business": BUSINESS, "posts": POSTS}))
    page.goto(base_url + "/feed")
    expect(page.get_by_text("Replay: sample data").first).to_be_visible()
    make = page.locator(".reel").first.get_by_role("link", name="Make your reel")
    uncovered(make)
    check(page, errors)
    shot(page, f"feed-{size}")
    if size != "desktop":  # with reduced motion the video's own controls play it, so nothing may cover them
        card, video = page.locator(".reel-meta").first.bounding_box(), page.locator(".reel video").first.bounding_box()
        assert card["y"] + card["height"] <= video["y"] + video["height"] - 56, (card, video)
    page.emulate_media(reduced_motion="no-preference")
    page.reload()
    page.locator(".reel").first.get_by_role("button", name="Sound off").click()
    expect(page.locator(".reel").first.get_by_role("button", name="Sound on")).to_be_visible()
    shot(page, f"feed-{size}-motion")
    page.emulate_media(reduced_motion="reduce")
    page.goto(base_url + "/b/masala-co")
    expect(page.get_by_role("heading", name=BUSINESS["name"])).to_be_visible()
    expect(page.locator(".tile")).to_have_count(2)
    make_own = page.get_by_role("link", name="Make your own reel")
    uncovered(make_own)
    if size != "desktop":  # pinned to the foot of the screen
        box = make_own.bounding_box()
        assert box["y"] + box["height"] > SIZES[size][1] - 40, box
    check(page, errors)
    shot(page, f"business-{size}")
    page.close()


def shop(browser, size, project):
    """The Shop page at phone and desktop widths: photos, details, customer quotes, tools, and single-field edit."""
    page, errors = open_page(browser, size, project)
    phone = size != "desktop"
    edits = []

    def watch_edit(route):
        if route.request.method == "PUT":
            edits.append(route.request.post_data_json)
        route.continue_()

    page.route("**/v1/business/profile", watch_edit)
    page.goto(base_url + "/app/profile")
    expect(page.get_by_role("heading", name="Your shop", exact=True)).to_be_visible()
    expect(page.get_by_role("heading", name="Masala & Co. Café", exact=True)).to_be_visible()
    expect(page.get_by_text("Confirmed", exact=True)).to_be_visible()
    expect(page.get_by_text("Sells", exact=False).first).to_be_visible()
    expect(page.get_by_role("heading", name="What customers say")).to_be_visible()
    if phone:
        expect(page.get_by_role("link", name="Price and stock offer")).to_be_visible()
        expect(page.get_by_role("link", name="Business calls")).to_be_visible()
    check(page, errors)
    shot(page, f"shop-{size}")
    if size == "390":
        page.screenshot(path=screenshots / "shop-390-full.png", full_page=True)
    # Editing one field sends only that field, never untouched lists.
    page.get_by_role("button", name="Edit Tone").click()
    tone_box = page.get_by_role("textbox", name="Tone")
    expect(tone_box).to_be_visible()
    tone_box.fill("Warm, crisp and local")
    # a save that fails keeps the editor open with the owner's words in it
    def refuse(route):
        if route.request.method == "PUT":
            return route.fulfill(status=503, json={"error": {"code": "provider_unavailable", "message": "Could not save just now."}})
        route.fallback()

    page.route("**/v1/business/profile", refuse)
    page.get_by_role("button", name="Save", exact=True).click()
    expect(page.get_by_role("alert")).to_contain_text("Could not save just now.")
    expect(tone_box).to_have_value("Warm, crisp and local")
    page.unroute("**/v1/business/profile", refuse)
    page.get_by_role("button", name="Save", exact=True).click()
    expect(page.get_by_text("Warm, crisp and local")).to_be_visible()
    assert edits == [{"tone": "Warm, crisp and local"}], edits
    check(page, errors)
    # between the phone and the rail the tab bar has no place for Price and stock, so Shop still offers it
    if phone:
        page.set_viewport_size({"width": 800, "height": 900})
        expect(page.get_by_role("link", name="Price and stock offer")).to_be_visible()
    page.close()


expect.set_options(timeout=20_000)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))
    for size in SIZES:
        # one shop per size: an approved rehearsal writes to its profile
        project = f"step7-{uuid4().hex}"
        headers = {"x-scout-project": project}
        seed = browser.new_context()
        assert seed.request.post(base_url + "/v1/business/profile", headers=headers, data={"link": SHOP_LINK}).ok
        assert seed.request.put(base_url + "/v1/business/profile", headers=headers, data={"market": "b2b", "confirmed": True}).ok
        seed.close()
        shop(browser, size, project)
        calls(browser, size, project)
        offer(browser, size, project)
        feed(browser, size)
        print(f"ok {size}")
    owner(browser)
    print("ok owner")
    browser.close()
