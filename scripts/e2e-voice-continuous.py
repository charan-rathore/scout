"""
Browser check of "Keep talking" (continuous voice turns) with a scripted SpeechRecognition / speechSynthesis.
Proves: the mic reopens only after the reply was spoken, stops on silence and on the owner's tap, and never opens without a tap.
Not recognition accuracy.

  SCOUT_URL=http://localhost:8080 python3 scripts/e2e-voice-continuous.py   # replay mode
"""
import os, sys, platform
from playwright.sync_api import sync_playwright

BASE = os.environ.get("SCOUT_URL", "http://localhost:8080").rstrip("/")
_default_chrome = {"Darwin": "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "Linux": "/usr/bin/google-chrome"}.get(platform.system())
CHROME = os.environ.get("CHROME_PATH") or (_default_chrome if _default_chrome and os.path.exists(_default_chrome) else None)

MOCK = """
(() => {
  window.__starts = 0; window.__said = []; window.__log = [];
  class FakeRec {
    constructor(){ window.__rec = this; }
    start(){ window.__starts++; window.__log.push('start'); this.onstart && this.onstart(); }
    stop(){ window.__log.push('stop'); this.onend && this.onend(); }
    abort(){ this.onend && this.onend(); }
    _emit(text, fin){ this.onresult && this.onresult({resultIndex:0, results:[{isFinal:fin, 0:{transcript:text}}]}); }
  }
  window.SpeechRecognition = FakeRec; window.webkitSpeechRecognition = FakeRec;
  Object.defineProperty(window, 'speechSynthesis', { configurable:true, value:{
    speak(u){ window.__log.push('speak'); window.__said.push(u.text); setTimeout(()=>{ window.__log.push('spoken'); u.onend&&u.onend(); }, 600); },
    cancel(){}, getVoices(){ return []; } }});
  window.SpeechSynthesisUtterance = class { constructor(t){ this.text=t; } };
})();
"""
results = []
def check(name, ok, detail=""):
    results.append(bool(ok))
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail and not ok else ""))

def open_opts(page):
    box = page.get_by_label("Keep talking")
    if box.count() and box.first.is_visible():
        return box
    toggle = page.locator(".opts-toggle")
    if toggle.count() and toggle.get_attribute("aria-expanded") == "false":
        toggle.click()
    elif page.get_by_text("Voice options").count():
        page.get_by_text("Voice options").first.click()
    return page.get_by_label("Keep talking")

def starts(page): return page.evaluate("() => window.__starts")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, headless=True) if CHROME else p.chromium.launch(headless=True)
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    ctx.add_init_script(MOCK)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"{BASE}/app")
    page.wait_for_selector(".voice-orb, .mic")
    box = open_opts(page)
    check("Keep talking is off by default", not box.is_checked())

    # Off: one tap, one turn, the mic does not reopen by itself.
    page.get_by_role("button", name="Start speaking").click()
    page.wait_for_function("() => !!window.__rec")
    page.evaluate("() => { window.__rec._emit('sunscreen ads for india', true); window.__rec.stop(); }")
    page.wait_for_function("() => window.__said.length >= 1", timeout=20000)
    page.wait_for_timeout(2500)
    check("off: the mic stays closed after the reply", starts(page) == 1, str(starts(page)))

    # On: the owner's tap starts it, the reply is spoken, then the mic reopens by itself.
    box = open_opts(page)
    box.check()
    base = starts(page)
    n_said = page.evaluate("() => window.__said.length")
    page.get_by_role("button", name="Start speaking").click()
    page.evaluate("() => { window.__rec._emit('only under 500 rupees', true); window.__rec.stop(); }")
    page.wait_for_function("n => window.__said.length > n", arg=n_said, timeout=20000)
    page.wait_for_function("b => window.__starts >= b + 2", arg=base, timeout=15000)
    log = page.evaluate("() => window.__log")
    last_spoken = max(i for i, e in enumerate(log) if e == "spoken")
    reopen = [i for i, e in enumerate(log) if e == "start" and i > last_spoken - 1]
    check("on: the mic reopened after the reply, not during it", bool(reopen) and reopen[-1] > last_spoken, str(log))

    # Silence twice ends it with a notice and no further reopening.
    page.evaluate("() => window.__rec.stop()")  # quiet turn 1 -> reopens
    page.wait_for_function("() => window.__log.filter(e => e === 'start').length >= 1", timeout=5000)
    s_before = starts(page)
    page.wait_for_timeout(800)
    page.evaluate("() => window.__rec.stop()")  # quiet turn 2 -> ends
    page.wait_for_timeout(1500)
    check("silence ends the conversation with a notice", page.get_by_text("Tap the mic to keep going").count() > 0)
    s_after = starts(page)
    page.wait_for_timeout(1500)
    check("no reopening after it ended", starts(page) == s_after, f"{s_after}->{starts(page)}")

    # Owner tap while listening ends it for good.
    page.get_by_role("button", name="Start speaking").click()
    page.get_by_role("button", name="Stop listening").click()
    s = starts(page)
    page.wait_for_timeout(2000)
    check("the owner's stop tap is final", starts(page) == s, f"{s}->{starts(page)}")
    check("no page errors", not errors, "; ".join(errors)[:300])
    ctx.close(); b.close()

print(f"{sum(results)}/{len(results)} checks passed")
sys.exit(0 if all(results) else 1)
