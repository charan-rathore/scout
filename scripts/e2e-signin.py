"""The sign-in screen in Chromium: every drawn state at four sizes, then the ways in and out.

    python3 scripts/e2e-signin.py <base-url> <screenshot-dir>

Every /v1 call is answered here: no real account, email, Google call or write.
"""
import os
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

base_url, screenshot_dir = sys.argv[1].rstrip("/"), sys.argv[2]
screenshots = Path(screenshot_dir)
screenshots.mkdir(parents=True, exist_ok=True)

SIZES = {"390": (390, 844), "360": (360, 780), "390x660": (390, 660), "1440": (1440, 900)}
DEMO = {"projectId": "demo", "name": "Masala & Co.", "sourceLink": None, "language": "en-IN", "goal": "Make a reel"}
OUT = {"enabled": True, "signedIn": False, "demo": DEMO}
MOVE = "/app/sign-in?q=Iss+hafte+kya+promote+karu%3F&move=1"
CONFIRM_NOTE = "If you confirmed your email, sign in with your password."
SENT_NOTE = "We sent you a link."
RESETTABLE = {**OUT, "passwordReset": True}


def open_page(browser, path, size="390", session=OUT, password=None, init=None):
    width, height = SIZES.get(size) or size
    page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce", has_touch=width < 900, is_mobile=width < 900)
    seen = {"errors": [], "urls": [], "posts": []}
    page.on("pageerror", lambda error: seen["errors"].append(str(error)))
    page.on("request", lambda request: seen["urls"].append(request.url))
    # later routes win, so the catch-all goes first
    page.route("**/v1/**", lambda route: route.fulfill(status=404, json={"error": {"message": "Not stubbed."}}))
    page.route("**/v1/auth/session", lambda route: route.fulfill(json=session))
    page.route("**/v1/auth/google**", lambda route: route.fulfill(body="stubbed Google", content_type="text/plain"))

    def answer(route):
        seen["posts"].append(route.request.post_data_json)
        if password:
            password(route)  # a handler that does not fulfil leaves the request hanging: "working"

    page.route("**/v1/auth/password", answer)
    if init:
        page.add_init_script(init)
    page.goto(base_url + path)
    return page, seen


def confirm(route):
    route.fulfill(json={"status": "confirm"})


def wrong(route):
    route.fulfill(status=401, json={"error": {"message": "That email and password don’t match."}})


def title(page, name="Sign in to Scout"):
    expect(page.get_by_role("heading", level=1, name=name)).to_be_visible()


def open_email(page):
    page.get_by_role("button", name="Use email and password").click()
    expect(page.get_by_role("button", name="Sign in", exact=True)).to_be_visible()


def fill(page, label="Password"):
    page.get_by_label("Email", exact=True).fill("meera@example.com")
    page.get_by_label(label, exact=True).fill("synthetic-password")


def shot(page, name, size):
    page.evaluate("document.fonts.ready")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"{name} at {size} scrolls sideways"
    page.screenshot(path=screenshots / f"{name}-{size}.png")


def states(browser, size):
    """One picture per frame in the design, with the checks that only hold on that frame."""
    page, seen = open_page(browser, "/app/sign-in", size)
    title(page)
    home = page.get_by_role("link", name="Scout home")
    box = home.bounding_box()
    assert box["width"] >= 44 and box["height"] >= 44, box
    expect(home).to_have_attribute("href", "/")
    expect(page.get_by_label("Email", exact=True)).to_have_count(0)
    wide = SIZES[size][0] >= 900
    photo = page.get_by_role("img", name="Illustration: a hand block-printing cloth")
    expect(photo).to_be_visible() if wide else expect(photo).to_be_hidden()
    page.wait_for_load_state("networkidle")
    assert any("shop-examples.jpg" in url for url in seen["urls"]) == wide, "the photo is for wide screens only"
    assert not [url for url in seen["urls"] if "google" in urlsplit(url).netloc or "gstatic" in url], "nothing from Google"
    assert page.evaluate("document.fonts.check('500 16px \"Google Sans\"')")
    expect(page.locator(".signin-google img")).to_have_js_property("complete", True)
    shot(page, "main", size)

    open_email(page)
    email, secret = page.get_by_label("Email", exact=True), page.get_by_label("Password", exact=True)
    for field, kind, name, auto in [(email, "email", "email", "email"), (secret, "password", "password", "current-password")]:
        expect(field).to_have_attribute("type", kind)
        expect(field).to_have_attribute("name", name)
        expect(field).to_have_attribute("autocomplete", auto)
    expect(secret).to_have_css("border-top-color", "rgb(107, 105, 99)")  # --ink-3, over 3:1 on paper
    shot(page, "email", size)
    email.focus()
    expect(email).to_have_css("border-top-color", "rgb(20, 20, 20)")
    page.get_by_role("button", name="Show password").click()
    expect(secret).to_have_attribute("type", "text")
    page.get_by_role("button", name="Hide password").click()
    expect(secret).to_have_attribute("type", "password")
    if not wide:
        # no real keyboard here: shrink the visual viewport the way one does
        page.evaluate("""() => { const h = innerHeight - 320;
            Object.defineProperty(visualViewport, "height", { configurable: true, get: () => h });
            visualViewport.dispatchEvent(new Event("resize")); }""")
        expect(home).to_be_hidden()
        submit = page.get_by_role("button", name="Sign in", exact=True).bounding_box()
        assert submit["y"] + submit["height"] <= SIZES[size][1] - 320, f"Sign in is under the keyboard: {submit}"
        shot(page, "keyboard", size)
        page.evaluate('delete visualViewport.height; visualViewport.dispatchEvent(new Event("resize"))')
    page.get_by_role("button", name="New to Scout? Create an account").click()
    title(page, "Create your Scout account")
    expect(page.get_by_label("Choose a password", exact=True)).to_have_attribute("autocomplete", "new-password")
    shot(page, "create", size)
    page.close()

    page, _ = open_page(browser, "/app/sign-in?signin=failed", size)
    expect(page.get_by_role("alert")).to_have_text("Google sign-in didn’t finish. Try again.")
    shot(page, "google-failed", size)
    page.close()

    page, _ = open_page(browser, "/app/sign-in", size, password=wrong)
    open_email(page)
    fill(page)
    page.get_by_role("button", name="Sign in", exact=True).click()
    expect(page.get_by_role("alert")).to_have_text("That email and password don’t match.")
    expect(page.get_by_label("Password", exact=True)).to_be_focused()
    page.get_by_label("Password", exact=True).blur()
    shot(page, "wrong-password", size)
    page.close()

    page, _ = open_page(browser, "/app/sign-in", size, password=confirm)
    open_email(page)
    page.get_by_role("button", name="New to Scout? Create an account").click()
    fill(page, "Choose a password")
    page.get_by_role("button", name="Create account", exact=True).click()
    expect(page.get_by_role("status")).to_contain_text(SENT_NOTE)
    title(page)
    expect(page.get_by_label("Email", exact=True)).to_have_value("meera@example.com")
    expect(page.get_by_label("Password", exact=True)).to_have_value("")
    shot(page, "link-sent", size)
    # an unconfirmed sign-in gets the same answer, and the password goes then too
    page.get_by_label("Password", exact=True).fill("synthetic-password")
    page.get_by_role("button", name="Sign in", exact=True).click()
    expect(page.get_by_label("Password", exact=True)).to_have_value("")
    page.close()

    page, _ = open_page(browser, "/app/sign-in?signin=email-confirmation", size)
    expect(page.get_by_role("status")).to_contain_text(CONFIRM_NOTE)
    expect(page.get_by_label("Email", exact=True)).to_be_visible()
    shot(page, "back-from-link", size)
    page.get_by_role("button", name="Use Google instead").click()
    expect(page.get_by_role("link", name="Continue with Google")).to_be_visible()
    page.go_forward()
    expect(page.get_by_role("status")).to_contain_text(CONFIRM_NOTE)
    page.go_back()
    expect(page.get_by_role("link", name="Continue with Google")).to_be_visible()
    page.close()

    held = []
    page, _ = open_page(browser, "/app/sign-in", size, password=held.append)
    open_email(page)
    fill(page)
    page.get_by_role("button", name="Sign in", exact=True).click()
    for locator in [page.get_by_role("button", name="Signing in…"), page.get_by_label("Email", exact=True), page.get_by_label("Password", exact=True),
                    page.get_by_role("button", name="Show password"), page.get_by_role("button", name="New to Scout? Create an account"),
                    page.get_by_role("button", name="Use Google instead")]:
        expect(locator).to_be_disabled()
    shot(page, "working", size)
    held[0].abort()
    page.close()

    page, _ = open_page(browser, "/app/sign-in", size, session={"enabled": True, "signedIn": False})
    expect(page.get_by_role("link", name="Continue with Google")).to_be_visible()
    expect(page.get_by_role("link", name="See a demo shop first")).to_have_count(0)
    expect(page.get_by_text("The demo is read-only")).to_have_count(0)
    shot(page, "no-demo", size)
    page.close()

    page, seen = open_page(browser, MOVE, size, init='localStorage.setItem("scout.showLang", "hi")')
    guide = page.get_by_role("group", name="Scout's guide")
    expect(guide).to_contain_text("Google से एक टैप में अंदर।")
    expect(page.get_by_role("link", name="Scout home")).to_have_count(1)
    expect(guide.get_by_role("link", name="Scout home")).to_be_visible()
    google = page.get_by_role("link", name="Continue with Google")
    expect(google).to_have_css("outline-style", "solid")
    card, button = guide.bounding_box(), google.bounding_box()
    assert card["y"] + card["height"] < button["y"], "the guide covers the button"
    shot(page, "voice-coach", size)
    page.get_by_role("button", name="ठीक है").click()
    expect(guide).to_have_count(0)
    expect(page.get_by_role("link", name="Scout home")).to_be_visible()
    assert not seen["errors"], seen["errors"]
    page.close()


def reset_states(browser, size):
    """Forgot password: every screen, with each answer stubbed. e2e-reset.py runs the same path against the real API."""
    page, seen = open_page(browser, "/app/sign-in", size, session=RESETTABLE)
    asked, checks, saves = [], [], []
    page.route("**/v1/auth/recover", lambda route: (asked.append(route.request.post_data_json), route.fulfill(status=202, json={"status": "sent", "resendSeconds": 2})))
    codes = [(400, {"error": {"message": "That code isn’t right, or it has expired."}}), (200, {"status": "verified"})]
    page.route("**/v1/auth/recovery/code", lambda route: (checks.append(route.request.post_data_json), route.fulfill(status=codes[0][0], json=codes.pop(0)[1])))
    words = [(400, {"error": {"message": "Choose a longer password that is harder to guess."}}), (200, {"status": "signed-in", "returnTo": "/doubts"})]
    page.route("**/v1/auth/recovery/password", lambda route: (saves.append(1), route.fulfill(status=words[0][0], json=words.pop(0)[1])))
    open_email(page)
    page.get_by_label("Email", exact=True).fill("meera@example.com")
    shot(page, "forgot-link", size)
    page.get_by_role("button", name="Forgot password?").click()
    title(page, "Reset your password")
    expect(page.get_by_label("Email", exact=True)).to_have_value("meera@example.com")
    page.go_back()
    title(page)
    expect(page.get_by_label("Email", exact=True)).to_have_value("meera@example.com")
    page.go_forward()
    shot(page, "reset-ask", size)
    page.get_by_role("button", name="Send code").click()
    title(page, "Enter your code")
    expect(page.get_by_role("status")).to_contain_text("If meera@example.com has an account, we sent it a code.")
    assert asked == [{"email": "meera@example.com", "returnTo": "/app/sign-in"}], asked
    assert "meera" not in page.url
    field = page.get_by_label("Code from the email")
    expect(field).to_have_attribute("inputmode", "numeric")
    expect(field).to_have_attribute("autocomplete", "one-time-code")
    expect(page.get_by_role("button", name="Send a new code in")).to_be_disabled()
    shot(page, "reset-code", size)
    # reading the email in another app may reload the tab: the step stays
    page.reload()
    title(page, "Enter your code")
    page.get_by_role("button", name="Send a new code", exact=True).click()
    expect(page.get_by_role("status")).to_contain_text("we sent it a new code")
    field.fill("000 000")
    page.get_by_role("button", name="Continue").click()
    expect(page.get_by_role("alert")).to_have_text("That code isn’t right, or it has expired.")
    shot(page, "reset-wrong-code", size)
    field.fill("482913")
    field.press("Enter")
    title(page, "Choose a new password")
    assert checks == [{"code": "000 000"}, {"code": "482913"}], checks
    secret = page.get_by_label("New password", exact=True)
    expect(secret).to_have_attribute("autocomplete", "new-password")
    expect(page.get_by_text("At least 8 characters.")).to_be_visible()
    secret.fill("synthetic-password")
    page.get_by_role("button", name="Show password").click()
    expect(secret).to_have_attribute("type", "text")
    page.get_by_role("button", name="Hide password").click()
    shot(page, "reset-new", size)
    page.get_by_role("button", name="Save password").click()
    expect(page.get_by_role("alert")).to_have_text("Choose a longer password that is harder to guess.")
    page.get_by_role("button", name="Save password").click()
    title(page, "Password changed")
    shot(page, "reset-done", size)
    page.get_by_role("link", name="Continue to Scout").click()
    page.wait_for_url(f"{base_url}/doubts")
    assert not seen["errors"], seen["errors"]
    page.close()

    # the two endings a code can have besides a new password
    for answer, heading, name in [((410, {"error": {"message": "Ask for a new code."}}), "Ask for a new code", "expired"),
                                  ((200, {"status": "google"}), "Use Google for this account", "google")]:
        page, seen = open_page(browser, "/app/sign-in", size, session=RESETTABLE)
        page.route("**/v1/auth/recover", lambda route: route.fulfill(status=202, json={"status": "sent", "resendSeconds": 60}))
        page.route("**/v1/auth/recovery/code", lambda route: route.fulfill(status=answer[0], json=answer[1]))
        open_email(page)
        page.get_by_role("button", name="Forgot password?").click()
        page.get_by_label("Email", exact=True).fill("meera@example.com")
        page.get_by_role("button", name="Send code").click()
        page.get_by_label("Code from the email").fill("482913")
        page.get_by_role("button", name="Continue").click()
        title(page, heading)
        shot(page, f"reset-{name}", size)
        if name == "google":
            expect(page.get_by_role("link", name="Continue with Google")).to_be_visible()
        else:
            page.get_by_role("button", name="Send a new code").click()
            title(page, "Reset your password")
        page.get_by_role("button", name="Back to sign in").click()
        title(page)
        assert not seen["errors"], seen["errors"]
        page.close()


def behaviour(browser):
    # Back returns from the email form to the main screen, and focus follows the swap
    page, seen = open_page(browser, "/app/sign-in?q=chai", "1440")
    open_email(page)
    expect(page.get_by_label("Email", exact=True)).to_be_focused()
    page.go_back()
    expect(page.get_by_role("link", name="Continue with Google")).to_be_visible()
    expect(page.get_by_role("button", name="Use email and password")).to_be_focused()
    assert page.url == f"{base_url}/app/sign-in?q=chai", page.url
    open_email(page)
    page.get_by_role("button", name="Use Google instead").click()
    expect(page.get_by_role("button", name="Use email and password")).to_be_focused()
    page.close()

    # on a phone the heading takes focus, so the keyboard waits
    page, _ = open_page(browser, "/app/sign-in")
    open_email(page)
    expect(page.get_by_role("heading", level=1)).to_be_focused()
    page.close()

    # Google keeps returnTo with its query, never the status, and leaves the demo
    for path, expected in [(MOVE + "&signin=failed", MOVE), ("/app/profile?from=reel", "/app/profile?from=reel")]:
        page, seen = open_page(browser, path)
        link = page.get_by_role("link", name="Continue with Google")
        expect(link).to_be_visible()
        page.evaluate('sessionStorage.setItem("scout.demo", "on")')
        href = urlsplit(link.get_attribute("href"))
        assert href.path == "/v1/auth/google"
        returned = urlsplit(parse_qs(href.query)["returnTo"][0])
        wanted = urlsplit(expected)
        assert (returned.path, parse_qs(returned.query)) == (wanted.path, parse_qs(wanted.query)), returned
        link.click()
        expect(page.get_by_text("stubbed Google")).to_be_visible()
        assert page.evaluate('sessionStorage.getItem("scout.demo")') is None
        page.close()

    # email sign-in and sign-up post the same fields as before, by a real form submit (Enter), then follow returnTo
    for mode, label in [("signin", "Password"), ("signup", "Choose a password")]:
        page, seen = open_page(browser, "/app/sign-in?q=chai&signin=failed",
                               password=lambda route: route.fulfill(json={"status": "signed-in", "returnTo": "/doubts"}))
        open_email(page)
        if mode == "signup":
            page.get_by_role("button", name="New to Scout? Create an account").click()
        fill(page, label)
        page.get_by_label(label, exact=True).press("Enter")
        page.wait_for_url(f"{base_url}/doubts")
        assert seen["posts"] == [{"mode": mode, "email": "meera@example.com", "password": "synthetic-password", "returnTo": "/app/sign-in?q=chai"}], seen["posts"]
        page.close()

    # demo: the link enters it, its Sign in leaves it; ?demo=1 goes straight there
    page, _ = open_page(browser, "/app/sign-in", "1440")
    page.get_by_role("link", name="See a demo shop first").click()
    expect(page.get_by_text("Demo · Masala & Co. · read-only")).to_be_visible()
    page.locator(".demo-pill").get_by_role("link", name="Sign in").click()
    title(page)
    assert page.evaluate('sessionStorage.getItem("scout.demo")') is None
    page.close()
    page, _ = open_page(browser, "/app/sign-in?demo=1", "1440")
    page.wait_for_url(f"{base_url}/app")
    expect(page.get_by_text("Demo · Masala & Co. · read-only")).to_be_visible()
    page.close()

    # the old email return, a server without accounts, and someone already signed in
    page, _ = open_page(browser, "/#access_token=synthetic&type=signup")
    page.wait_for_url(f"{base_url}/app/sign-in?signin=email-confirmation")
    expect(page.get_by_role("status")).to_contain_text(CONFIRM_NOTE)
    page.close()
    page, _ = open_page(browser, "/app/sign-in?q=chai", session={"enabled": False})
    page.wait_for_url(f"{base_url}/app?q=chai")
    page.close()
    page, _ = open_page(browser, "/app/sign-in", session={"enabled": True, "signedIn": True, "accountType": None, "agencyName": None, "workspaces": []})
    expect(page.get_by_role("heading", level=1)).to_contain_text("How will you use Scout?")
    assert "/sign-in" not in page.url, page.url
    page.close()

    # narrow desktop widths: one column below 900 px, two from there
    for width, wide in [(720, False), (899, False), (900, True), (1024, True)]:
        page, _ = open_page(browser, "/app/sign-in", (width, 700))
        photo = page.get_by_role("img", name="Illustration: a hand block-printing cloth")
        expect(photo).to_be_visible() if wide else expect(photo).to_be_hidden()
        shot(page, "main", str(width))
        page.close()


with sync_playwright() as playwright:
    chrome = playwright.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))
    for size in SIZES:
        states(chrome, size)
        reset_states(chrome, size)
        print("states ok", size)
    behaviour(chrome)
    chrome.close()
print("sign-in ok")
