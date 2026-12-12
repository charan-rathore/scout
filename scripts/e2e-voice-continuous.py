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
    _fail(code){ this.onerror && this.onerror({error:code}); this.onend && this.onend(); }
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
    keyboard = page.get_by_role("button", name="Chat with Scout")
    if keyboard.is_visible():
        keyboard.click()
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

    # Chrome's real silence signal is an error event ("no-speech"), then end. It is a quiet turn: one retry, then stop with a notice.
    page.reload(); page.wait_for_selector(".voice-orb, .mic")
    open_opts(page).check()
    page.get_by_role("button", name="Start speaking").click()
    page.evaluate("() => { window.__rec._emit('sweet shop diwali box', true); window.__rec.stop(); }")
    page.wait_for_function("() => window.__said.length >= 1", timeout=20000)
    page.wait_for_function("() => window.__starts >= 2", timeout=15000)
    page.evaluate("() => window.__rec._fail('no-speech')")           # silent turn 1
    page.wait_for_function("() => window.__starts >= 3", timeout=5000)
    check("no-speech error is a quiet turn: the mic reopens once", True)
    page.evaluate("() => window.__rec._fail('no-speech')")           # silent turn 2
    page.wait_for_timeout(1500)
    n = starts(page)
    check("second no-speech ends it with a notice", page.get_by_text("Tap the mic to keep going").count() > 0 and n == 3, str(n))

    # A real failure (blocked mic) ends at once and never reopens.
    page.reload(); page.wait_for_selector(".voice-orb, .mic")
    open_opts(page).check()
    page.get_by_role("button", name="Start speaking").click()
    page.evaluate("() => window.__rec._fail('not-allowed')")
    page.wait_for_timeout(1500)
    check("not-allowed ends the conversation, no reopening", starts(page) == 1, str(starts(page)))
    page.get_by_role("button", name="Start speaking").click()
    page.evaluate("() => window.__rec._fail('aborted')")
    page.wait_for_timeout(500)
    check("aborted is silent, not an error banner", page.locator(".voice-note-error").count() == 0 or "blocked" not in page.locator(".voice-note-error").inner_text().lower())

    # --- server speech path with a scripted mic: cancel during the permission prompt, and a recorder that throws.
    ctx2 = b.new_context(viewport={"width": 1440, "height": 900})
    ctx2.add_init_script(MOCK + """
    (() => {
      window.__gum = 0; window.__stopped = 0; window.__recThrow = false; window.__gumResolvers = [];
      const track = { stop(){ window.__stopped++; } };
      Object.defineProperty(navigator, 'mediaDevices', { configurable:true, value:{ getUserMedia(){ window.__gum++; return new Promise(r => window.__gumResolvers.push(() => r({ getTracks(){ return [track]; } }))); } } });
      window.MediaRecorder = class { constructor(){ if (window.__recThrow) throw new DOMException('mime', 'NotSupportedError'); this.state='inactive'; }
        static isTypeSupported(){ return true; } start(){ this.state='recording'; } stop(){ this.state='inactive'; this.onstop && this.onstop(); } };
      window.AudioContext = class { createAnalyser(){ return { fftSize:1024, getByteTimeDomainData(b){ b.fill(128); } }; }
        createMediaStreamSource(){ return { connect(){} }; } close(){ return Promise.resolve(); } };
    })();
    """)
    p2 = ctx2.new_page()
    p2.route("**/v1/ai/capabilities", lambda r: r.fulfill(json={"transcribe": "direct", "speak": "off", "understand": "off", "label": "test"}))
    p2.goto(f"{BASE}/app"); p2.wait_for_selector(".voice-orb, .mic")
    p2.get_by_role("button", name="Chat with Scout").click()
    p2.get_by_role("button", name="Start speaking").click()
    p2.wait_for_function("() => window.__gum === 1")
    check("pending: the button turns into Stop while the permission prompt is open", p2.get_by_role("button", name="Stop listening").count() == 1)
    p2.get_by_role("button", name="Stop listening").click()
    p2.evaluate("() => window.__gumResolvers[0]()")                    # the user grants it after cancelling
    p2.wait_for_function("() => window.__stopped === 1", timeout=3000)
    check("cancelled during permission: the granted stream is released", p2.evaluate("() => window.__stopped") == 1)
    check("cancelled during permission: not recording", p2.get_by_role("button", name="Start speaking").count() == 1)
    p2.evaluate("() => { window.__recThrow = true; }")
    p2.get_by_role("button", name="Start speaking").click()
    p2.wait_for_function("() => window.__gum === 2")
    p2.evaluate("() => window.__gumResolvers[1]()")
    p2.wait_for_function("() => window.__stopped === 2", timeout=3000)
    p2.wait_for_selector(".voice-note-error", timeout=3000)
    check("recorder that throws: stream released and an error is shown", p2.evaluate("() => window.__stopped") == 2 and p2.locator(".voice-note-error").count() == 1)
    p2.evaluate("() => { window.__recThrow = false; }")
    p2.get_by_role("button", name="Start speaking").click()
    p2.wait_for_function("() => window.__gum === 3", timeout=3000)
    check("recorder that throws: the next tap still works (guard released)", p2.evaluate("() => window.__gum") == 3)
    # A second tap while a cancelled permission request settles must leave the entry usable.
    p2.reload()
    p2.get_by_role("button", name="Start voice research").click()
    p2.wait_for_function("() => window.__gum === 1")
    p2.get_by_role("button", name="End voice").click()
    p2.get_by_role("button", name="Start voice research").click()
    check("orb: a busy microphone does not leave an empty session open", p2.get_by_role("button", name="Start voice research").is_visible())
    p2.evaluate("() => window.__gumResolvers[0]()")
    p2.wait_for_function("() => window.__stopped === 1")
    p2.get_by_role("button", name="Start voice research").click()
    p2.wait_for_function("() => window.__gum === 2")
    check("orb: microphone can restart after the cancelled request settles", True)
    ctx2.close()
    # The full-screen voice session asks a clarification, reopens, and lands on the research after the findings were spoken.
    voice_ctx = b.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    voice_ctx.add_init_script(MOCK + """
    window.speechSynthesis.speak = (u) => { window.__said.push(u.text); window.__reply = u; };
    """)
    voice_page = voice_ctx.new_page()
    voice_page.goto(f"{BASE}/app")
    voice_page.get_by_role("button", name="Start voice research").click()
    voice_page.wait_for_selector('.scout-voice-orb[data-phase="listening"]')
    voice_page.evaluate("() => { window.__rec._emit('find more like this', true); window.__rec.stop(); }")
    voice_page.wait_for_function("() => window.__said.length === 1")
    check("orb: the mic is closed during clarification", starts(voice_page) == 1)
    voice_page.evaluate("() => window.__reply.onend()")
    voice_page.wait_for_function("() => window.__starts === 2")
    voice_page.evaluate("() => { window.__rec._emit('sunscreen ads for India and customer reviews', true); window.__rec.stop(); }")
    voice_page.wait_for_function("() => window.__said.length === 2")
    check("orb: the summary is spoken before the voice screen closes", voice_page.url == f"{BASE}/app" and starts(voice_page) == 2)
    check("orb: the summary ends with the storyboard offer", "Create storyboard" in voice_page.evaluate("() => window.__said[1]"))
    voice_page.evaluate("() => window.__reply.onend()")
    voice_page.get_by_role("link", name="Create storyboard").wait_for()
    check("orb: lands on the research with the storyboard one tap away", voice_page.url == f"{BASE}/app" and voice_page.get_by_role("region", name="Turn this research into a reel").is_visible())
    voice_page.get_by_role("link", name="Create storyboard").click()
    voice_page.wait_for_url("**/app/storyboard?investigation=*&revision=1")
    voice_page.goto(f"{BASE}/app")
    voice_page.get_by_role("button", name="Start voice research").click()
    voice_page.evaluate("() => { window.__rec._emit('sunscreen ads for India', true); window.__rec.stop(); }")
    voice_page.wait_for_function("() => window.__said.length === 1")
    voice_page.evaluate("() => window.__reply.onerror()")
    voice_page.get_by_role("link", name="Create storyboard").wait_for()
    check("orb: audio failure keeps the research and its manual storyboard link", voice_page.url == f"{BASE}/app")
    voice_ctx.close()

    check("no page errors", not errors, "; ".join(errors)[:300])
    ctx.close(); b.close()

print(f"{sum(results)}/{len(results)} checks passed")
sys.exit(0 if all(results) else 1)
