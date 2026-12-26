"""Forgot password in Chromium against the real API and web app. Only Supabase is faked.

    python3 scripts/e2e-reset.py <screenshot-dir>

Starts the three servers itself on free ports, with a throwaway database. No account, email or write leaves the machine.
e2e-signin.py draws every screen with stubbed answers; this one proves the server lets the screens through.
"""
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parent.parent
screenshots = Path(sys.argv[1])
screenshots.mkdir(parents=True, exist_ok=True)
EMAIL, CODE, NEW = "meera@example.com", "482913", "a-new-synthetic-password"
USER = {"id": "11111111-1111-4111-8111-111111111111", "app_metadata": {"providers": ["email"]}}
account = {"password": "the-old-password", "calls": []}


class FakeSupabase(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def answer(self, status=200, body=None):
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(body or {}).encode())

    def body(self):
        return json.loads(self.rfile.read(int(self.headers.get("content-length") or 0)) or b"{}")

    def do_GET(self):
        self.answer(body=USER if self.path == "/auth/v1/user" else None)

    def do_POST(self):
        body = self.body()
        path = self.path.split("?")[0]
        account["calls"].append(path)
        if path == "/auth/v1/verify" and (body["email"], body["token"]) != (EMAIL, CODE):
            return self.answer(403, {"error_code": "otp_expired"})
        if path == "/auth/v1/token" and (body["email"], body["password"]) != (EMAIL, account["password"]):
            return self.answer(400, {"error_code": "invalid_credentials"})
        self.answer(body={"access_token": "synthetic-access-token"} if path in ("/auth/v1/verify", "/auth/v1/token") else None)

    def do_PUT(self):
        account["password"] = self.body()["password"]
        self.answer()


def free_port():
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def wait_for(url, process):
    for _ in range(240):
        assert process.poll() is None, f"the server for {url} stopped"
        try:
            urlopen(url, timeout=2)
            return
        except OSError:
            time.sleep(0.5)
    raise AssertionError(f"nothing answered at {url}")


supabase = ThreadingHTTPServer(("127.0.0.1", 0), FakeSupabase)
threading.Thread(target=supabase.serve_forever, daemon=True).start()
api_port, web_port = free_port(), free_port()
base = f"http://localhost:{web_port}"
database = tempfile.TemporaryDirectory()
env = {
    **os.environ, "SCOUT_MODE": "replay", "PORT": str(api_port), "PGLITE_DIR": database.name, "DATABASE_URL": "",
    "SCOUT_AUTH_ORIGIN": base, "SUPABASE_AUTH_URL": f"http://127.0.0.1:{supabase.server_port}",
    "SUPABASE_AUTH_PUBLISHABLE_KEY": "synthetic", "SCOUT_PASSWORD_RESET": "on", "SCOUT_API_URL": f"http://127.0.0.1:{api_port}",
}
log = open(screenshots / "e2e-reset-servers.log", "w")
servers = [
    subprocess.Popen([str(root / "apps/api/node_modules/.bin/tsx"), "--tsconfig", "tsconfig.json", "apps/api/src/server.ts"], cwd=root, env=env, stdout=log, stderr=log),
    subprocess.Popen([str(root / "apps/web/node_modules/.bin/vite"), "--port", str(web_port), "--strictPort"], cwd=root / "apps/web", env=env, stdout=log, stderr=log),
]

try:
    wait_for(f"http://127.0.0.1:{api_port}/v1/health", servers[0])
    wait_for(base, servers[1])
    with sync_playwright() as playwright:
        chrome = playwright.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))

        def open_email():
            page = chrome.new_context(viewport={"width": 390, "height": 844}).new_page()
            page.goto(f"{base}/app/sign-in")
            page.get_by_role("button", name="Use email and password").click()
            page.get_by_label("Email", exact=True).fill(EMAIL)
            return page

        def signed_in(page):
            return page.evaluate("fetch('/v1/auth/session').then((r) => r.json())")["signedIn"]

        other = open_email()
        other.get_by_label("Password", exact=True).fill(account["password"])
        other.get_by_role("button", name="Sign in", exact=True).click()
        expect(other.get_by_role("heading", level=1)).to_contain_text("How will you use Scout?", timeout=60_000)
        assert signed_in(other)

        page = open_email()
        page.get_by_role("button", name="Forgot password?").click()
        page.get_by_role("button", name="Send code").click()
        expect(page.get_by_role("status")).to_contain_text("we sent it a code", timeout=30_000)
        page.get_by_label("Code from the email").fill(CODE)
        page.get_by_role("button", name="Continue").click()
        expect(page.get_by_role("heading", level=1)).to_have_text("Choose a new password")
        assert not signed_in(page), "the code alone must not sign anyone in"
        page.get_by_label("New password", exact=True).fill(NEW)
        page.get_by_role("button", name="Save password").click()
        expect(page.get_by_role("heading", level=1)).to_have_text("Password changed")
        assert signed_in(page)
        assert not signed_in(other), "the other browser must be signed out"
        assert account["password"] == NEW
        page.screenshot(path=screenshots / "reset-real-api-390.png")
        page.get_by_role("link", name="Continue to Scout").click()
        expect(page.get_by_role("heading", level=1)).to_contain_text("How will you use Scout?")
        chrome.close()
    for path in ("/auth/v1/recover", "/auth/v1/verify", "/auth/v1/logout"):
        assert path in account["calls"], account["calls"]
    print("reset ok")
finally:
    for server in servers:
        server.terminate()
    for server in servers:
        server.wait(timeout=20)
    supabase.shutdown()
    database.cleanup()
