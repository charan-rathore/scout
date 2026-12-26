"""
Browser check of the voice journey with a scripted SpeechRecognition / speechSynthesis (no microphone needed).
It proves the wiring (mic -> transcript -> compiler -> research -> spoken reply), NOT recognition accuracy.

  docker compose up --build            # or: pnpm dev (then SCOUT_URL=http://localhost:5173)
  pip install playwright
  python3 scripts/e2e-voice.py [screenshot_dir]

Env: SCOUT_URL (default http://localhost:8080), CHROME_PATH (default: system Chrome, else Playwright's Chromium).
Expects replay mode (the default) so the spoken replies match.
"""
import os, sys, json, tempfile, platform
from playwright.sync_api import sync_playwright

T = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp(prefix="scout-e2e-")
_default_chrome = {"Darwin": "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "Linux": "/usr/bin/google-chrome"}.get(platform.system())
CHROME = os.environ.get("CHROME_PATH") or (_default_chrome if _default_chrome and os.path.exists(_default_chrome) else None)
BASE = os.environ.get("SCOUT_URL", "http://localhost:8080").rstrip("/")

MOCK = """
(() => {
  window.__said = [];
  class FakeRec {
    constructor(){ window.__rec = this; this.lang=''; }
    start(){ this.active = true; window.__starts = (window.__starts || 0) + 1; window.__lang = this.lang; this.onstart && this.onstart(); }
    stop(){ this.active = false; this.onend && this.onend(); }
    abort(){ this.active = false; this.onerror && this.onerror({error:'aborted'}); this.onend && this.onend(); }
    _emit(text, fin){ this.onresult && this.onresult({resultIndex:0, results:[{isFinal:fin, 0:{transcript:text}}]}); }
    _fail(code){ this.onerror && this.onerror({error:code}); this.onend && this.onend(); }
  }
  window.SpeechRecognition = FakeRec; window.webkitSpeechRecognition = FakeRec;
  Object.defineProperty(window, 'speechSynthesis', { configurable:true, value:{
    speak(u){ window.__said.push({text:u.text, lang:u.lang}); setTimeout(()=>u.onend&&u.onend(), 10); },
    cancel(){}, getVoices(){ return []; } }});
  window.SpeechSynthesisUtterance = class { constructor(t){ this.text=t; } };
})();
"""

# A scripted microphone for the server-speech path: a steady loud signal, so every clip counts as speech, no browser
# recogniser and no realtime relay, so captions come from rolling clips. /v1/ai/transcribe never leaves the page: each
# upload is recorded with whether its request was aborted, and stays unanswered until the test answers it.
RECORDER = """
(() => {
  delete window.SpeechRecognition; delete window.webkitSpeechRecognition; delete window.AudioWorkletNode;
  window.__recorders = 0; window.__clips = [];
  const track = { stop(){} };
  Object.defineProperty(navigator, 'mediaDevices', { configurable:true, value:{ getUserMedia(){ return Promise.resolve({ getTracks(){ return [track]; } }); } } });
  window.MediaRecorder = class {
    constructor(){ this.state = 'inactive'; this.mimeType = 'audio/webm'; window.__recorders++; }
    static isTypeSupported(){ return true; }
    start(){ this.state = 'recording'; }
    stop(){ if (this.state === 'inactive') return; this.state = 'inactive';
      setTimeout(() => { this.ondataavailable && this.ondataavailable({ data: new Blob(['speech']) }); this.onstop && this.onstop(); }, 0); }
  };
  window.AudioContext = class {
    createAnalyser(){ return { fftSize:1024, getByteTimeDomainData(b){ for (let i = 0; i < b.length; i++) b[i] = i % 2 ? 208 : 48; } }; }
    createMediaStreamSource(){ return { connect(){} }; } close(){ return Promise.resolve(); } };
  const realFetch = window.fetch.bind(window);
  window.fetch = (url, init) => {
    if (!String(url).includes('/v1/ai/transcribe')) return realFetch(url, init);
    const clip = { aborted: false }; window.__clips.push(clip);
    return new Promise((resolve, reject) => {
      const stop = () => { clip.aborted = true; reject(new DOMException('aborted', 'AbortError')); };
      window.__answer = (text) => resolve(new Response(JSON.stringify({ text, provider:'test', tier:'direct' }), { status:200, headers:{ 'content-type':'application/json' } }));
      if (init && init.signal) { if (init.signal.aborted) stop(); else init.signal.addEventListener('abort', stop); }
    });
  };
})();
"""

# These checks use the inline mic in the keyboard and results views.
MIC = ".ask .mic"

results = []
def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail and not ok else ""))

def spoken(said, since=0):
    """The reply as spoken. A reply is spoken sentence by sentence, so one turn
    produces several utterances and the last one is only the last sentence."""
    return " ".join(entry["text"] for entry in said[since:])

def wait_hist(page, n, timeout=20000):
    """Wait for the page to be on revision n without failing the run: the
    check below is what reports a missing revision."""
    try:
        page.get_by_role("button", name=f"Revision {n}", exact=True).wait_for(timeout=timeout)
    except Exception:
        pass

def revisions(page):
    """How many revisions History lists."""
    page.locator(".rp-tools button").nth(1).click()
    n = page.locator(".sheet .hist").count()
    page.get_by_role("button", name="Close", exact=True).click()
    return n

def say(page, text):
    page.get_by_role("button", name="Start speaking").click()
    page.wait_for_function("() => !!window.__rec")
    page.evaluate("t => window.__rec._emit(t, false)", text[: max(3, len(text)//2)])
    page.evaluate("t => window.__rec._emit(t, true)", text)
    page.evaluate("() => window.__rec.stop()")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, headless=True) if CHROME else p.chromium.launch(headless=True)
    errors = []

    # ---------- desktop, voice flow ----------
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    ctx.add_init_script(MOCK)
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"{BASE}/app")
    check("default language is Hindi", page.get_by_role("combobox", name="Speech language").input_value() == "hi-IN")
    page.get_by_role("button", name="Type instead").click()
    page.wait_for_selector(MIC)
    check("mic button is enabled when SpeechRecognition exists", not page.locator(MIC).evaluate("e => e.disabled"))

    # 1) create, spoken in Hindi (Devanagari). The sample capture gives "this ad" its context.
    page.get_by_role("button", name="The sample sunscreen ad").click()
    say(page, "ये ओपनिंग इंटरेस्टिंग है। इसी तरह के भारतीय सनस्क्रीन विज्ञापन खोजो और देखो कि ग्राहक व्हाइट कास्ट की शिकायत करते हैं या नहीं")
    page.wait_for_selector(".card, .find", timeout=20000)
    page.wait_for_function("() => window.__said.length >= 1", timeout=20000)
    said = page.evaluate("() => window.__said")
    reply = spoken(said)
    check("rev 1 created from Devanagari speech (cards appeared)", page.locator(".card, .find").count() > 0)
    check("rev 1 read aloud in Hindi", all(entry["lang"] == "hi-IN" for entry in said) and "रिसर्च तैयार" in reply, reply)
    check("replay data is labelled in the spoken reply", "सैंपल डेटा" in reply, reply)
    check("recognition used the selected language", page.evaluate("() => window.__lang") == "hi-IN")
    n1 = page.locator(".card, .find").count()

    # 2) change mind by voice
    n_said = len(said)
    say(page, "असल में पाँच सौ रुपये से कम वाले प्रोडक्ट दिखाओ, कस्टमर रिसर्च रहने दो")
    page.wait_for_function("n => window.__said.length > n", arg=n_said, timeout=20000)
    said = page.evaluate("() => window.__said")
    reply2 = spoken(said, n_said)
    check("rev 2 spoken: under ₹500 + keep customer research", "संशोधन 2 तैयार" in reply2, reply2)
    wait_hist(page, 2)
    listed = revisions(page)
    check("history shows two revisions", listed == 2, str(listed))
    diff = page.locator(".diff").inner_text() if page.locator(".diff").count() else ""
    check("customer research was kept (not re-searched)", ("Retained" in page.content() or "Kept" in page.content() or "kept" in diff.lower() or "retained" in diff.lower()), diff[:120])
    page.screenshot(path=f"{T}/desktop-rev2.png")

    # 3) restore by voice
    n_said = len(said)
    say(page, "पहले वाले पर वापस जाओ")
    page.wait_for_function("n => window.__said.length > n", arg=n_said, timeout=20000)
    wait_hist(page, 3)
    listed = revisions(page)
    check("restore by voice made revision 3", listed == 3, str(listed))

    # 4) English utterance after switching language (the language buttons sit behind "options" once a view is open)
    toggle = page.locator(".opts-toggle")
    if toggle.count() and toggle.get_attribute("aria-expanded") == "false":
        toggle.click()
    page.get_by_role("group", name="Speech language").get_by_role("button", name="English").click()
    n_said = len(page.evaluate("() => window.__said"))
    say(page, "only show things under 1.5k")
    page.wait_for_function("n => window.__said.length > n", arg=n_said, timeout=20000)
    said = page.evaluate("() => window.__said")
    check("English recognition lang is en-IN", page.evaluate("() => window.__lang") == "en-IN")
    reply4 = spoken(said, n_said)
    check("English reply is spoken in English", all(entry["lang"] == "en-IN" for entry in said[n_said:]) and "Revision 4 is ready" in reply4, reply4)

    # 5) clarification is spoken, not only shown
    page.get_by_role("button", name="Past searches").click()
    page.get_by_role("button", name="New search").click()
    prompt = page.get_by_role("button", name="Start voice research")
    check("New search really starts fresh (not undone by a late refresh)", prompt.is_visible() and page.locator(".card, .find").count() == 0)
    page.get_by_role("button", name="Type instead").click()
    page.get_by_role("button", name="Remove captured context").click()
    n_said = len(page.evaluate("() => window.__said"))
    say(page, "find more like this")
    # The reply is spoken a sentence at a time, so wait for the question itself, not just the first sentence.
    try:
        page.wait_for_function("n => window.__said.slice(n).some(x => /capture the ad first|category/i.test(x.text))", arg=n_said, timeout=20000)
    except Exception:
        pass
    heard = " ".join(x["text"] for x in page.evaluate("() => window.__said")[n_said:])
    check("clarifying question is read aloud", "capture the ad first" in heard.lower() or "category" in heard.lower(), heard)

    # 6) mic permission denied -> friendly message, typing still possible
    page.get_by_role("button", name="Start speaking").click()
    page.evaluate("() => window.__rec._fail('not-allowed')")
    page.wait_for_selector(".voice-note-error")
    check("blocked mic shows an actionable message", "blocked" in page.locator(".voice-note-error").inner_text().lower())
    check("textarea still usable after mic error", not page.locator("#ask").evaluate("e => e.disabled"))

    # listening state screenshot (desktop)
    page.get_by_role("button", name="Start speaking").click()
    page.evaluate("() => window.__rec._emit('ये ओपनिंग इंटरेस्टिंग', false)")
    check("listening state is announced (aria-pressed)", page.locator(MIC).get_attribute("aria-pressed") == "true")
    try:
        page.wait_for_function("() => document.querySelector('#ask').value.includes('इंटरेस्टिंग')", timeout=3000)
        ok_interim = True
    except Exception:
        ok_interim = False
    check("interim transcript streams into the field", ok_interim, page.locator("#ask").input_value())
    page.screenshot(path=f"{T}/desktop-listening.png")
    real = [e for e in errors if "422" not in e]  # 422 = the API's deliberate "clarification needed" answer
    check("no console errors during the voice flow (422 clarifications aside)", not real, "; ".join(real)[:300])
    ctx.close()

    # ---------- mobile ----------
    mctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True)
    mctx.add_init_script(MOCK)
    m = mctx.new_page()
    m.goto(f"{BASE}/app")
    m.get_by_role("button", name="Type instead").click()
    m.wait_for_selector(MIC)
    m.get_by_role("button", name="Start speaking").click()
    m.evaluate("() => window.__rec._emit('ये ओपनिंग इंटरेस्टिंग है', false)")
    m.screenshot(path=f"{T}/mobile-listening.png")
    w = m.evaluate("() => [document.documentElement.scrollWidth, innerWidth]")
    check("no horizontal overflow at 390px", w[0] <= w[1], str(w))
    m.reload()
    m.get_by_role("button", name="Type instead").click()
    m.get_by_role("button", name="Start speaking").click()
    m.evaluate("() => window.__rec._fail('no-speech')")
    error = m.locator(".voice-note-error")
    error.wait_for()
    check("mic feedback fits and typing still works at 390px", error.evaluate(
        "e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }"
    ) and m.locator("#ask").is_enabled())
    m.screenshot(path=f"{T}/mobile-mic-feedback.png")
    mctx.close()

    # ---------- phone: a call takes the whole screen ----------
    cctx = b.new_context(viewport={"width": 390, "height": 844})
    cctx.add_init_script(MOCK + "navigator.mediaDevices.getUserMedia = async () => new MediaStream();")
    c = cctx.new_page()
    c.route("**/v1/ai/capabilities", lambda route: route.fulfill(json={"transcribe": "off", "speak": "off", "understand": "off", "label": "test", "realtime": "on"}))
    c.route("**/v1/ai/realtime", lambda route: None)  # never answered: the call stays on "connecting", with no provider
    c.goto(f"{BASE}/app")
    bar = c.get_by_role("navigation", name="Workspace", exact=True)
    def call_hides_bar(start, name):
        start.click()
        c.locator(".ws.is-voice-session").wait_for()
        check(f"{name}: the call starts and the tab bar is gone", bar.count() == 0)
        c.get_by_role("button", name="End call").click()
        bar.wait_for()
    call_hides_bar(bar.get_by_role("button", name="Tap Scout"), "Tap Scout tab")
    c.get_by_role("button", name="Type instead").click()
    c.locator("#ask").fill("Find similar Indian sunscreen ads and check complaints about white cast.")
    c.get_by_role("button", name="Investigate").click()
    c.wait_for_selector(".card, .find", timeout=20000)
    call_hides_bar(bar.get_by_role("button", name="Scout", exact=True), "Scout disc beside a result")
    c.unroute_all(behavior="ignoreErrors")
    cctx.close()

    # ---------- unsupported browser ----------
    uctx = b.new_context(viewport={"width": 1100, "height": 800})
    u = uctx.new_page()
    # Truly unsupported: no browser recogniser and no MediaRecorder to fall back on.
    # Voice now works in a browser that only lacks the recogniser, so removing that
    # alone no longer produces the explanation; the recorder-only case is covered
    # by the mobile flow above, which drives window.__rec.
    u.add_init_script(
        "delete window.SpeechRecognition; delete window.webkitSpeechRecognition;"
        "delete window.MediaRecorder;"
        "Object.defineProperty(navigator, 'mediaDevices', { get: () => undefined, configurable: true });"
    )
    u.goto(f"{BASE}/app")
    u.get_by_text("Voice input is unavailable in this browser.").wait_for()
    check("unsupported browser: mic disabled with explanation", u.get_by_role("button", name="Start voice research").is_disabled())
    u.get_by_role("button", name="Type instead").click()
    check("unsupported browser: typing works", not u.locator("#ask").evaluate("e => e.disabled"))
    uctx.close()

    # ---------- VOICE-RT: a server without live voice ----------
    # Talk to Scout is a live call when the API says `realtime: on`; without it the button opens the chat box and its mic.
    fctx = b.new_context(viewport={"width": 1440, "height": 900})
    fctx.add_init_script(MOCK)
    f = fctx.new_page()
    f.route("**/v1/ai/capabilities", lambda route: route.fulfill(json={"transcribe": "off", "speak": "off", "understand": "off", "label": "test", "realtime": "off"}))
    f.goto(f"{BASE}/app")
    f.get_by_role("button", name="Start voice research").click()
    f.wait_for_selector("#ask", state="visible", timeout=5000)
    check("without live voice, Talk to Scout opens the chat box and says why",
          f.get_by_text("Live voice isn't available right now").count() > 0 and f.locator(".ws.is-voice-session").count() == 0)
    fctx.close()

    # ---------- SCOUT-006: caption clips stop with the turn ----------
    rctx = b.new_context(viewport={"width": 1440, "height": 900})
    rctx.add_init_script(MOCK + RECORDER)
    r = rctx.new_page()
    r.route("**/v1/ai/capabilities", lambda route: route.fulfill(json={"transcribe": "direct", "speak": "off", "understand": "off", "label": "test"}))
    def clips(): return r.evaluate("() => window.__clips.map(c => c.aborted)")
    def recording(button):
        """Open the mic and wait until the turn's recorder and its first caption clip are both running and have heard speech."""
        made = r.evaluate("() => window.__recorders")
        r.get_by_role("button", name=button, exact=True).click()
        r.wait_for_function("n => window.__recorders >= n + 2", arg=made, timeout=5000)
        r.wait_for_timeout(700)
    r.goto(f"{BASE}/app")
    r.evaluate("() => { window.__clips = []; }")
    r.get_by_role("button", name="Type instead").click()
    recording("Start speaking")
    r.get_by_role("button", name="Stop listening", exact=True).click()
    r.wait_for_function("() => window.__clips.length >= 1", timeout=5000)
    r.wait_for_timeout(500)
    check("recorder: a turn the owner finishes sends its full clip once, and no caption clip after the stop", clips() == [False], str(clips()))
    r.evaluate("() => window.__answer('')")
    rctx.close()
    b.close()

failed = [r for r in results if not r[1]]
print(f"\n{len(results)-len(failed)}/{len(results)} checks passed. Screenshots in {T}")
sys.exit(1 if failed else 0)
