import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgliteClient, Rewind, SqlStore } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import Fastify from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { registerAccountRoutes, type GoogleAuthConfig, type ResetOptions } from "../src/account-routes.js";
import { Accounts } from "../src/accounts.js";
import { createLimits } from "../src/ai/limits.js";
import { buildApp, SqlCaptures } from "../src/app.js";
import { applyMigrations } from "../src/migrations.js";

const origin = "https://scout.local.test";
const config = { origin, supabaseUrl: "https://example.supabase.co", publishableKey: "test-key", passwordReset: true };
const email = "meera@example.com";
const password = "a-new-synthetic-password";
const lite = new PGlite();
let accounts: Accounts;
beforeAll(async () => { await applyMigrations(lite); accounts = new Accounts(pgliteClient(lite)); }, 60_000);
afterAll(() => lite.close());
beforeEach(() => lite.exec("delete from scout_recoveries; delete from scout_sessions"));

/** Supabase Auth as far as recovery uses it. `fail` makes one endpoint answer with that status and code. */
function supabase() {
  const state = {
    userId: randomUUID(), providers: ["email"], calls: [] as string[], passwords: [] as string[], challenge: "",
    code: randomUUID(), spent: false,
    fail: {} as Partial<Record<"recover" | "health" | "token" | "user", [number, string?]>> & { password?: [number, string?] | "timeout" },
  };
  const failed = (name: keyof typeof state.fail) => {
    const fail = state.fail[name];
    if (fail === "timeout") throw new DOMException("The operation timed out.", "TimeoutError");
    return fail && Response.json({ error_code: fail[1] }, { status: fail[0] });
  };
  const send: typeof fetch = async (url, options) => {
    const target = new URL(String(url));
    const path = target.pathname.replace("/auth/v1/", "");
    state.calls.push(`${options?.method ?? "GET"} ${path}${target.search}`);
    const body = options?.body ? JSON.parse(String(options.body)) : undefined;
    if (path === "recover") {
      state.challenge = body.code_challenge;
      return failed("recover") ?? Response.json({});
    }
    if (path === "health") return failed("health") ?? Response.json({});
    if (path === "token") {
      const refused = failed("token");
      if (refused) return refused;
      if (createHash("sha256").update(body.code_verifier).digest("base64url") !== state.challenge) return Response.json({ error_code: "bad_code_verifier" }, { status: 400 });
      if (state.spent || body.auth_code !== state.code) return Response.json({ error_code: "flow_state_not_found" }, { status: 404 });
      state.spent = true;
      return Response.json({ access_token: "synthetic-recovery-access-token" });
    }
    if (path === "user" && options?.method === "PUT") {
      const refused = failed("password");
      if (!refused) state.passwords.push(body.password);
      return refused ?? Response.json({});
    }
    if (path === "user") return failed("user") ?? Response.json({ id: state.userId, app_metadata: { providers: state.providers } });
    expect(path).toBe("logout");
    return new Response(null, { status: 204 });
  };
  return { state, send };
}

async function scout(reset: ResetOptions = {}, auth: GoogleAuthConfig = config) {
  const logs: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => { logs.push(line); } } } });
  const stub = supabase();
  registerAccountRoutes(app, auth, accounts, stub.send, undefined, { answerFloorMs: 0, ...reset });
  const post = (url: string, payload: object, cookie = "", from = origin) => app.inject({ method: "POST", url, payload, headers: { origin: from, cookie } });
  const get = (url: string, cookie = "") => app.inject({ url, headers: { cookie } });
  const ask = (address = email, cookie = "", returnTo?: string) => post("/v1/auth/recover", { email: address, returnTo }, cookie);
  const open = (query: string, cookie = "") => get(`/v1/auth/recovery/callback?${query}`, cookie);
  const save = (cookie: string, value = password) => post("/v1/auth/recovery/password", { password: value }, cookie);
  return { app, logs, ...stub, post, get, ask, open, save };
}

type Reply = Awaited<ReturnType<Awaited<ReturnType<typeof scout>>["get"]>>;
const setCookies = (reply: Reply) => [reply.headers["set-cookie"] ?? []].flat();
const kept = (reply: Reply) => setCookies(reply).filter((value) => !value.includes("Max-Age=0")).map((value) => value.split(";")[0]!).join("; ");
const page = (state: string) => `${origin}/app/sign-in?signin=reset${state}#`;

/** Ask, then open the emailed link in the same browser: what the password form is submitted with. */
async function ready(s: Awaited<ReturnType<typeof scout>>, returnTo?: string) {
  const asked = await s.ask(email, "", returnTo);
  const opened = await s.open(`code=${s.state.code}`, kept(asked));
  expect(opened.headers.location).toBe(page(""));
  return { asked, opened, cookie: kept(opened) };
}
const sessionsOf = async (userId: string) => (await lite.query("select 1 from scout_sessions where user_id = $1", [userId])).rows.length;

describe("forgot password", () => {
  it("resets the password without signing anyone in first, and ends the account's other sessions", async () => {
    const s = await scout();
    const elsewhere = await accounts.startSession(s.state.userId);
    const somebodyElse = await accounts.startSession(randomUUID());
    const { asked, opened, cookie } = await ready(s, "/app/storyboard?investigation=inv_test");
    expect(s.state.calls[0]).toBe(`POST recover?redirect_to=${encodeURIComponent(`${origin}/v1/auth/recovery/callback`)}`);
    for (const value of [...setCookies(asked), ...setCookies(opened)]) expect(value).toMatch(/^__Host-scout-recovery[\w-]*=[^;]*; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax; Secure$/);
    expect(setCookies(opened).find((value) => value.startsWith("__Host-scout-recovery="))).toContain("Max-Age=600;");
    expect(setCookies(opened).join()).not.toContain("scout-session");
    expect(await sessionsOf(s.state.userId)).toBe(1); // still only the earlier one
    expect((await lite.query<{ sealed: string }>("select sealed from scout_recoveries")).rows[0]!.sealed).not.toContain("synthetic-recovery-access-token");

    const saved = await s.save(cookie);
    expect(saved.json()).toEqual({ status: "signed-in", returnTo: "/app/storyboard?investigation=inv_test" });
    expect(s.state.passwords).toEqual([password]);
    expect(s.state.calls).toContain("POST logout?scope=global");
    expect(await accounts.identify(elsewhere.token)).toBeUndefined();
    expect(await accounts.identify(somebodyElse.token)).toBeDefined();
    expect(await accounts.identify(kept(saved).split("=")[1])).toBe(s.state.userId);
    for (const reply of [asked, opened, saved]) expect(reply.headers["cache-control"]).toBe("private, no-store");
    const written = s.logs.join("") + asked.headers.location + opened.headers.location + saved.body;
    for (const secret of [email, password, s.state.code, "synthetic-recovery-access-token"]) expect(written).not.toContain(secret);
  });

  it("answers the same whether or not the account exists, and not before the floor", async () => {
    const answers = [];
    // Supabase's real replies: an unknown address is 200; only a known one can be throttled or fail to send.
    const outcomes: [number, string?][] = [[200], [429, "over_email_send_rate_limit"], [500, "unexpected_failure"], [400, "email_address_not_authorized"], [504, "request_timeout"]];
    for (const outcome of outcomes) {
      const s = await scout({ answerFloorMs: 60 });
      if (outcome[0] !== 200) s.state.fail.recover = outcome;
      const started = Date.now();
      const reply = await s.ask();
      expect(Date.now() - started).toBeGreaterThanOrEqual(55);
      expect(setCookies(reply)[0]).toContain("__Host-scout-recovery-pkce=");
      answers.push([reply.statusCode, reply.body]);
      expect(s.logs.join("")).not.toContain(email);
    }
    expect(new Set(answers.map((answer) => JSON.stringify(answer)))).toEqual(new Set([JSON.stringify([202, '{"status":"sent"}'])]));
  });

  it("says try again when Supabase is down or out of requests", async () => {
    const s = await scout();
    s.state.fail = { recover: [503], health: [503] };
    const down = await s.ask();
    expect([down.statusCode, down.json().error.code]).toEqual([502, "upstream_unavailable"]);
    s.state.fail = { recover: [429, "over_request_rate_limit"] };
    expect((await s.ask()).statusCode).toBe(429);
  });

  it("refuses a POST from another origin", async () => {
    const s = await scout();
    const { cookie } = await ready(s);
    s.state.calls.length = 0;
    expect((await s.post("/v1/auth/recover", { email }, "", "https://other.example")).statusCode).toBe(403);
    expect((await s.post("/v1/auth/recovery/password", { password }, cookie, "https://other.example")).statusCode).toBe(403);
    expect(s.state.calls).toEqual([]);
    expect((await s.save(cookie)).statusCode).toBe(200);
  });

  it("limits each visitor and each email", async () => {
    const limit = (n: number) => createLimits({ perIpPerMinute: n, dailyCalls: 100 });
    const perEmail = await scout({ perEmail: limit(1) });
    expect((await perEmail.ask()).statusCode).toBe(202);
    expect((await perEmail.ask(" MEERA@example.com ")).statusCode).toBe(429);
    expect((await perEmail.ask("cafe@example.com")).statusCode).toBe(202);
    const perVisitor = await scout({ perVisitor: limit(1), perSave: limit(1) });
    expect((await perVisitor.ask()).statusCode).toBe(202);
    expect((await perVisitor.ask("cafe@example.com")).statusCode).toBe(429);
    expect((await perVisitor.save("")).statusCode).toBe(410);
    expect((await perVisitor.save("")).statusCode).toBe(429);
  });

  it("sends people only to a place inside Scout afterwards", async () => {
    for (const returnTo of ["https://other.example/app", "//other.example/app", "/app/../v1/auth/logout"]) {
      const s = await scout();
      const { cookie } = await ready(s, returnTo);
      expect((await s.save(cookie)).json().returnTo).toBe("/app");
    }
  });

  it("uses the recovery once, only for ten minutes, and only in its own browser", async () => {
    const s = await scout();
    const { asked, cookie } = await ready(s);
    expect((await s.open(`code=${s.state.code}`, kept(asked))).headers.location).toBe(page("-expired"));
    expect((await s.save("")).statusCode).toBe(410);
    const [first, second] = await Promise.all([s.save(cookie), s.save(cookie)]);
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 410]);
    expect(s.state.passwords).toHaveLength(1);

    const late = await scout();
    const { cookie: stale } = await ready(late);
    await lite.exec("update scout_recoveries set expires_at = now() - interval '1 second'");
    expect((await late.save(stale)).statusCode).toBe(410);
    expect(late.state.passwords).toEqual([]);
  });

  it("tells an expired link from another browser from an outage", async () => {
    const s = await scout();
    const asked = await s.ask();
    const browser = kept(asked);
    const code = `code=${s.state.code}`;
    expect((await s.open("error=access_denied&error_code=otp_expired", browser)).headers.location).toBe(page("-expired"));
    expect((await s.open("error=server_error", browser)).headers.location).toBe(page("-unavailable"));
    expect((await s.open(code)).headers.location).toBe(page("-browser"));
    expect(s.state.calls.filter((call) => call.includes("token"))).toEqual([]);

    // Supabase is down when the link opens: the code is kept in a cookie, never in a Scout URL, and tried again.
    s.state.fail.token = [503];
    const outage = await s.open(code, browser);
    expect(outage.headers.location).toBe(page("-retry"));
    expect(setCookies(outage)[0]).toMatch(/^__Host-scout-recovery-code=.*Max-Age=300; HttpOnly/);
    s.state.fail = {};
    expect((await s.get("/v1/auth/recovery/callback", `${browser}; ${kept(outage)}`)).headers.location).toBe(page(""));

    const moved = await scout();
    const earlier = kept(await moved.ask());
    await moved.ask(); // asked again from another browser, with another verifier
    expect((await moved.open(`code=${moved.state.code}`, earlier)).headers.location).toBe(page("-browser"));
  });

  it("keeps the same verifier and destination when a browser asks again, so the first email still works", async () => {
    const s = await scout();
    const first = await s.ask(email, "", "/app/profile");
    const second = await s.ask(email, kept(first), "/app/sign-in");
    expect(setCookies(second)[0]!.split(";")[0]).toBe(setCookies(first)[0]!.split(";")[0]);
  });

  it("adds no password to an account that only uses Google", async () => {
    const s = await scout();
    s.state.providers = ["google"];
    const asked = await s.ask();
    const opened = await s.open(`code=${s.state.code}`, kept(asked));
    expect(opened.headers.location).toBe(page("-google"));
    expect(kept(opened)).toBe("");
    expect(s.state.calls).toContain("POST logout?scope=local");
    expect((await lite.query("select 1 from scout_recoveries")).rows).toEqual([]);
  });

  it("keeps the reset open when the password is refused or Supabase is down, in Scout's own words", async () => {
    const s = await scout();
    const other = await accounts.startSession(s.state.userId);
    const { cookie } = await ready(s);
    expect((await s.save(cookie, "short")).statusCode).toBe(400);
    for (const [fail, status, message] of [
      [[422, "weak_password"], 400, "Choose a longer password that is harder to guess."],
      [[422, "same_password"], 400, "Choose a password different from your old one."],
      [[503], 502, "Password reset is unavailable right now. Try again in a moment."],
    ] as [[number, string?], number, string][]) {
      s.state.fail.password = fail;
      const reply = await s.save(cookie);
      expect([reply.statusCode, reply.json().error.message]).toEqual([status, message]);
    }
    expect(await accounts.identify(other.token)).toBe(s.state.userId); // nothing changed, so nobody is signed out
    s.state.fail = {};
    expect((await s.save(cookie)).statusCode).toBe(200);
  });

  it("is reachable through the whole app, signed out or signed in, despite the workspace check", async () => {
    const db = pgliteClient(lite);
    const stub = supabase();
    const fixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8")) as ReplayFixture;
    const app = await buildApp({ auth: config, accounts, authFetch: stub.send, passwordReset: { answerFloorMs: 0 }, demoProject: "demo", captures: new SqlCaptures(db),
      rewind: new Rewind(new SqlStore(db)), provider: new ReplayProvider(fixture), storeKind: "pglite" });
    const signedIn = `__Host-scout-session=${(await accounts.startSession(randomUUID())).token}`;
    const post = (url: string, payload: object, cookie: string) => app.inject({ method: "POST", url, payload, headers: { origin, cookie } });
    for (const session of ["", signedIn]) {
      stub.state.spent = false;
      const asked = await post("/v1/auth/recover", { email }, session);
      expect(asked.statusCode).toBe(202);
      const opened = await app.inject({ url: `/v1/auth/recovery/callback?code=${stub.state.code}`, headers: { cookie: [kept(asked), session].filter(Boolean).join("; ") } });
      expect(opened.headers.location).toBe(page(""));
      expect((await post("/v1/auth/recovery/password", { password }, [kept(opened), session].filter(Boolean).join("; "))).statusCode).toBe(200);
    }
    await app.close();
  });

  it("ends other sessions when a lost answer may have changed the password, and keeps the reset open", async () => {
    for (const lost of ["timeout", 500] as const) {
      const s = await scout();
      const other = await accounts.startSession(s.state.userId);
      const { cookie } = await ready(s);
      s.state.fail.password = lost === "timeout" ? "timeout" : [lost];
      expect((await s.save(cookie)).statusCode).toBe(502);
      expect(await accounts.identify(other.token)).toBeUndefined();
      s.state.fail = {};
      expect((await s.save(cookie)).statusCode).toBe(200);
    }
  });

  it("is absent until it is switched on", async () => {
    const s = await scout({}, { ...config, passwordReset: false });
    expect((await s.ask()).statusCode).toBe(404);
    expect((await s.open("code=x")).statusCode).toBe(404);
    expect((await s.save("")).statusCode).toBe(404);
    expect((await s.get("/v1/auth/session")).json()).toEqual({ enabled: true, signedIn: false });
  });
});
