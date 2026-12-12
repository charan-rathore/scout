"""Confirm a typed shop reaches the real Scout HTTP handler, not a mocked response.

Defaults to replay and its labelled fixture. Live mode is intentionally opt-in and
requires an approved, bounded test deployment and exactly one typed lookup.
"""
import argparse
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("base")
parser.add_argument("screenshots", type=Path)
parser.add_argument("--shop", default="Masala & Co. Café, Indiranagar, Bengaluru")
parser.add_argument("--expect-title", default="Masala & Co. Café")
parser.add_argument("--expect-contract", required=True)
parser.add_argument("--live", action="store_true")
parser.add_argument("--approved-max-micro-usd", type=int)
args = parser.parse_args()
if args.live and (args.approved_max_micro_usd is None or args.approved_max_micro_usd < 1 or args.expect_title == "Masala & Co. Café"):
    parser.error("live mode needs a real shop/title and an explicitly approved positive per-run cap")
base = args.base.rstrip("/")
mode = "live" if args.live else "replay"
args.screenshots.mkdir(parents=True, exist_ok=True)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))
    sizes = [(1440, 900)] if args.live else [(1440, 900), (390, 844)]
    for width, height in sizes:
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
        health = page.request.get(f"{base}/v1/health", timeout=5000)
        assert health.ok
        status = health.json()
        assert status["mode"] == mode and status["contracts"] == args.expect_contract, status
        if args.live:
            # This is a server-side gate; do not treat the CLI flag as a cap. A target
            # that cannot prove its per-run cap and disabled web enrichment is ineligible.
            assert status.get("webEnrichment") == "off", ("live smoke refuses while web enrichment is on: that cost is outside the approved bound", status.get("webEnrichment"))
            budget = status.get("budget") or {}
            remaining = budget.get("remainingMicroUsd")
            assert isinstance(remaining, int) and remaining >= args.approved_max_micro_usd, ("today's live budget cannot absorb the approved amount", budget)
        requests = []
        blocked = []
        held = []
        # Replay answers in milliseconds, too quick to look at the loading stage. On a wide screen the real request is
        # held until that stage has been checked, then sent on unchanged.
        hold = width > 860

        def only_one_lookup(route):
            path = urlsplit(route.request.url).path
            if route.request.method == "POST" and path == "/v1/weekly-move/stream" and not requests:
                requests.append(route.request.post_data_json)
                held.append(route) if hold else route.continue_()
            else:
                blocked.append(path)
                route.abort()

        page.route(lambda url: urlsplit(url).path.startswith("/v1/weekly-move"), only_one_lookup)
        # Tee the browser's real streaming response. No second fetch and no mocked
        # result; the application's own reader still consumes the original stream.
        page.add_init_script("""(() => {
          const fetchReal = window.fetch.bind(window);
          window.lookupEvidence = null;
          window.fetch = async (...args) => {
            const response = await fetchReal(...args);
            if (new URL(response.url).pathname === '/v1/weekly-move/stream') {
              response.clone().text().then(text => { window.lookupEvidence = text; });
            }
            return response;
          };
        })()""")
        response = page.goto(base)
        assert response and response.ok
        # Copy changes often; the page is up when it has one headline and the shop box.
        expect(page.get_by_role("heading", level=1)).to_have_count(1)
        expect(page.get_by_label("Your shop's name and area, or its Google Maps link")).to_be_visible()
        page.get_by_label("Your shop's name and area, or its Google Maps link").fill(args.shop)
        with page.expect_response(lambda r: urlsplit(r.url).path == "/v1/weekly-move/stream", timeout=95000) as lookup:
            page.get_by_label("Your shop's name and area, or its Google Maps link").press("Enter")
            if hold:
                loading = page.locator(".move-stage:not(.is-done)")
                expect(loading).to_be_visible(timeout=10_000)
                progress_box = loading.locator(".think").bounding_box()
                map_box = loading.locator(".live-map-frame").bounding_box()
                assert progress_box and map_box
                assert abs(progress_box["width"] - map_box["width"]) <= 1, (progress_box, map_box)
                while not held:
                    page.wait_for_timeout(50)
                held.pop().continue_()
        assert lookup.value.ok
        assert "text/event-stream" in lookup.value.headers.get("content-type", "")
        expect(page.locator(".move-card").get_by_text(args.expect_title, exact=True).first).to_be_visible(timeout=95000)
        expect(page.locator(".move-answer")).to_be_visible()
        page.wait_for_function("typeof window.lookupEvidence === 'string'", timeout=3000)
        events = [json.loads(line[5:]) for line in page.evaluate("window.lookupEvidence").splitlines() if line.startswith("data:")]
        assert not any(e.get("type") == "error" for e in events), [e.get("code") for e in events if e.get("type") == "error"]
        assert len(requests) == 1 and requests[0]["query"] == args.shop and not blocked, (requests, blocked)
        results = [e for e in events if e.get("type") == "result"]
        assert len(results) == 1
        report = results[0]["report"]
        assert report["mode"] == mode and report["shop"]["title"] == args.expect_title
        assert report["shop"].get("mapsUrl") and report["findings"], "Missing listing source or findings"
        if args.live:
            assert report["cost"]["calls"] > 0, "Expected provider calls, not a cache-only or empty report"
            assert report["cost"]["microUsd"] <= args.approved_max_micro_usd
        else:
            expect(page.get_by_text("Replay: invented shop", exact=True)).to_be_visible()
        card = page.locator(".move-card").first.bounding_box()
        header = page.locator("header").first.bounding_box() if page.locator("header").count() else None
        assert card and card["y"] >= (header["y"] + header["height"] - 1 if header else 0), (card, header)
        page.screenshot(path=args.screenshots / f"typed-lookup-{width}.png")
        footer = page.get_by_role("contentinfo")
        disclosure = footer.locator("details > summary")
        # The disclosure is a phone thing: on a desktop the columns are already open and the summary is hidden.
        if disclosure.count() and disclosure.first.is_visible():
            disclosure.first.click()
        footer.get_by_role("link", name="Inside Scout", exact=True).click()
        expect(page).to_have_url(f"{base}/how")
        expect(page.get_by_role("navigation", name="Chapters")).to_be_visible()
        expect(page.locator("#under-the-hood")).to_be_visible()
        # Every chapter must be on screen without a sideways swipe: a phone that hides three of four looks broken.
        chapters = page.get_by_role("navigation", name="Chapters").get_by_role("link")
        assert chapters.count() == 5, chapters.count()  # under the hood, roadmap, team, receipts, questions
        for i in range(chapters.count()):
            box = chapters.nth(i).bounding_box()
            assert box and box["x"] >= -0.5 and box["x"] + box["width"] <= width + 0.5, (i, box)
        if width <= 860:  # stacked: the strip sits above the chapter, not beside it
            toc = page.get_by_role("navigation", name="Chapters").bounding_box()
            section = page.locator("#under-the-hood").bounding_box()
            assert toc and section and section["y"] >= toc["y"] + toc["height"] - 1, (toc, section)
        page.screenshot(path=args.screenshots / f"typed-how-{width}.png")
        page.close()
    browser.close()
