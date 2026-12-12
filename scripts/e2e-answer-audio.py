"""Local replay only. Simulate delayed audio, buffering, interruption and a failed retry."""
import os
from playwright.sync_api import sync_playwright, expect

base = "http://127.0.0.1:5273"
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
    for width, height in [(390, 844), (1440, 900)]:
        page = browser.new_page(viewport=dict(width=width, height=height), reduced_motion="reduce")
        assert page.request.get(base + "/v1/health").json()["mode"] == "replay"
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base + "/") else r.abort())
        calls = []
        page.route("**/v1/ai/speak", lambda r: calls.append(r))
        page.add_init_script("""window.Audio = class {
          play(){ window.clip = this; return Promise.resolve() }
          pause(){ window.pausedClip = true }
        };
        Object.defineProperty(window,'speechSynthesis',{value:undefined, configurable:true});
        delete window.speechSynthesis;
        Object.defineProperty(window,'SpeechSynthesisUtterance',{value:undefined});""")
        page.goto(base)
        field = page.locator(".hero-ask input").first
        field.fill("Masala & Co. Café, Indiranagar, Bengaluru")
        field.press("Enter")
        button = page.locator(".sc-says-btn")
        expect(button).to_be_visible(timeout=20000)
        page.wait_for_timeout(1800)
        assert not calls
        button.click()
        page.wait_for_timeout(500)
        assert 1 <= len(calls) <= 2
        speaking = page.locator(".sc-says.is-speaking")
        expect(speaking).to_have_count(0)
        calls[0].fulfill(body="fake")
        page.wait_for_function("!!window.clip")
        page.evaluate("clip.onplaying()")
        expect(speaking).to_have_count(1)
        page.evaluate("clip.onwaiting()")
        expect(speaking).to_have_count(0)
        page.evaluate("clip.onplaying()")
        button.click()
        assert page.evaluate("pausedClip && !clip.onplaying && !clip.onended")
        expect(speaking).to_have_count(0)
        for route in calls[1:]:
            route.fulfill(body="late")
        page.unroute("**/v1/ai/speak")
        page.route("**/v1/ai/speak", lambda r: r.fulfill(status=503))
        button.click()
        expect(button).to_have_attribute("aria-pressed", "false")
        print(width, "replay speech checks passed")
        page.close()
    browser.close()
