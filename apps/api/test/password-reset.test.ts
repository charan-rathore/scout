import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { pgliteClient, Rewind, SqlStore } from "@scout/rewind";
import Fastify from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { registerAccountRoutes, resetLimits, type GoogleAuthConfig, type ResetOptions } from "../src/account-routes.js";
import { Accounts } from "../src/accounts.js";
import { createLimits, createSqlLimits } from "../src/ai/limits.js";
import { buildApp, SqlCaptures } from "../src/app.js";
import { applyMigrations } from "../src/migrations.js";

const origin = "https://scout.local.test";
const config = { origin, supabaseUrl: "https://example.supabase.co", publishableKey: "test-key", passwordReset: true };
const email = "meera@example.com";
const password = "a-new-synthetic-password";
const code = "482913";
const accessToken = "synthetic-recovery-access-token";
const wrongCode = "That code isn’t right, or it has expired.";
const lite = new PGlite();
let accounts: Accounts;
beforeAll(async () => { await applyMigrations(lite); accounts = new Accounts(pgliteClient(lite)); }, 60_000);
afterAll(() => lite.close());
beforeEach(() => lite.exec("delete from scout_recoveries; delete from scout_sessions"));

type Fail = [number, string?] | "timeout";
/** Supabase Auth as far as recovery uses it. `fail` makes one endpoint answer with that status and code. */
function supabase() {
  const state = {
    userId: randomUUID(), providers: ["email"], calls: [] as string[], passwords: [] as string[], current: "the-old-password", spent: false,
    fail: {} as Partial<Record<"recover" | "health" | "verify" | "user" | "password", Fail>>,
    /** A save that Supabase applies and then never answers. */
    loseAnswer: false,
  };
  const failed = (name: keyof typeof state.fail) => {
    const fail = state.fail[name];
    if (fail === "timeout") throw new DOMException("The operation timed out.", "TimeoutError");
    return fail && Response.json({ error_code: fail[1] }, { status: fail[0] });
  };
  const timeout = () => { throw new DOMException("The operation timed out.", "TimeoutError"); };
  const send: typeof fetch = async (url, options) => {
    const path = new URL(String(url)).pathname.replace("/auth/v1/", "");
    state.calls.push(`${options?.method ?? "GET"} ${path}${new URL(String(url)).search}`);
    const body = options?.body ? JSON.parse(String(options.body)) : undefined;
    if (path === "recover") { state.spent = false; return failed("recover") ?? Response.json({}); }
    if (path === "health") return failed("health") ?? Response.json({});
    if (path === "verify") {
      const refused = failed("verify");
      if (refused) return refused;
      if (state.spent || body.type !== "recovery" || body.email !== email || body.token !== code) return Response.json({ error_code: "otp_expired" }, { status: 403 });
      state.spent = true;
      return Response.json({ access_token: accessToken });
    }
    if (path === "user" && options?.method === "PUT") {
      const refused = failed("password");
      if (refused) return refused;
      if (body.password === state.current) return Response.json({ error_code: "same_password" }, { status: 422 });
      state.current = body.password;
      state.passwords.push(body.password);
      return state.loseAnswer ? timeout() : Response.json({});
    }
    if (path === "user") return failed("user") ?? Response.json({ id: state.userId, app_metadata: { providers: state.providers } });
    expect(path).toBe("logout");
    return new Response(null, { status: 204 });
  };
  return { state, send };
}

const open = () => createLimits({ perIpPerMinute: 1000, dailyCalls: 1000 });
const unlimited = () => ({ perVisitor: open(), perEmail: open(), guessesPerVisitor: open(), guessesPerEmail: open(), perSave: open() });

async function scout(reset: ResetOptions = {}, auth: GoogleAuthConfig = config) {
  const logs: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => { logs.push(line); } } } });
  const stub = supabase();
  registerAccountRoutes(app, auth, accounts, stub.send, undefined, { answerFloorMs: 0, ...unlimited(), ...reset });
  const post = (url: string, payload: object, cookie = "", from = origin) => app.inject({ method: "POST", url, payload, headers: { origin: from, cookie } });
  const ask = (address = email, cookie = "", returnTo?: string) => post("/v1/auth/recover", { email: address, returnTo }, cookie);
  const enter = (cookie: string, value = code) => post("/v1/auth/recovery/code", { code: value }, cookie);
  const save = (cookie: string, value = password) => post("/v1/auth/recovery/password", { password: value }, cookie);
  return { app, logs, ...stub, post, ask, enter, save };
}

type Reply = Awaited<ReturnType<Awaited<ReturnType<typeof scout>>["ask"]>>;
const setCookies = (reply: Reply) => [reply.headers["set-cookie"] ?? []].flat();
const kept = (reply: Reply) => setCookies(reply).filter((value) => !value.includes("Max-Age=0")).map((value) => value.split(";")[0]!).join("; ");
const answer = (reply: Reply) => [reply.statusCode, reply.json().error?.message ?? reply.json().status];

/** Ask, then type the emailed code: what the new password is submitted with. */
async function ready(s: Awaited<ReturnType<typeof scout>>, returnTo?: string) {
  const asked = await s.ask(email, "", returnTo);
  const entered = await s.enter(kept(asked));
  expect(answer(entered)).toEqual([200, "verified"]);
  return { asked, entered, cookie: kept(entered) };
}
const sessionsOf = async (userId: string) => (await lite.query("select 1 from scout_sessions where user_id = $1", [userId])).rows.length;

describe("forgot password", () => {
  it("resets with a typed code, signing nobody in first, and ends the account's other sessions", async () => {
    const s = await scout();
    const elsewhere = await accounts.startSession(s.state.userId);
    const somebodyElse = await accounts.startSession(randomUUID());
    const { asked, entered, cookie } = await ready(s, "/app/storyboard?investigation=inv_test");
    expect(asked.json()).toEqual({ status: "sent", resendSeconds: 60 });
    expect(s.state.calls.slice(0, 3)).toEqual(["POST recover", "POST verify", "GET user"]); // no redirect, no link
    for (const value of [...setCookies(asked), ...setCookies(entered)]) expect(value).toMatch(/^__Host-scout-recovery=[\w-]{43}; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax; Secure$/);
    expect(setCookies(asked)[0]).toContain("Max-Age=900;");
    expect(setCookies(entered)[0]).toContain("Max-Age=600;");
    expect(kept(entered)).not.toBe(kept(asked));
    expect(await sessionsOf(s.state.userId)).toBe(1); // still only the earlier one
    expect((await lite.query<{ sealed: string }>("select sealed from scout_recoveries")).rows.map((row) => row.sealed).join()).not.toContain(accessToken);

    const saved = await s.save(cookie);
    expect(saved.json()).toEqual({ status: "signed-in", returnTo: "/app/storyboard?investigation=inv_test" });
    expect(s.state.passwords).toEqual([password]);
    expect(s.state.calls).toContain("POST logout?scope=global");
    expect(await accounts.identify(elsewhere.token)).toBeUndefined();
    expect(await accounts.identify(somebodyElse.token)).toBeDefined();
    expect(await accounts.identify(kept(saved).split("=")[1])).toBe(s.state.userId);
    for (const reply of [asked, entered, saved]) expect(reply.headers["cache-control"]).toBe("private, no-store");
    const written = s.logs.join("") + asked.body + entered.body + saved.body;
    for (const secret of [email, password, code, accessToken]) expect(written).not.toContain(secret);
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
      expect(setCookies(reply)[0]).toContain("__Host-scout-recovery=");
      answers.push([reply.statusCode, reply.body]);
      expect(s.logs.join("")).not.toContain(email);
    }
    expect(new Set(answers.map((one) => JSON.stringify(one)))).toEqual(new Set([JSON.stringify([202, '{"status":"sent","resendSeconds":60}'])]));
    // and a code typed for an address without an account reads like any wrong code
    const s = await scout();
    const unknown = kept(await s.ask("nobody@example.com"));
    const known = kept(await s.ask());
    expect(answer(await s.enter(unknown))).toEqual(answer(await s.enter(known, "000000")));
  });

  it("says try again when Supabase is down or out of requests, without using up a guess", async () => {
    const s = await scout();
    s.state.fail = { recover: [503], health: [503] };
    const down = await s.ask();
    expect([down.statusCode, down.json().error.code]).toEqual([502, "upstream_unavailable"]);
    s.state.fail = { recover: [429, "over_request_rate_limit"] };
    expect((await s.ask()).statusCode).toBe(429);
    s.state.fail = {};
    const cookie = kept(await s.ask());
    for (const [fail, status] of [[[503], 502], ["timeout", 502], [[429, "over_request_rate_limit"], 429]] as [Fail, number][]) {
      s.state.fail.verify = fail;
      for (let i = 0; i < 3; i++) expect((await s.enter(cookie)).statusCode).toBe(status);
    }
    s.state.fail = {};
    expect(answer(await s.enter(cookie))).toEqual([200, "verified"]);
  });

  it("allows five guesses at a code, also when they arrive together", async () => {
    const s = await scout();
    const cookie = kept(await s.ask());
    for (let i = 0; i < 4; i++) expect(answer(await s.enter(cookie, "000000"))).toEqual([400, wrongCode]);
    const fifth = await s.enter(cookie, "000000");
    expect(answer(fifth)).toEqual([410, "Ask for a new code."]);
    expect(setCookies(fifth)[0]).toContain("Max-Age=0");
    expect((await s.enter(cookie)).statusCode).toBe(410); // the right code is too late

    const burst = await scout();
    const second = kept(await burst.ask());
    await Promise.all(Array.from({ length: 12 }, () => burst.enter(second, "000000")));
    expect(burst.state.calls.filter((call) => call === "POST verify")).toHaveLength(5);
  });

  it("caps guesses for one email across new codes and browsers, and for one visitor, by the day", async () => {
    let now = Date.parse("2026-12-26T10:00:00Z");
    const clock = () => now;
    const perEmail = await scout({ guessesPerEmail: createSqlLimits(pgliteClient(lite), { ...resetLimits.guessesPerEmail, now: clock }) });
    let guesses = 0;
    for (let request = 0; request < 6; request++) {
      const cookie = kept(await perEmail.ask());
      for (let i = 0; i < 5; i++) guesses += (await perEmail.enter(cookie, "000000")).statusCode === 429 ? 0 : 1;
      now += 60_000;
    }
    expect(guesses).toBe(20);
    expect(perEmail.state.calls.filter((call) => call === "POST verify")).toHaveLength(20);
    // the address is what is counted, however it is typed
    expect((await perEmail.enter(kept(await perEmail.ask(" MEERA@example.com ")))).statusCode).toBe(429);

    const perVisitor = await scout({ guessesPerVisitor: createLimits({ ...resetLimits.guessesPerVisitor, now: clock }) });
    let allowed = 0;
    for (let i = 0; i < 70; i++, now += 10_000) allowed += (await perVisitor.enter("", "000000")).statusCode === 410 ? 1 : 0;
    expect(allowed).toBe(50);
  });

  it("limits how often a code can be asked for and a password saved", async () => {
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

  it("refuses a POST from another origin", async () => {
    const s = await scout();
    const cookie = kept(await s.ask());
    s.state.calls.length = 0;
    for (const [url, payload] of [["/v1/auth/recover", { email }], ["/v1/auth/recovery/code", { code }], ["/v1/auth/recovery/password", { password }]] as const) {
      expect((await s.post(url, payload, cookie, "https://other.example")).statusCode).toBe(403);
    }
    expect(s.state.calls).toEqual([]);
    expect(answer(await s.enter(cookie, "482 913"))).toEqual([200, "verified"]); // a pasted code with a space
  });

  it("sends people only to a place inside Scout afterwards", async () => {
    for (const returnTo of ["https://other.example/app", "//other.example/app", "/app/../v1/auth/logout"]) {
      const s = await scout();
      const { cookie } = await ready(s, returnTo);
      expect((await s.save(cookie)).json().returnTo).toBe("/app");
    }
  });

  it("keeps each step to its own browser, once, and only for a while", async () => {
    const s = await scout();
    const asked = await s.ask();
    expect((await s.enter("")).statusCode).toBe(410); // the right code in a browser that did not ask
    expect((await s.save(kept(asked))).statusCode).toBe(410); // asking is not permission to set a password
    const entered = await s.enter(kept(asked));
    expect((await s.enter(kept(asked))).statusCode).toBe(410);
    const [first, second] = await Promise.all([s.save(kept(entered)), s.save(kept(entered))]);
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 410]);
    expect(s.state.passwords).toHaveLength(1);

    const late = await scout();
    const unused = kept(await late.ask());
    await lite.exec("update scout_recoveries set expires_at = now() - interval '1 second'");
    expect((await late.enter(unused)).statusCode).toBe(410);
    const { cookie } = await ready(late);
    await lite.exec("update scout_recoveries set expires_at = now() - interval '1 second'");
    expect((await late.save(cookie)).statusCode).toBe(410);
    expect(late.state.passwords).toEqual([]);

    const again = await scout();
    const before = kept(await again.ask());
    await again.ask(email, before); // asking again replaces the browser's earlier request
    expect((await again.enter(before)).statusCode).toBe(410);
  });

  it("adds no password to an account that only uses Google", async () => {
    const s = await scout();
    s.state.providers = ["google"];
    const reply = await s.enter(kept(await s.ask()));
    expect(answer(reply)).toEqual([200, "google"]);
    expect(kept(reply)).toBe("");
    expect(s.state.calls).toContain("POST logout?scope=local");
    expect((await lite.query("select 1 from scout_recoveries")).rows).toEqual([]);
  });

  it("keeps the reset open when the password is refused or Supabase is down, in Scout's own words", async () => {
    const s = await scout();
    const other = await accounts.startSession(s.state.userId);
    const { cookie } = await ready(s);
    expect((await s.save(cookie, "short")).statusCode).toBe(400);
    expect(answer(await s.save(cookie, s.state.current))).toEqual([400, "Choose a password different from your old one."]);
    for (const [fail, status, message] of [
      [[422, "weak_password"], 400, "Choose a longer password that is harder to guess."],
      [[503], 502, "Password reset is unavailable right now. Try again in a moment."],
    ] as [Fail, number, string][]) {
      s.state.fail.password = fail;
      expect(answer(await s.save(cookie))).toEqual([status, message]);
    }
    expect(await accounts.identify(other.token)).toBe(s.state.userId); // nothing changed, so nobody is signed out
    s.state.fail = {};
    expect((await s.save(cookie)).statusCode).toBe(200);
  });

  it("treats a save with no answer as unknown: ends other sessions, and the same password then finishes", async () => {
    for (const applied of [true, false]) {
      const s = await scout();
      const other = await accounts.startSession(s.state.userId);
      const { cookie } = await ready(s);
      if (applied) s.state.loseAnswer = true;
      else s.state.fail.password = "timeout";
      expect((await s.save(cookie)).statusCode).toBe(502);
      expect(await accounts.identify(other.token)).toBeUndefined();
      s.state.loseAnswer = false;
      s.state.fail = {};
      expect(answer(await s.save(cookie))).toEqual([200, "signed-in"]);
      expect(s.state.current).toBe(password);
    }
    // only the password that was sent counts as done: the old one is still refused
    const s = await scout();
    const { cookie } = await ready(s);
    s.state.fail.password = "timeout";
    await s.save(cookie);
    s.state.fail = {};
    expect((await s.save(cookie, s.state.current)).statusCode).toBe(400);
  });

  it("is reachable through the whole app, signed out or signed in, despite the workspace check", async () => {
    const db = pgliteClient(lite);
    const stub = supabase();
    const fixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8")) as ReplayFixture;
    const app = await buildApp({ auth: config, accounts, authFetch: stub.send, passwordReset: { answerFloorMs: 0, ...unlimited() }, demoProject: "demo",
      captures: new SqlCaptures(db), rewind: new Rewind(new SqlStore(db)), provider: new ReplayProvider(fixture), storeKind: "pglite" });
    const signedIn = `__Host-scout-session=${(await accounts.startSession(randomUUID())).token}`;
    const post = (url: string, payload: object, ...cookies: string[]) => app.inject({ method: "POST", url, payload, headers: { origin, cookie: cookies.filter(Boolean).join("; ") } });
    for (const [session, next] of [["", "first-synthetic-password"], [signedIn, "second-synthetic-password"]] as const) {
      const asked = await post("/v1/auth/recover", { email }, session);
      expect(asked.statusCode).toBe(202);
      const entered = await post("/v1/auth/recovery/code", { code }, kept(asked), session);
      expect(entered.statusCode).toBe(200);
      expect((await post("/v1/auth/recovery/password", { password: next }, kept(entered), session)).statusCode).toBe(200);
    }
    await app.close();
  });

  it("is absent until it is switched on", async () => {
    const s = await scout({}, { ...config, passwordReset: false });
    expect((await s.ask()).statusCode).toBe(404);
    expect((await s.enter("")).statusCode).toBe(404);
    expect((await s.save("")).statusCode).toBe(404);
    expect((await s.app.inject({ url: "/v1/auth/session" })).json()).toEqual({ enabled: true, signedIn: false });
  });
});
