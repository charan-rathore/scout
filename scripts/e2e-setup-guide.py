"""Scout's voice guide on the business setup form, with the live call faked: no microphone, model, provider or account.

    python3 scripts/e2e-setup-guide.py <base-url> <screenshot-dir>

The peer connection is replaced in the page, so this script plays the model: it reads what the app tells Scout and sends the
tool calls back. It checks the app's side only; a real spoken session is not covered.
"""
import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

base_url, out = sys.argv[1].rstrip("/"), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
MAPS = "https://maps.app.goo.gl/synthetic"
SITE = "https://masala.example/"
# Distinctive, and unlike anything typed: none of it may reach the call.
SHOP = {"title": "Zorbex Quillon Sweets", "address": "77 Vellichor Lane, Bengaluru 560999", "mapsUrl": MAPS}
LISTING_WORDS = ("Zorbex", "Quillon", "Vellichor", "560999")
NAME = "Masala & Co., Indiranagar"

# A call that opens at once and records what the app sends; `__event` plays the model's side.
FAKE_CALL = """
window.__sent = [];
window.__dials = 0;
window.AudioContext = window.webkitAudioContext = undefined;
navigator.mediaDevices.getUserMedia = async () => new MediaStream();
window.RTCPeerConnection = class extends EventTarget {
  iceGatheringState = "complete";
  connectionState = "connected";
  addTrack() {}
  createDataChannel() {
    const channel = new EventTarget();
    channel.readyState = "open";
    channel.send = (data) => window.__sent.push(JSON.parse(data));
    channel.close = () => {};
    window.__event = (event) => channel.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(event) }));
    this.channel = channel;
    return channel;
  }
  async createOffer() { return { type: "offer", sdp: "v=0" }; }
  async setLocalDescription(d) { this.localDescription = d; }
  async setRemoteDescription() { window.__dials += 1; setTimeout(() => this.channel.dispatchEvent(new Event("open"))); }
  close() {}
};
"""


def mock(page, state):
    def answer(route):
        request = route.request
        path = re.sub(r"^.*?/v1/", "", request.url).split("?")[0]
        body = request.post_data_json if request.post_data else None
        state["calls"].append((request.method, path, body))
        send = lambda data, status=200: route.fulfill(status=status, json=data)
        if path == "auth/session":
            return send({"enabled": True, "signedIn": True, "agencyName": None, "workspaces": [], "accountType": state["type"]})
        if path == "account/guide":
            if request.method == "GET":
                return send({"realtime": "on"})
            return send({"clientSecret": "ek_fake", "expiresAt": 1, "model": "fake"})
        if path == "shop-lookup":
            return send({"mode": "live", "shop": SHOP})
        # Creating the workspace is where this check stops: what was sent is the result.
        return send({"error": {"code": "provider_unavailable", "message": "Not part of this check."}}, 503)

    page.route("**/v1/**", answer)
    page.route("https://api.openai.com/**", lambda route: route.fulfill(body="v=0", content_type="application/sdp"))


def sent(state, path):
    return [body for method, p, body in state["calls"] if p == path and method == "POST"]


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))
    errors = []

    def open_form(kind="business", width=1440, height=900):
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(15_000)
        page.add_init_script(FAKE_CALL)
        state = {"calls": [], "type": kind}
        mock(page, state)
        page.goto(f"{base_url}/app/account/{kind}")
        page.wait_for_function("window.__dials === 1")
        told(page, "just arrived")
        return page, state

    def told(page, words):
        """Waits until Scout has been told something containing `words`, and returns it. News queues behind a reply in
        progress, so each turn of the wait finishes one, as the model would."""
        for _ in range(150):
            texts = page.evaluate("window.__sent.map((e) => e.item?.content?.[0]?.text ?? '')")
            finish(page)
            found = [text for text in texts if words in text]
            if found:
                return found[-1]
            page.wait_for_timeout(100)
        raise AssertionError(f"Scout was never told: {words}")

    def finish(page):
        page.evaluate("window.__event({ type: 'response.done', response: { status: 'completed', output: [] } })")

    def no_listing_text(page, state):
        """Everything sent to the session: openings, news and tool results on the data channel, and the key's request body."""
        everything = json.dumps(page.evaluate("window.__sent")) + json.dumps(sent(state, "account/guide"))
        assert not [word for word in LISTING_WORDS if word in everything], everything

    def redial(page, dials):
        for hidden in ("true", "false"):
            page.evaluate(f"Object.defineProperty(document, 'hidden', {{ configurable: true, get: () => {hidden} }}); document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_function(f"window.__dials === {dials}")

    def speak(page):
        page.evaluate("window.__event({ type: 'input_audio_buffer.speech_started' })")

    def tool(page, name, **args):
        call_id = f"c{page.evaluate('window.__sent.length')}"
        page.evaluate(
            """([call_id, name, args]) => window.__event({ type: 'response.done', response: { status: 'completed',
                 output: [{ type: 'function_call', call_id, name, arguments: JSON.stringify(args) }] } })""",
            [call_id, name, args],
        )
        output = page.wait_for_function(
            "(id) => window.__sent.find((e) => e.item?.call_id === id)?.item.output", arg=call_id
        ).json_value()
        finish(page)
        return json.loads(output)

    def lit(page):
        return page.locator(".is-lit input, input.is-lit, button.is-lit").first

    def created(page, state, count=1):
        for _ in range(150):
            if len(sent(state, "auth/workspaces")) >= count:
                break
            page.wait_for_timeout(100)
        return sent(state, "auth/workspaces")[-1]

    # A name only, the wrong shop, then the right one, with a redial while the question is on screen.
    for width, height in [(1440, 900), (390, 844)]:
        page, state = open_form(width=width, height=height)
        speak(page)
        assert tool(page, "fill_box", box="name", text=NAME)["lit_now"] == "maps"
        assert "error" in tool(page, "answer_shop", answer="yes"), "nothing is on screen yet"
        assert tool(page, "press_start")["pressed"]
        told(page, "found a shop")
        expect(page.get_by_role("group", name="Is this your shop?")).to_contain_text(SHOP["address"])
        expect(lit(page)).to_have_text("Yes, this is my shop")
        # The question is about the card, so it is on screen.
        expect(page.get_by_role("group", name="Is this your shop?")).to_be_in_viewport()
        # Scout cannot answer for them, by either tool, until they speak.
        assert "error" in tool(page, "answer_shop", answer="yes")
        speak(page)
        assert "error" in tool(page, "press_start")
        assert not sent(state, "auth/workspaces")
        page.screenshot(path=out / f"guide-found-{width}.png")
        assert tool(page, "answer_shop", answer="no")["listing_removed"]
        expect(page.get_by_role("group", name="Is this your shop?")).to_have_count(0)
        assert not sent(state, "auth/workspaces")

        speak(page)
        assert tool(page, "press_start")["pressed"]
        expect(page.get_by_role("group", name="Is this your shop?")).to_be_visible()
        told(page, "found a shop")
        # A trip to Google Maps and back: the call is dialled again and asks about the same listing.
        redial(page, 2)
        assert "found a shop" in told(page, "They left the page")
        assert "error" in tool(page, "answer_shop", answer="yes"), "a redial is not their yes"
        speak(page)
        assert tool(page, "answer_shop", answer="yes")["confirmed"]
        body = created(page, state)
        assert (body["sourceLink"], body["name"]) == (MAPS, SHOP["title"]), body
        # After the yes: the form comes back from the refused creation, and the call is dialled once more.
        told(page, "Setting up didn't work")
        redial(page, 3)
        told(page, "They left the page")
        no_listing_text(page, state)
        page.close()

    # The owner taps the answers themselves: Scout is told.
    page, state = open_form()
    page.get_by_label("Shop name and area").fill(NAME)
    told(page, "They typed or pasted")
    page.get_by_role("button", name="Let Scout read it").click()
    told(page, "found a shop")
    page.get_by_role("button", name="Not my shop").click()
    told(page, "was not their shop")
    page.get_by_role("button", name="Let Scout read it").click()
    told(page, "found a shop")
    page.get_by_role("button", name="Yes, this is my shop").click()
    told(page, "The button is pressed")
    assert created(page, state)["sourceLink"] == MAPS
    no_listing_text(page, state)
    page.close()

    # "Not my shop" with the call off: a later call starts at the name again, not at the button.
    page, state = open_form()
    page.get_by_label("Shop name and area").fill(NAME)
    page.get_by_role("button", name="Let Scout read it").click()
    told(page, "found a shop")
    page.get_by_role("button", name=re.compile("tap to stop")).click()
    page.get_by_role("button", name="Not my shop").click()
    page.get_by_role("button", name="Or say it to Scout").click()
    page.wait_for_function("window.__dials === 2")
    assert "You were on the Shop name and area box." in told(page, "talking with them again")
    no_listing_text(page, state)
    page.close()

    # Each link alone, and both. No lookup, no question.
    for site, maps in [(SITE, ""), ("", MAPS), (SITE, MAPS)]:
        page, state = open_form()
        speak(page)
        tool(page, "fill_box", box="name", text=NAME)
        if maps:
            page.get_by_label("Google Maps link").fill(maps)
            assert "Google Maps link box: has a Google Maps link" in told(page, "They typed or pasted")
            if not site:
                expect(page.locator(".is-lit input[name=source]")).to_have_count(1)
        if site:
            page.get_by_label("Your website").fill(site)
            told(page, "Website box: has a website link")
            expect(lit(page)).to_have_text("Let Scout read it")
        speak(page)
        assert tool(page, "press_start")["pressed"]
        body = created(page, state)
        assert body["sourceLink"] == (site or maps), body
        assert not sent(state, "shop-lookup")
        page.close()

    # An agency has its own box first.
    page, state = open_form("agency", 390, 844)
    speak(page)
    assert tool(page, "point_to", box="agency")["highlighted"] == "agency"
    tool(page, "fill_box", box="name", text=NAME)
    assert "error" in tool(page, "press_start"), "the agency name is still missing"
    speak(page)
    assert tool(page, "fill_box", box="agency", text="Kiran Ads")["lit_now"] == "maps"
    speak(page)
    assert tool(page, "press_start")["pressed"]
    told(page, "found a shop")
    speak(page)
    tool(page, "answer_shop", answer="yes")
    assert created(page, state)["agencyName"] == "Kiran Ads"
    no_listing_text(page, state)
    page.close()

    browser.close()
    assert not errors, errors
print("setup guide: ok")
