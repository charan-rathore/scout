"""Local replay only. A typed search stays quiet until the owner asks Scout to speak.

Ported from the VF-PLAY branch, narrowed. The branch's script also drove
buffering, interruption and a failed retry, and those assertions read the
branch's `audible` state, which belongs to the session loop main removed. What
is kept here is the part that measures a behaviour main still has: typing a
lookup must not spend a speech call, and pressing the button must.

Run against a replay stack:
  PORT=8787 pnpm --filter @scout/api dev &
  pnpm --filter @scout/web dev &
  SCOUT_BASE=http://localhost:5173 CHROME_PATH=/usr/bin/google-chrome python3 scripts/e2e-answer-audio.py
"""
import os
from playwright.sync_api import sync_playwright, expect

base = os.getenv("SCOUT_BASE", "http://127.0.0.1:5273")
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
        assert not calls, f"typed search called /v1/ai/speak {len(calls)} time(s)"
        button.click()
        page.wait_for_timeout(800)
        assert 1 <= len(calls) <= 2, f"pressing the button made {len(calls)} speech call(s)"
        print(width, "typed search stayed quiet; the button asked for speech")
        page.close()
    browser.close()
