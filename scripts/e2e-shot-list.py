"""The storyboard's shot list and every state after it, in Chromium, against a replay server.

    python3 scripts/e2e-shot-list.py <base-url> <screenshot-dir>

The script is written by the replay server. Pictures and the video are stood in by routed responses: no paid call.
"""
import os
import re
import sys
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

base_url, out = sys.argv[1].rstrip("/"), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
PICTURE = (Path(__file__).parent.parent / "apps/web/public/shop-examples.jpg").read_bytes()
SIZES = {"390": (390, 844), "360": (360, 740), "short": (390, 660), "1440": (1440, 900)}

SEED = """async () => {
  const send = async (path, body) => {
    const response = await fetch(path, { method: "POST", headers: { "x-scout-project": localStorage.getItem("scout.project"), "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(path + " " + response.status + " " + await response.text());
    return response.json();
  };
  await send("/v1/business/profile", { link: "https://masala.example.com" });
  const made = await send("/v1/investigations", { text: "Find similar Indian sunscreen ads and check complaints about white cast.", idempotencyKey: crypto.randomUUID() });
  return made.investigation?.id ?? made.id;
}"""


def clear_of_the_bar(page):
    """The pinned step sits on the tab bar, its button clear of Scout's disc, with nothing showing in between."""
    step, bar, button, disc = (page.locator(css).bounding_box() for css in (".reel-next", ".phone-tabs", ".reel-next .btn", ".phone-disc"))
    assert abs(step["y"] + step["height"] - bar["y"]) <= 1.5, (step, bar)
    assert button["y"] + button["height"] <= disc["y"], (button, disc)
    assert button["height"] >= 44, button


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))
    for name, (width, height) in SIZES.items():
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
        page.add_init_script(f'if (!localStorage.getItem("scout.project")) localStorage.setItem("scout.project", "shots-{uuid4().hex}");')
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        pictures = {"ready": []}
        job = {"id": "render_" + "a" * 20, "status": "running", "step": "Adding the voice", "progress": 58, "durationSeconds": None, "error": None}
        render = {"available": True, "motion": None, "approvedAt": None, "job": None}

        def images(route):
            request = route.request
            last = request.url.split("?")[0].rsplit("/", 1)[-1]
            if last == "images":
                return route.fulfill(json={"available": True, "ready": pictures["ready"]})
            if request.method == "POST":
                pictures["ready"].append(int(last))
                return route.fulfill(json={"shot": int(last)})
            route.fulfill(body=PICTURE, content_type="image/jpeg")

        def renders(route):
            url, method = route.request.url.split("?")[0], route.request.method
            if url.endswith("/approve"):
                render["approvedAt"] = "2026-12-01T00:00:00.000Z"
            if url.endswith("/render") and method == "POST":
                job.update(status="running", error=None)
                render["job"] = job
            replies = {"approve": render, "render": render if method == "GET" else {"job": job},
                       "links": {"links": {"reel": "/none.mp4", "download": "/none.mp4", "poster": "/shop-examples.jpg"}, "durationSeconds": 20},
                       "share": {"path": "/v1/reels?t=test", "expiresAt": "2026-12-08T00:00:00.000Z"}}
            route.fulfill(json=replies.get(url.rsplit("/", 1)[-1], {"job": job}))

        page.route(re.compile(r"/storyboards/[^/]+/images"), images)
        page.route(re.compile(r"/storyboards/[^/]+/(approve|render)"), renders)
        shot = lambda state: page.screenshot(path=out / f"{state}-{name}.png")

        page.goto(base_url + "/app/storyboard")
        expect(page.get_by_role("link", name="Talk to Scout", exact=True)).to_be_visible()
        shot("empty")
        investigation = page.evaluate(SEED)

        # making: the script is held back long enough to see the empty rows
        held = []
        page.route("**/v1/investigations/*/storyboard", lambda route: held.append(route) if route.request.method == "POST" else route.fallback())
        page.goto(f"{base_url}/app/storyboard?investigation={investigation}")
        page.get_by_role("button", name="Write the script").click()
        expect(page.get_by_role("heading", name="Writing your reel…")).to_be_visible()
        shot("making")
        page.wait_for_timeout(500)
        held[0].continue_()

        # ready: the pictures are made as soon as the script is written
        shots = page.get_by_role("list", name="Your reel, shot by shot")
        expect(shots).to_be_visible(timeout=20_000)
        create = page.get_by_role("button", name="Create reel")
        expect(create).to_be_visible(timeout=20_000)
        # as on a later visit with no pictures yet: the first press is the owner's
        pictures["ready"] = []
        page.reload()
        make = page.get_by_role("button", name="Make the pictures")
        expect(make).to_be_visible()
        expect(page.get_by_text("One for every shot")).to_be_visible()
        if width <= 640:
            clear_of_the_bar(page)
        shot("ready")

        # a shot opens from the keyboard onto its receipts and its own picture button
        row = shots.locator("summary").first
        row.focus()
        page.keyboard.press("Enter")
        expect(shots.get_by_role("button", name="Make this picture only").first).to_be_visible()
        assert row.bounding_box()["height"] >= 44
        if name != "short":
            shot("shot-open")
        page.keyboard.press("Enter")

        make.click()
        expect(create).to_be_visible(timeout=20_000)
        if width <= 640:
            clear_of_the_bar(page)
            # the last thing above the step scrolls clear of it
            page.evaluate("scrollTo(0, document.documentElement.scrollHeight)")
            brief, step = (page.locator(css).bounding_box() for css in (".reel-folds", ".reel-next"))
            assert brief["y"] + brief["height"] <= step["y"] + 1, (brief, step)
            page.evaluate("scrollTo(0, 0)")
        shot("pictures")
        if width > 900:  # the step stays clear of the left rail and openings on load and scroll, and inside the viewport
            page.evaluate("scrollTo(0, 0)")
            rail, side, openings, step = (
                page.locator(css).bounding_box()
                for css in (".side-rail", ".reel-side", ".reel-side .sbx-alts", ".reel-next")
            )
            assert side["x"] >= rail["x"] + rail["width"], (side, rail)
            assert openings["y"] + openings["height"] <= step["y"] and step["y"] + step["height"] <= height, (openings, step)
            page.evaluate("scrollTo(0, document.documentElement.scrollHeight)")
            side, openings, step = (page.locator(css).bounding_box() for css in (".reel-side", ".reel-side .sbx-alts", ".reel-next"))
            assert side["y"] >= 0, side
            assert openings["y"] + openings["height"] <= step["y"] and step["y"] + step["height"] <= height, (openings, step)
            page.evaluate("scrollTo(0, 0)")
            page.set_viewport_size({"width": 800, "height": 900})
            expect(create).to_be_in_viewport()
            page.set_viewport_size({"width": width, "height": height})
            expect(page.locator(".side-rail")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "the page scrolls sideways"

        create.click()
        expect(page.get_by_role("heading", name="Putting your reel together")).to_be_visible()
        page.reload()  # the job is picked up again from the server
        expect(page.get_by_role("progressbar", name="Video progress")).to_be_visible()
        shot("rendering")

        job.update(status="failed", error="Sample failure: the render worker stopped.")
        expect(page.get_by_role("heading", name="The video did not finish")).to_be_visible()
        expect(page.get_by_role("button", name="Download the script")).to_be_visible()
        shot("failed")

        page.get_by_role("button", name="Try again").click()
        job.update(status="done", progress=100, durationSeconds=20)
        expect(page.get_by_role("heading", name="Ready to post")).to_be_visible()
        expect(page.get_by_role("button", name="Share reel")).to_be_visible()
        expect(page.get_by_role("link", name="Download video")).to_be_visible()
        expect(page.get_by_text("Where the lines came from")).to_be_visible()
        page.wait_for_load_state("networkidle")
        shot("finished")
        for summary in ("Shots and sources", "Preview and checks"):  # the script stays reachable after the video
            page.get_by_text(summary, exact=True).click()
        expect(page.get_by_role("button", name="Play preview")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "the page scrolls sideways"
        assert not errors, errors
        page.close()
    browser.close()

print("shot list checks passed")
