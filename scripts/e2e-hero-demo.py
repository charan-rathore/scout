"""The landing page's demo and hero, in a real browser with a controlled clock. No provider is called.

    python3 scripts/e2e-hero-demo.py <base-url> <screenshot-dir>

Checks: the demo waits until 60% of it is in view, plays its six beats once and holds; hover, a held finger and
keyboard focus pause it and resume where it stopped; reduced motion shows the finished reel and never plays; every beat
is the same size; layout shift stays under 0.01; no horizontal scroll; readable contrast on the pink panel; 44 px
targets; Hindi is not clipped; "Talk to Scout" is on the first phone screen.
"""
import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

base, shots = sys.argv[1].rstrip("/"), Path(sys.argv[2])
shots.mkdir(parents=True, exist_ok=True)
SIZES = [(1440, 900), (390, 844), (360, 640)]
# playing time at which to look, per beat: comfortably inside each one
LOOK = [700, 2600, 4800, 6900, 9200, 11200]

SHIFTS = """new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.cls = (window.cls || 0) + e.value; })
  .observe({type: 'layout-shift', buffered: true});"""

# Lowest contrast of any visible text in the panel against what is painted behind it.
CONTRAST = """panel => {
  const rgba = s => { const n = s.match(/[\\d.]+/g).map(Number); const k = s.startsWith('color(') ? 255 : 1; return [n[0]*k, n[1]*k, n[2]*k, n.length > 3 ? n[3] : 1]; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126*f(c[0]) + 0.7152*f(c[1]) + 0.0722*f(c[2]); };
  const behind = el => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] >= 1) break; }
    return layers.reverse().reduce((under, c) => [0,1,2].map(i => c[i]*c[3] + under[i]*(1-c[3])), [255,255,255]); };
  let worst = [99, ''];
  for (const el of panel.querySelectorAll('.hd-view *')) {
    const text = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
    const style = getComputedStyle(el);
    if (!text || style.visibility === 'hidden' || el.closest('.hd-reel li:not(.is-on), .hd-card:not(.is-on)')) continue;
    const a = lum(rgba(style.color)), b = lum(behind(el));
    const ratio = (Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05);
    if (ratio < worst[0]) worst = [ratio, text];
  }
  return worst;
}"""


def open_page(browser, width, height, motion="no-preference"):
    page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion=motion)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/v1/near-me", lambda route: route.fulfill(json={"city": None, "roads": [], "shops": []}))
    page.add_init_script(SHIFTS)
    # Paused from the start: the demo moves only when this script says so.
    page.clock.install(time=0)
    page.clock.pause_at(1000)
    page.goto(base)
    page.locator(".hd").wait_for()
    page.evaluate("document.fonts.ready")
    return page, errors


def show_demo(page):
    page.locator(".hd").evaluate("e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 80)")
    page.wait_for_timeout(300)  # the observer is real time, not the page clock


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))

    for width, height in SIZES:
        page, errors = open_page(browser, width, height)
        demo = page.locator(".hd")
        talk = page.get_by_role("button", name="Talk to Scout")
        box = talk.bounding_box()
        assert box and box["y"] + box["height"] <= height, ("Talk to Scout is below the first screen", width, box)
        assert page.locator(".move-primary .move-input").bounding_box()["y"] > box["y"], "the lookup sits under the action"
        page.screenshot(path=shots / f"first-{width}.png")

        if width < 1000:  # below the fold on a phone: the clock must not have started
            page.clock.run_for(5000)
            expect(demo).to_have_attribute("data-beat", "1")
            assert page.locator(".hd-said .hd-unsaid").text_content().startswith("Yeh opening"), "typed while out of view"
        show_demo(page)
        page.mouse.move(0, 0)

        sizes, played = [], 0
        for beat, at in enumerate(LOOK, start=1):
            page.clock.run_for(at - played)
            played = at
            expect(demo).to_have_attribute("data-beat", str(beat))
            page.wait_for_timeout(350)  # let the cross-fade finish before looking
            sizes.append(demo.evaluate("e => [e.offsetWidth, e.offsetHeight, e.scrollHeight - e.clientHeight, document.documentElement.scrollHeight]"))
            ratio, text = demo.evaluate(CONTRAST)
            assert ratio >= 4.5, ("low contrast", width, beat, round(ratio, 2), text)
            demo.screenshot(path=shots / f"beat-{beat}-{width}.png")
            # the screenshot scrolls the panel under the idle pointer, which is a hover: scroll back and move off it
            show_demo(page)
            page.mouse.move(2, 2)
            page.mouse.move(1, 1)
        assert len({tuple(s) for s in sizes}) == 1 and sizes[0][2] <= 0, ("the panel changed size or clipped", width, sizes)

        page.clock.run_for(60_000)  # it holds: no loop
        expect(demo).to_have_attribute("data-beat", "6")
        expect(demo.get_by_text("Your price", exact=True)).to_be_visible()
        expect(demo.get_by_text("Illustration", exact=True)).to_be_visible()
        shift = page.evaluate("window.cls || 0")
        assert shift < 0.01, ("layout shift", width, shift)
        assert page.evaluate("document.documentElement.scrollWidth") == width, ("horizontal scroll", width)

        small = page.evaluate("""() => [...document.querySelectorAll('.ha-bird, .ha-go, .ha-here, .ha-next, .shop-example, .say a, .fold-head, .inside-link, .closing .btn')]
            .filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map(e => [e.className, e.getBoundingClientRect().height])""")
        assert not small, ("targets under 44 px", width, small)
        clipped = page.evaluate("""() => [...document.querySelectorAll('.say [lang=hi], .who [lang=hi]')]
            .filter(e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)""")
        assert not clipped, ("Devanagari clipped", width, clipped)
        page.screenshot(path=shots / f"full-{width}.png", full_page=True)
        print(width, "six beats, hold, size", sizes[0][:2], "layout shift", round(shift, 4))
        assert not errors, errors
        page.close()

    # Pause and resume: a mouse resting on it, a finger held on it, keyboard focus. Time left in a beat is kept.
    for width, height, how in [(1440, 900, "hover"), (390, 844, "touch"), (1440, 900, "focus")]:
        page, errors = open_page(browser, width, height)
        demo = page.locator(".hd")
        show_demo(page)
        page.mouse.move(0, 0)
        page.clock.run_for(2600)  # one second into beat 2, which ends at 3.8 s
        expect(demo).to_have_attribute("data-beat", "2")
        if how == "hover":
            demo.hover()
        elif how == "touch":
            demo.dispatch_event("pointerdown", {"pointerType": "touch"})
        else:
            page.locator(".closing .btn").evaluate("e => e.focus({preventScroll: true})")
            demo.evaluate("e => { window.scrolledTo = scrollY }")
            page.keyboard.press("Shift+Tab")
            demo.focus()
        expect(demo.get_by_text("Paused", exact=True)).to_be_visible()
        if how == "focus":
            show_demo(page)
        page.clock.run_for(20_000)
        expect(demo).to_have_attribute("data-beat", "2")
        if how == "hover":
            page.mouse.move(0, 0)
        elif how == "touch":
            demo.dispatch_event("pointerup", {"pointerType": "touch"})
        else:
            demo.evaluate("e => e.blur()")
        expect(demo.get_by_text("Paused", exact=True)).to_have_count(0)
        page.clock.run_for(900)
        expect(demo).to_have_attribute("data-beat", "2")
        page.clock.run_for(600)  # 2.6 + 0.9 + 0.6 = 4.1 s of playing
        expect(demo).to_have_attribute("data-beat", "3")
        assert not errors, errors
        print(how, "pauses and resumes where it stopped")
        page.close()

    for width, height in SIZES:
        page, errors = open_page(browser, width, height, "reduce")
        demo = page.locator(".hd")
        expect(demo).to_have_attribute("data-beat", "6")
        show_demo(page)
        page.clock.run_for(20_000)
        demo.hover()
        expect(demo).to_have_attribute("data-beat", "6")
        expect(demo.get_by_text("Paused", exact=True)).to_have_count(0)
        assert demo.get_attribute("tabindex") is None
        expect(demo).to_have_attribute("aria-describedby", "hd-text")
        for line in ["Illustration with an invented shop", "Asli haath ka block", "your price"]:
            expect(page.locator("#hd-text")).to_contain_text(line)
        page.wait_for_timeout(350)
        demo.screenshot(path=shots / f"reduced-{width}.png")
        print(width, "reduced motion shows the finished reel")
        assert not errors, errors
        page.close()
    browser.close()
