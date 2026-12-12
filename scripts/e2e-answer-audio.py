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
        # A delayed producer deliberately ignores AbortSignal. The replacement search
        # must stay independent even if the first response keeps emitting events.
        page.evaluate("""() => {
          const real = window.fetch.bind(window);
          window.fetch = (url, opts) => {
            if (!String(url).endsWith('/weekly-move/stream') || window.oldStream) return real(url, opts);
            return Promise.resolve(new Response(new ReadableStream({
              start(c) {
                window.oldStream = e => c.enqueue(new TextEncoder().encode(JSON.stringify(e)+'\\n'));
                oldStream({type:'step',step:'locate',state:'done',shop:{title:'Example Shop',address:'Test Street'}});
                oldStream({type:'step',step:'locate',state:'start',shop:{title:'Wrong Shop'}});
              }
            })));
          };
        }""")
        field.fill("Example Shop, Test Street")
        field.press("Enter")
        expect(page.locator(".think [role=status]")).to_contain_text("Example Shop")
        page.evaluate("oldStream({type:'step',step:'reviews',state:'done',phrases:['fresh bread']})")
        expect(page.locator(".think [role=status]")).to_contain_text("fresh bread")
        page.locator(".move-cancel").click()
        expect(page.locator(".think")).to_have_count(0)
        field.fill("Masala & Co. Café, Indiranagar, Bengaluru")
        field.press("Enter")
        button = page.locator(".sc-says-btn")
        expect(button).to_be_visible(timeout=20000)
        page.evaluate("oldStream({type:'error',code:'internal',message:'stale failure'})")
        page.wait_for_timeout(1800)
        expect(page.locator(".move-error")).to_have_count(0)
        expect(button).to_be_visible()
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
        page.locator(".move-correction button").first.click()
        answer = page.locator(".move-correction input")
        answer.fill("40 kurtis ₹1200 or ₹900")
        answer.press("Enter")
        expect(page.locator(".move-correction [role=alert]")).to_be_visible()
        terms = "40 kurtis, ₹1,200 each, weekend"
        answer.fill(terms)
        answer.press("Enter")
        expect(page.locator(".move-draft p")).to_contain_text(terms)
        assert page.evaluate("!JSON.stringify(localStorage).includes('kurtis')")
        page.get_by_role("button", name="Undo", exact=True).click()
        expect(page.locator(".move-draft")).to_have_count(0)
        print(width, "replay speech, offer and undo checks passed")
        page.close()
        page = browser.new_page(viewport=dict(width=width, height=height))
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base + "/") else r.abort())
        page.route("**/v1/ai/speak", lambda r: r.fulfill(body="fake"))
        page.add_init_script("""window.marks=[];
        addEventListener("scout:turn", e=>marks.push(e.detail));
        window.MediaRecorder=undefined;
        window.SpeechRecognition=class {
          start(){window.ear=this; this.onstart()}
          stop(){this.onend()}
          abort(){}
        };
        window.Audio=class {
          play(){
            setTimeout(()=>this.onplaying?.(),100);
            setTimeout(()=>this.onended?.(),400);
            return Promise.resolve()
          }
          pause(){}
        };""")
        page.goto(base)
        page.locator(".ha-bird").click()
        page.wait_for_function("!!window.ear")
        page.evaluate("""ear.onresult({results:[{isFinal:false,0:{transcript:'meri dukaan aur.'}}]})""")
        page.wait_for_timeout(1100)
        assert not page.evaluate("marks.some(m=>m.stage==='final')")
        page.evaluate("""ear.onresult({results:[{isFinal:true,0:{transcript:'Masala & Co. Café, Indiranagar, Bengaluru.'}}]})""")
        page.wait_for_function("marks.some(m=>m.stage==='audio')", timeout=15000)
        page.locator(".sc-says-btn").evaluate("el=>el.click()")
        events = page.evaluate("marks")
        stages = {e["stage"]: round(e["ms"], 1) for e in events}
        assert stages["capture"] <= stages["end"] <= stages["final"] <= stages["intent"] <= stages["research"] <= stages["result"] <= stages["audio"]
        assert stages["stopped"] >= stages["interrupt"]
        assert len({e["turn"] for e in events}) == 1 and "Masala" not in str(events)
        print(width, stages)
        page.close()
    browser.close()
