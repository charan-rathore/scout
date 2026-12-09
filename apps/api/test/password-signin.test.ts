import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { Rewind, SqlStore, pgliteClient } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { describe, expect, it } from "vitest";
import { Accounts } from "../src/accounts.js";
import { buildApp, SqlCaptures } from "../src/app.js";
import { applyMigrations } from "../src/migrations.js";
import { SqlProfiles } from "../src/profiles.js";
import { SqlStoryboards } from "../src/storyboards.js";

const fixture = (path: string) => JSON.parse(readFileSync(new URL(`../../../packages/${path}`, import.meta.url), "utf8"));
const origin = "https://scout.local.test";
const config = { origin, supabaseUrl: "https://example.supabase.co", publishableKey: "test-key" };

/** Supabase stand-in for password sign-in and the one-time confirmation code exchange. */
function mockSupabase({ confirmation = false } = {}) {
  const accounts = new Map<string, { id: string; password: string; confirmed: boolean }>();
  const confirmationLinks = new Map<string, { redirectTo: string | null; challenge: string }>();
  const codes = new Map<string, { userId: string; challenge: string }>();
  const tokens = new Map<string, string>();
  const calls: string[] = [];
  let down = false;
  let outage: { path: string; status: number } | undefined;
  const send: typeof fetch = async (url, options) => {
    if (down) throw new Error("network down");
    const target = new URL(String(url));
    if (outage && target.pathname === outage.path) return new Response("upstream error", { status: outage.status });
    expect(target.origin).toBe(config.supabaseUrl);
    expect(new Headers(options?.headers).get("apikey")).toBe(config.publishableKey);
    calls.push(target.pathname);
    if (target.pathname === "/auth/v1/signup") {
      const { email, password, code_challenge } = JSON.parse(String(options?.body));
      if (password === "password") return Response.json({ error_code: "weak_password", msg: "Password is known to be weak" }, { status: 422 });
      const known = accounts.get(email);
      if (!known) accounts.set(email, { id: randomUUID(), password, confirmed: !confirmation });
      const account = accounts.get(email)!;
      if (!account.confirmed) {
        confirmationLinks.set(email, { redirectTo: target.searchParams.get("redirect_to"), challenge: code_challenge });
        return Response.json({ id: account.id, email });
      }
      const token = randomUUID();
      tokens.set(token, account.id);
      return Response.json({ access_token: token, user: { id: account.id } });
    }
    if (target.pathname === "/auth/v1/token") {
      if (target.searchParams.get("grant_type") === "pkce") {
        const { auth_code, code_verifier } = JSON.parse(String(options?.body));
        const code = codes.get(auth_code);
        if (!code || createHash("sha256").update(code_verifier).digest("base64url") !== code.challenge) {
          return new Response(null, { status: 400 });
        }
        codes.delete(auth_code);
        const token = randomUUID();
        tokens.set(token, code.userId);
        return Response.json({ access_token: token });
      }
      expect(target.searchParams.get("grant_type")).toBe("password");
      const { email, password } = JSON.parse(String(options?.body));
      const account = accounts.get(email);
      if (!account || account.password !== password) return Response.json({ error_code: "invalid_credentials" }, { status: 400 });
      if (!account.confirmed) return Response.json({ error_code: "email_not_confirmed" }, { status: 400 });
      const token = randomUUID();
      tokens.set(token, account.id);
      return Response.json({ access_token: token });
    }
    expect(target.pathname).toBe("/auth/v1/user");
    const id = tokens.get(new Headers(options?.headers).get("authorization")?.slice(7) ?? "");
    return id ? Response.json({ id, is_anonymous: false }) : new Response(null, { status: 401 });
  };
  return { accounts, calls, send, confirm: (email: string) => {
    const account = accounts.get(email)!;
    const { redirectTo, challenge } = confirmationLinks.get(email)!;
    account.confirmed = true;
    const code = randomUUID();
    codes.set(code, { userId: account.id, challenge });
    const callback = new URL(redirectTo ?? origin);
    callback.searchParams.set("code", code);
    return callback;
  }, setDown: (value: boolean) => { down = value; },
    /** Supabase answers this path with an HTTP error (not a thrown network error), as it does during an outage. */
    failWith: (path: string, status: number) => { outage = { path, status }; } };
}

async function withApp(run: (app: Awaited<ReturnType<typeof buildApp>>, supabase: ReturnType<typeof mockSupabase>) => Promise<void>, options?: { confirmation?: boolean }) {
  const lite = new PGlite();
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  try {
    await applyMigrations(lite);
    const db = pgliteClient(lite);
    const supabase = mockSupabase(options);
    app = await buildApp({ auth: config, accounts: new Accounts(db), authFetch: supabase.send, rewind: new Rewind(new SqlStore(db)),
      provider: new ReplayProvider(fixture("research/fixtures/synthetic-sunscreen.json") as ReplayFixture),
      storeKind: "pglite", captures: new SqlCaptures(db), profiles: new SqlProfiles(db), storyboards: new SqlStoryboards(db) });
    await run(app, supabase);
  } finally {
    await app?.close();
    await lite.close();
  }
}

type App = Awaited<ReturnType<typeof buildApp>>;
const post = (app: App, payload: Record<string, unknown>, headers: Record<string, string> = { origin }) =>
  app.inject({ method: "POST", url: "/v1/auth/password", headers, payload });
const cookieOf = (response: { headers: Record<string, unknown> }) => String(response.headers["set-cookie"]).split(";")[0]!;
const signedIn = async (app: App, cookie: string) => (await app.inject({ url: "/v1/auth/session", headers: { cookie } })).json().signedIn;

describe("email and password sign-in", () => {
  it("creates an account, signs in with the same password, and keeps the return page inside the app", async () => {
    await withApp(async (app, supabase) => {
      const created = await post(app, { mode: "signup", email: "  Meera@Example.com ", password: "block-print-2026", returnTo: "/app/storyboard?x=1" });
      expect(created.statusCode).toBe(200);
      expect(created.json()).toEqual({ status: "signed-in", returnTo: "/app/storyboard?x=1" });
      expect(created.headers["cache-control"]).toBe("private, no-store");
      expect(await signedIn(app, cookieOf(created))).toBe(true);
      expect([...supabase.accounts.keys()]).toEqual(["meera@example.com"]); // one account per address, whatever the capitals

      const again = await post(app, { mode: "signin", email: "meera@example.com", password: "block-print-2026", returnTo: "https://evil.example/app" });
      expect(again.statusCode).toBe(200);
      expect(again.json().returnTo).toBe("/app");
      expect(await signedIn(app, cookieOf(again))).toBe(true);
    });
  });

  it("says the same thing for a wrong password and an unknown email, and sets no session", async () => {
    await withApp(async (app) => {
      await post(app, { mode: "signup", email: "owner@example.com", password: "correct-horse-1" });
      const wrong = await post(app, { mode: "signin", email: "owner@example.com", password: "not-the-password" });
      const unknown = await post(app, { mode: "signin", email: "nobody@example.com", password: "not-the-password" });
      expect([wrong.statusCode, unknown.statusCode]).toEqual([401, 401]);
      expect(wrong.json()).toEqual(unknown.json());
      expect(wrong.headers["set-cookie"]).toBeUndefined();
    });
  });

  it("ends the session the browser already had when a different account signs in", async () => {
    await withApp(async (app) => {
      const first = await post(app, { mode: "signup", email: "a@example.com", password: "first-account-1" });
      const old = cookieOf(first);
      const second = await post(app, { mode: "signup", email: "b@example.com", password: "second-account-1" }, { origin, cookie: old });
      expect(await signedIn(app, old)).toBe(false);
      expect(await signedIn(app, cookieOf(second))).toBe(true);
    });
  });

  it("turns a confirmation link into a Scout session in the browser that signed up", async () => {
    await withApp(async (app, supabase) => {
      const returnTo = "/app/storyboard?x=1";
      const created = await post(app, { mode: "signup", email: "new@example.com", password: "needs-confirming-1", returnTo });
      expect(created.statusCode).toBe(202);
      expect(created.json()).toEqual({ status: "confirm" });
      const verifierCookie = cookieOf(created);
      expect(verifierCookie).toMatch(/^__Host-scout-email-pkce=/);
      expect(created.headers["set-cookie"]).toContain("HttpOnly");
      expect(await signedIn(app, verifierCookie)).toBe(false);

      const early = await post(app, { mode: "signin", email: "new@example.com", password: "needs-confirming-1" });
      expect(early.statusCode).toBe(401);
      expect(early.json().error.message).toMatch(/confirm your email/i);

      const callback = supabase.confirm("new@example.com");
      expect(callback.pathname).toBe("/v1/auth/callback");
      const url = callback.pathname + callback.search;
      const unbound = await app.inject({ url });
      expect(unbound.headers.location).toBe(`${origin}/app/sign-in?signin=email-confirmation`);
      expect(String(unbound.headers["set-cookie"])).not.toContain("scout-session");

      const finished = await app.inject({ url, headers: { cookie: verifierCookie } });
      expect(finished.headers.location).toBe(origin + returnTo);
      const cookies = finished.headers["set-cookie"] as string[];
      expect(cookies.find((value) => value.startsWith("__Host-scout-email-pkce="))).toContain("Max-Age=0");
      const sessionCookie = cookies.find((value) => value.startsWith("__Host-scout-session="))!.split(";")[0]!;
      expect(await signedIn(app, sessionCookie)).toBe(true);
      const repeated = await app.inject({ url, headers: { cookie: verifierCookie } });
      expect(repeated.headers["set-cookie"]).not.toContainEqual(expect.stringContaining("scout-session"));

      const later = await post(app, { mode: "signin", email: "new@example.com", password: "needs-confirming-1" });
      expect(later.statusCode).toBe(200);
      expect(await signedIn(app, cookieOf(later))).toBe(true);
    }, { confirmation: true });
  });

  it("refuses anything that did not come from Scout's own page, and bad input before calling Supabase", async () => {
    await withApp(async (app, supabase) => {
      const body = { mode: "signup", email: "ok@example.com", password: "long-enough-1" };
      expect((await post(app, body, {})).statusCode).toBe(403);
      expect((await post(app, body, { origin: "https://evil.example" })).statusCode).toBe(403);
      expect((await post(app, { ...body, email: "not an email" })).statusCode).toBe(400);
      expect((await post(app, { ...body, password: "short" })).statusCode).toBe(400);
      expect((await post(app, { ...body, password: "x".repeat(73) })).statusCode).toBe(400);
      expect((await post(app, { ...body, mode: "reset" })).statusCode).toBe(400);
      expect(supabase.calls).toEqual([]);
    });
  });

  it("reports a Supabase 5xx as an outage, never as a wrong password or a bad email", async () => {
    await withApp(async (app, supabase) => {
      await post(app, { mode: "signup", email: "valid@example.com", password: "correct-horse-1" });
      for (const [path, mode] of [["/auth/v1/token", "signin"], ["/auth/v1/signup", "signup"]] as const) {
        for (const status of [500, 503]) {
          supabase.failWith(path, status);
          const result = await post(app, { mode, email: "valid@example.com", password: "correct-horse-1" });
          expect(result.statusCode).toBe(502);
          expect(result.json().error).toMatchObject({ code: "upstream_unavailable" });
          expect(result.json().error.message).toMatch(/try again/i);
          expect(result.headers["set-cookie"]).toBeUndefined();
        }
      }
      // the password was right and the token was issued, but the identity lookup is down
      supabase.failWith("/auth/v1/user", 503);
      const identity = await post(app, { mode: "signin", email: "valid@example.com", password: "correct-horse-1" });
      expect(identity.statusCode).toBe(502);
      expect(identity.headers["set-cookie"]).toBeUndefined();
      // a 4xx is still a credentials answer
      supabase.failWith("/auth/v1/token", 400);
      expect((await post(app, { mode: "signin", email: "valid@example.com", password: "correct-horse-1" })).statusCode).toBe(401);
    });
  });

  it("turns Supabase's weak-password and outage answers into plain messages", async () => {
    await withApp(async (app, supabase) => {
      const weak = await post(app, { mode: "signup", email: "weak@example.com", password: "password" });
      expect(weak.statusCode).toBe(400);
      expect(weak.json().error.message).toMatch(/harder to guess/i);
      supabase.setDown(true);
      const down = await post(app, { mode: "signin", email: "weak@example.com", password: "whatever-123" });
      expect(down.statusCode).toBe(502);
      expect(down.json().error.message).toMatch(/try again/i);
    });
  });

});
