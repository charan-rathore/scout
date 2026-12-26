"""
Real-AI voice journey in Chrome: a fake microphone plays a spoken sentence, the app records it, Sarvam Saaras
transcribes it, Sarvam-105B + the rules understand it, research runs (replay data), and Bulbul speaks the reply.
Also checks the fallback: when /v1/ai/transcribe fails the app switches to browser speech and says so.

Needs a running stack whose API has SARVAM_API_KEY (this spends a few Sarvam credits), and pip install playwright.
  SARVAM_API_KEY=... pnpm --filter @scout/api start   # and: pnpm --filter @scout/web dev
  SCOUT_URL=http://localhost:5173 python3 scripts/e2e-ai-voice.py [wav] [out_dir]
The WAV defaults to a Hinglish sentence generated with macOS `say` (any 16 kHz mono WAV works elsewhere).
"""
import os, sys, json, subprocess, tempfile, platform
from playwright.sync_api import sync_playwright

BASE = os.environ.get("SCOUT_URL", "http://localhost:5173").rstrip("/")
OUT = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] else tempfile.mkdtemp(prefix="scout-e2e-ai-")
CHROME = os.environ.get("CHROME_PATH") or ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" if platform.system() == "Darwin" else None)
SENTENCE = "Yeh opening interesting hai. Find similar Indian sunscreen ads under five hundred rupees and check whether customers complain about white cast."

os.makedirs(OUT, exist_ok=True)
wav = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] else os.path.join(OUT, "sentence.wav")
if not os.path.exists(wav):
    aiff = wav + ".aiff"
    subprocess.run(["say", "-v", "Rishi", "-o", aiff, SENTENCE], check=True)
    subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEI16@16000", aiff, wav], check=True)

results = []
def check(name, ok, detail=""):
    results.append(bool(ok)); print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail and not ok else ""))

PLAYS = "(() => { window.__plays = 0; const p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function() { window.__plays++; return p.apply(this, arguments); }; })();"

with sync_playwright() as p:
    args = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", f"--use-file-for-fake-audio-capture={wav}%noloop"]
    b = p.chromium.launch(executable_path=CHROME, headless=True, args=args) if CHROME else p.chromium.launch(headless=True, args=args)
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, permissions=["microphone"])
    ctx.add_init_script(PLAYS)
    page = ctx.new_page()
    seen = {}
    def on_resp(r):
        if "/v1/ai/transcribe" in r.url or "/v1/ai/speak" in r.url:
            seen.setdefault(r.url.split("?")[0].split("/")[-1], []).append(r)
    page.on("response", on_resp)
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))

    page.goto(f"{BASE}/app")
    page.get_by_role("button", name="Type instead").click()
    page.get_by_text("Voice options", exact=True).click()
    page.wait_for_selector(".ai-badge")
    page.wait_for_function("() => /Sarvam|Scout cloud/.test(document.querySelector('.ai-badge').textContent)", timeout=10000)
    print("   badge:", page.locator(".ai-badge").inner_text())
    check("badge shows a live AI tier (Sarvam or Scout cloud)", bool(__import__("re").search("Sarvam|Scout cloud", page.locator(".ai-badge").inner_text())))

    page.get_by_role("button", name="Start speaking").click()
    page.wait_for_selector(".mic.is-live")
    check("recording starts (listening state)", True)
    page.wait_for_function("() => !!document.querySelector('.ai-badge')", timeout=1000)
    page.wait_for_selector(".card, .find", timeout=60000)
    tr = seen.get("transcribe", [])
    check("server transcription was called and succeeded", tr and tr[0].status == 200, str([r.status for r in tr]))
    heard = tr[0].json()["text"] if tr and tr[0].status == 200 else ""
    print("   heard:", heard)
    check("transcript contains the spoken request (sunscreen, customers)", "sunscreen" in heard.lower() and "customer" in heard.lower(), heard)
    check("an investigation was created from the voice request", page.locator(".card, .find").count() > 0 and page.get_by_role("button", name="Revision 1", exact=True).count() == 1)
    chips = [c.strip() for c in page.locator(".scope-chips li:not(.lead)").all_inner_texts()]
    print("   searching for:", chips)
    check("the request is read back as chips (what Scout understood)", "sunscreen" in [c.lower() for c in chips] and any("500" in c for c in chips), str(chips))
    check("the heard line shows what the speech recogniser heard", "sunscreen" in page.locator(".heard-said").inner_text().lower(), page.locator(".heard-said").inner_text())
    page.wait_for_function("() => window.__plays >= 1", timeout=30000)
    sp = seen.get("speak", [])
    check("the reply was spoken with Bulbul (server audio fetched and played)", sp and sp[0].status == 200 and "audio" in sp[0].headers.get("content-type", ""), str([(r.status, r.headers.get("content-type")) for r in sp]))
    page.screenshot(path=f"{OUT}/ai-desktop.png")
    check("no page errors", not errs, "; ".join(errs)[:200])

    # fallback: make the server STT fail, the app must switch to browser speech and say so
    ctx2 = b.new_context(viewport={"width": 1100, "height": 800}, permissions=["microphone"])
    page2 = ctx2.new_page()
    page2.route("**/v1/ai/transcribe*", lambda route: route.fulfill(status=503, content_type="application/json", body=json.dumps({"error": {"code": "provider_unavailable", "message": "No AI backend is reachable."}})))
    page2.goto(f"{BASE}/app")
    page2.get_by_role("button", name="Type instead").click()
    page2.get_by_text("Voice options", exact=True).click()
    page2.wait_for_function("() => document.querySelector('.ai-badge') && document.querySelector('.ai-badge').textContent.includes('AI')", timeout=10000)
    page2.get_by_role("button", name="Start speaking").click()
    page2.wait_for_selector(".banner-info", timeout=30000)
    check("when cloud speech fails the app says so and falls back", "browser" in page2.locator(".banner-info").inner_text().lower(), page2.locator(".banner-info").inner_text())
    page2.wait_for_function("() => document.querySelector('.ai-badge').textContent.includes('Offline')", timeout=5000)
    check("badge flips to Offline mode", True)
    ctx2.close(); b.close()

print(f"\n{sum(results)}/{len(results)} checks passed. Screenshots in {OUT}")
sys.exit(0 if all(results) else 1)
