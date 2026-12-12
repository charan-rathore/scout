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
    """Wait for the history to reach n revisions without failing the run: the
    check below is what reports a missing revision."""
    try:
        page.wait_for_function("n => document.querySelectorAll('.hist').length >= n", arg=n, timeout=timeout)
    except Exception:
        pass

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
    page.get_by_role("button", name="Chat with Scout").click()
    page.wait_for_selector(MIC)
    check("mic button is enabled when SpeechRecognition exists", not page.locator(MIC).evaluate("e => e.disabled"))

    # 1) create, spoken in Hindi (Devanagari). The sample capture gives "this ad" its context.
    page.get_by_role("button", name="The sample sunscreen ad").click()
    say(page, "ये ओपनिंग इंटरेस्टिंग है। इसी तरह के भारतीय सनस्क्रीन विज्ञापन खोजो और देखो कि ग्राहक व्हाइट कास्ट की शिकायत करते हैं या नहीं")
    page.wait_for_selector(".card", timeout=20000)
    page.wait_for_function("() => window.__said.length >= 1", timeout=20000)
    said = page.evaluate("() => window.__said")
    reply = spoken(said)
    check("rev 1 created from Devanagari speech (cards appeared)", page.locator(".card").count() > 0)
    check("rev 1 read aloud in Hindi", all(entry["lang"] == "hi-IN" for entry in said) and "संशोधन 1 तैयार" in reply, reply)
    check("replay data is labelled in the spoken reply", "सैंपल डेटा" in reply, reply)
    check("recognition used the selected language", page.evaluate("() => window.__lang") == "hi-IN")
    n1 = page.locator(".card").count()

    # 2) change mind by voice
    n_said = len(said)
    say(page, "असल में पाँच सौ रुपये से कम वाले प्रोडक्ट दिखाओ, कस्टमर रिसर्च रहने दो")
    page.wait_for_function("n => window.__said.length > n", arg=n_said, timeout=20000)
    said = page.evaluate("() => window.__said")
    reply2 = spoken(said, n_said)
    check("rev 2 spoken: under ₹500 + keep customer research", "संशोधन 2 तैयार" in reply2, reply2)
    check("history shows two revisions", page.locator(".hist").count() == 2, str(page.locator(".hist").count()))
    diff = page.locator(".diff").inner_text() if page.locator(".diff").count() else ""
    check("customer research was kept (not re-searched)", ("Retained" in page.content() or "Kept" in page.content() or "kept" in diff.lower() or "retained" in diff.lower()), diff[:120])
    page.screenshot(path=f"{T}/desktop-rev2.png")

    # 3) restore by voice
    n_said = len(said)
    say(page, "पहले वाले पर वापस जाओ")
    page.wait_for_function("n => window.__said.length > n", arg=n_said, timeout=20000)
    wait_hist(page, 3)
    check("restore by voice made revision 3", page.locator(".hist").count() == 3, str(page.locator(".hist").count()))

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
    page.get_by_role("button", name="New investigation").click()
    prompt = page.get_by_role("button", name="Start voice research")
    check("New investigation really starts fresh (not undone by a late refresh)", prompt.is_visible() and page.locator(".card").count() == 0)
    page.get_by_role("button", name="Chat with Scout").click()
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
    m.get_by_role("button", name="Chat with Scout").click()
    m.wait_for_selector(MIC)
    m.get_by_role("button", name="Start speaking").click()
    m.evaluate("() => window.__rec._emit('ये ओपनिंग इंटरेस्टिंग है', false)")
    m.screenshot(path=f"{T}/mobile-listening.png")
    w = m.evaluate("() => [document.documentElement.scrollWidth, innerWidth]")
    check("no horizontal overflow at 390px", w[0] <= w[1], str(w))
    m.reload()
    m.get_by_role("button", name="Chat with Scout").click()
    m.get_by_role("button", name="Start speaking").click()
    m.evaluate("() => window.__rec._fail('no-speech')")
    error = m.locator(".voice-note-error")
    error.wait_for()
    check("mic feedback fits and typing still works at 390px", error.evaluate(
        "e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }"
    ) and m.locator("#ask").is_enabled())
    m.screenshot(path=f"{T}/mobile-mic-feedback.png")
    mctx.close()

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
    u.get_by_role("button", name="Chat with Scout").click()
    check("unsupported browser: typing works", not u.locator("#ask").evaluate("e => e.disabled"))
    uctx.close()

    # ---------- SCOUT-005: a readback nobody answered cannot be approved later ----------
    # Every request to start or change research is recorded and refused here, so this part starts no research at all.
    ASK = "Find sunscreen ads about white cast in India"
    cctx = b.new_context(viewport={"width": 390, "height": 844})
    cctx.add_init_script(MOCK)
    c = cctx.new_page()
    posts = []
    def refuse(route):
        if route.request.method != "POST":
            return route.continue_()
        posts.append(json.loads(route.request.post_data or "{}").get("text"))
        route.fulfill(status=500, content_type="application/json", body=json.dumps({"error": {"code": "internal", "message": "Refused by the test."}}))
    c.route(lambda url: "/v1/investigations" in url, refuse)
    def starts(): return c.evaluate("() => window.__starts || 0")
    def speak(text, opened):
        """One finished turn on the mic that opened after `opened` starts."""
        c.wait_for_function("n => (window.__starts || 0) > n && window.__rec?.active", arg=opened, timeout=10000)
        turn = starts()
        c.evaluate("t => { if (!window.__rec.active) throw new Error('No active recognition turn'); window.__rec._emit(t, true); window.__rec.stop(); }", text)
        return turn
    def settle(want=None):
        for _ in range(30):
            if want is not None and want in posts: break
            c.wait_for_timeout(100)
    def read_back():
        opened = starts()
        c.get_by_role("button", name="Start voice research", exact=True).click()
        turn = speak(ASK, opened)
        c.wait_for_selector(".ask .is-confirm", state="attached", timeout=5000)
        return turn

    c.goto(f"{BASE}/app")
    read_back()
    check("voice: a spoken request is read back before any research starts", posts == [], str(posts))
    c.get_by_role("button", name="Chat with Scout").click()
    check("Chat with Scout withdraws the readback", c.locator(".ask .is-confirm").count() == 0 and c.get_by_role("button", name="Yes, start research").count() == 0)
    check("Chat with Scout keeps the heard words as a draft", c.locator("#ask").input_value() == ASK, c.locator("#ask").input_value())
    opened = starts()
    c.get_by_role("button", name="Start speaking", exact=True).click()
    speak("ok", opened)
    settle()
    check("a later 'ok' with no readback starts no research", posts == [], str(posts))
    c.locator(".ask button.btn-primary:not([disabled])").wait_for(timeout=5000)
    c.locator("#ask").fill(ASK)
    c.locator(".ask button.btn-primary").click()
    settle(ASK)
    check("the typed draft can still be sent on purpose, once", posts.count(ASK) == 1, str(posts))

    posts.clear()
    c.reload()
    read_back()
    c.keyboard.press("Escape")
    c.wait_for_selector(".ask .is-confirm", state="detached", timeout=5000)
    opened = starts()
    c.get_by_role("button", name="Start voice research", exact=True).click()
    speak("ok", opened)
    settle()
    check("Escape withdraws the readback: 'ok' in a new voice session starts nothing", posts == [], str(posts))

    posts.clear()
    c.reload()
    opened = read_back()
    first_yes = speak("haan", opened)  # the mic reopens for the answer once the readback has been spoken
    settle(ASK)
    check("a spoken yes to the readback on the table starts it", posts == [ASK], str(posts))
    second_yes = speak("haan", first_yes)
    settle()
    check("the duplicate yes reached a new active recognition turn", second_yes > first_yes)
    check("the same yes is not an approval twice", posts == [ASK], str(posts))

    posts.clear()
    c.reload()
    opened = read_back()
    replacement = "Find shampoo ads about hair fall in India"
    second = speak(replacement, opened)
    c.wait_for_function("() => (window.__said || []).filter(x => x.text.includes('Shall I start the research')).length >= 2")
    check("Scout asks about the replacement without reading the owner's sentence back aloud",
          not c.evaluate("t => (window.__said || []).some(x => x.text.includes(t))", replacement), str(c.evaluate("() => window.__said")))
    speak("हाँ", second)
    settle(replacement)
    check("replacement speech replaces the old approval and accepts Hindi yes", posts == [replacement], str(posts))

    # The owner's own words from the report that looped forever: a full-sentence go-ahead starts the research first time.
    posts.clear()
    c.reload()
    opened = read_back()
    speak("Start the research.", opened)
    settle(ASK)
    check("'Start the research.' starts the research it was asked about", posts == [ASK], str(posts))

    posts.clear()
    c.reload()
    opened = read_back()
    again = speak("hmm", opened)
    c.wait_for_function("() => (window.__said || []).some(x => x.text.startsWith('Sorry, shall I start'))")
    speak("haan shuru karo", again)
    settle(ASK)
    check("an unclear answer asks once more, then a Hinglish go-ahead starts it", posts == [ASK], str(posts))
    # Language follows the owner: a Hinglish request is asked about in Hindi, and a short English "Start the research"
    # approving it does not flip Scout back to English.
    posts.clear()
    c.reload()
    c.evaluate("() => { window.__said = []; }")
    HINGLISH = "Mujhe Diwali ke liye mithai gifting wali reel chahiye"
    opened = starts()
    c.get_by_role("button", name="Start voice research", exact=True).click()
    turn = speak(HINGLISH, opened)
    c.wait_for_selector(".ask .is-confirm", state="attached", timeout=5000)
    c.wait_for_function("() => (window.__said || []).some(x => x.text.includes('रिसर्च शुरू करूँ'))", timeout=5000)
    check("a Hinglish request is asked about in Hindi", True)
    c.evaluate("() => { window.__said = []; }")
    speak("Start the research", turn)
    settle(HINGLISH)
    c.wait_for_function("() => (window.__said || []).length > 0", timeout=5000)
    said = c.evaluate("() => window.__said")
    check("an English go-ahead starts it and Scout stays in Hindi", posts == [HINGLISH] and all(x["lang"] == "hi-IN" for x in said), f"{posts} {said}")

    posts.clear()
    c.reload()
    opened = read_back()
    speak("nahi, ruko", opened)
    settle()
    check("a spoken no drops the request", posts == [] and c.locator(".ask .is-confirm").count() == 0, str(posts))

    # Nothing in voice mode opens another app (no wispr-flow:// or other deeplink).
    links = c.evaluate("() => [...document.querySelectorAll('iframe, a')].map(e => e.src || e.href || '').filter(u => /^[a-z-]+:\\/\\//.test(u) && !/^(https?|blob|data|about):/.test(u))")
    check("voice mode opens no outside app link", links == [], str(links))

    posts.clear()
    c.reload()
    opened = read_back()
    second = speak("hello", opened)
    c.wait_for_selector(".ask .is-confirm", state="detached", timeout=5000)
    speak("haan", second)
    settle()
    check("small talk withdraws the old approval", posts == [], str(posts))
    cctx.close()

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
    recording("Start voice research")
    r.get_by_role("button", name="End voice", exact=True).click()
    r.wait_for_timeout(700)
    check("recorder: ending voice uploads nothing, neither a caption clip nor the full clip", clips() == [], str(clips()))

    recording("Start voice research")
    r.wait_for_function("() => window.__clips.length === 1", timeout=10000)  # the first 4.5 s caption clip is on its way
    r.get_by_role("button", name="End voice", exact=True).click()
    r.wait_for_timeout(700)
    check("recorder: ending voice aborts the caption clip in flight and sends no other", clips() == [True], str(clips()))

    r.evaluate("() => { window.__clips = []; }")
    r.get_by_role("button", name="Chat with Scout").click()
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
