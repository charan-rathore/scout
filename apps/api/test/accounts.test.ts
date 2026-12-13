import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { Rewind, SqlStore, pgliteClient } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { createReplayTools, type OnboardingFixture } from "@scout/onboarding";
import { describe, expect, it } from "vitest";
import { Accounts } from "../src/accounts.js";
import { buildApp, SqlCaptures } from "../src/app.js";
import { applyMigrations } from "../src/migrations.js";
import { SqlProfiles } from "../src/profiles.js";
import { SqlStoryboards } from "../src/storyboards.js";
import { signSession } from "../src/phone.js";

const fixture = (path: string) => JSON.parse(readFileSync(new URL(`../../../packages/${path}`, import.meta.url), "utf8"));
const origin = "https://scout.local.test";
const config = { origin, supabaseUrl: "https://example.supabase.co", publishableKey: "test-key" };
const legacyProject = "u-12345678901234567890";
const draftUrl = "/app/storyboard?investigation=inv_test&revision=1";
const users = [randomUUID(), randomUUID(), randomUUID()];
const phoneSecret = "synthetic-phone-route-test-secret";
type App = Awaited<ReturnType<typeof buildApp>>;

function mockSupabase() {
  const challenges = new Map<string, { user: string; challenge: string }>();
  const validTokens = new Set<string>();
  const send: typeof fetch = async (url, options) => {
    const target = new URL(String(url));
    expect(target.origin).toBe(config.supabaseUrl);
    const headers = new Headers(options?.headers);
    expect(headers.get("apikey")).toBe(config.publishableKey);
    if (target.pathname === "/auth/v1/token") {
      expect(target.searchParams.get("grant_type")).toBe("pkce");
      const { auth_code, code_verifier } = JSON.parse(String(options?.body));
      const expected = challenges.get(auth_code);
      if (!expected || expected.challenge !== createHash("sha256").update(code_verifier).digest("base64url")) return new Response(null, { status: 400 });
      challenges.delete(auth_code);
      validTokens.add(expected.user);
      return Response.json({ access_token: expected.user });
    }
    expect(target.pathname).toBe("/auth/v1/user");
    const user = headers.get("authorization")?.slice(7);
    return user && validTokens.delete(user) ? Response.json({ id: user, is_anonymous: false }) : new Response(null, { status: 401 });
  };
  return { challenges, send };
}

describe("Google accounts and saved workspace ownership", () => {
  it("isolates three account types, keeps legacy storyboard links, and rejects a second claim", async () => {
    const lite = new PGlite();
    const instances: App[] = [];
    try {
      await applyMigrations(lite);
      const db = pgliteClient(lite);
      const accounts = new Accounts(db);
      const google = mockSupabase();
      const make = async (auth?: typeof config) => {
        const app = await buildApp({ auth, accounts, authFetch: google.send, phoneSecret, rewind: new Rewind(new SqlStore(db)),
          provider: new ReplayProvider(fixture("research/fixtures/synthetic-sunscreen.json") as ReplayFixture),
          onboardingTools: createReplayTools(fixture("onboarding/fixtures/sample-business.json") as OnboardingFixture),
          replayCreativeSample: true, storeKind: "pglite", captures: new SqlCaptures(db),
          profiles: new SqlProfiles(db), storyboards: new SqlStoryboards(db) });
        instances.push(app);
        return app;
      };
      const legacy = await make();
      const oldHeader = { "x-scout-project": legacyProject };
      const profile = await legacy.inject({ method: "POST", url: "/v1/business/profile", headers: oldHeader,
        payload: { link: "https://masalaandco.example/" } });
      expect(profile.statusCode).toBe(201);
      const created = await legacy.inject({ method: "POST", url: "/v1/investigations", headers: oldHeader,
        payload: { text: "find similar sunscreen ads and what customers say about white cast", idempotencyKey: "before-account-login" } });
      expect(created.statusCode).toBe(201);
      const id: string = created.json().investigation.id;
      const resource = `/v1/investigations/${id}`;
      const boardUrl = `${resource}/storyboard?revision=1`;
      await expect.poll(async () => (await legacy.inject({ url: resource, headers: oldHeader })).json().run.status).toBe("completed");
      const first = await legacy.inject({ method: "POST", url: `${resource}/storyboard`, headers: oldHeader, payload: { revision: 1, language: "hi-IN" } });
      expect(first.statusCode).toBe(201);
      expect(first.json().grounding.verified).toBeGreaterThan(0);
      const revision = await legacy.inject({ method: "POST", url: `${resource}/revise`, headers: oldHeader, payload: {
        text: "Actually, focus on products below ₹500, but keep the earlier customer research.", baseRevision: 1, idempotencyKey: "before-account-login-rev2",
      } });
      expect(revision.statusCode).toBe(201);
      await expect.poll(async () => (await legacy.inject({ url: resource, headers: oldHeader })).json().run.status).toBe("completed");
      const second = await legacy.inject({ method: "POST", url: `${resource}/storyboard`, headers: oldHeader, payload: { revision: 2 } });
      expect(second.statusCode).toBe(201);

      const app = await make(config);
      const sessionUrl = "/v1/auth/session";
      const workspaceUrl = "/v1/auth/workspaces";
      const login = async (user: string, returnTo = draftUrl) => {
        const begin = await app.inject({ url: `/v1/auth/google?${new URLSearchParams({ returnTo })}` });
        expect(begin.statusCode).toBe(302);
        const redirect = new URL(begin.headers.location!);
        expect(redirect.origin).toBe(config.supabaseUrl);
        expect(redirect.searchParams.get("provider")).toBe("google");
        expect(redirect.searchParams.get("code_challenge_method")).toBe("s256");
        expect(redirect.searchParams.get("redirect_to")).toBe(`${origin}/v1/auth/callback`);
        // Google shows its account chooser even when it remembers who signed in last
        expect(redirect.searchParams.get("prompt")).toBe("select_account");
        const code = randomUUID();
        google.challenges.set(code, { user, challenge: redirect.searchParams.get("code_challenge")! });
        const callbackUrl = `/v1/auth/callback?code=${code}`;
        const verifier = String(begin.headers["set-cookie"]).split(";")[0]!;
        const unbound = await app.inject({ url: callbackUrl });
        expect(unbound.headers.location).toBe(`${origin}/app?signin=failed`);
        const finish = await app.inject({ url: callbackUrl, headers: { cookie: verifier } });
        const cookies = finish.headers["set-cookie"] as string[];
        expect(finish.headers.location).toBe(new URL(returnTo.startsWith("/app") ? returnTo : "/app", origin).href);
        expect(cookies[1]).toMatch(/^__Host-scout-session=.*HttpOnly; SameSite=Lax; Secure$/);
        expect((await app.inject({ url: callbackUrl, headers: { cookie: verifier } })).headers.location).toContain("signin=failed");
        return cookies[1]!.split(";")[0]!;
      };
      const [a, b, c] = [await login(users[0]!), await login(users[1]!, "//other.example/app"), await login(users[2]!)];
      const draft = { requestId: randomUUID(), accountType: "business", name: "Imported business", language: "hi-IN", goal: "First reel", legacyProject };
      const add = (cookie: string, payload: Record<string, unknown>, requestOrigin = origin) =>
        app.inject({ method: "POST", url: workspaceUrl, headers: { cookie, origin: requestOrigin }, payload });
      const read = (cookie: string) => app.inject({ url: sessionUrl, headers: { cookie } });
      const access = (cookie: string, projectId: string, url: string) => app.inject({ url, headers: { cookie, "x-scout-project": projectId } });
      expect((await read("")).json()).toEqual({ enabled: true, signedIn: false });
      // The setup voice guide (VOICE-ONB) is for a signed-in account that has no workspace yet, and nobody else.
      const guide = (cookie: string, from = origin) => app.inject({ method: "POST", url: "/v1/account/guide", headers: { cookie, origin: from }, payload: { screen: "role" } });
      expect((await app.inject({ url: "/v1/account/guide" })).statusCode).toBe(401);
      expect((await app.inject({ url: "/v1/account/guide", headers: { cookie: a } })).json()).toEqual({ realtime: "off" });
      expect((await guide("")).statusCode).toBe(401);
      expect((await guide(a, "https://other.example")).statusCode).toBe(403);
      expect((await guide(a)).statusCode).toBe(503); // signed in, but this test server has no live voice
      expect((await read(a)).headers["cache-control"]).toBe("private, no-store");
      expect((await access(a, legacyProject, boardUrl)).statusCode).toBe(403);
      expect((await add(a, draft, "https://other.example")).statusCode).toBe(401);
      expect((await add(a, { ...draft, legacyProject: "demo" })).statusCode).toBe(400);

      expect((await add(a, draft)).json()).toEqual({ projectId: legacyProject });
      expect((await add(a, draft)).json()).toEqual({ projectId: legacyProject });
      expect((await add(b, draft)).statusCode).toBe(409);
      const freelancer = { ...draft, legacyProject: undefined, accountType: "freelancer", requestId: randomUUID(), name: "Freelance client" };
      const agency = { ...freelancer, accountType: "agency", agencyName: "Studio", name: "Agency client one", requestId: randomUUID(), sourceLink: "https://example.com/" };
      expect((await add(c, { ...agency, agencyName: undefined })).statusCode).toBe(400);
      const { projectId: freelanceId } = (await add(b, freelancer)).json();
      const { projectId: agencyId } = (await add(c, agency)).json();
      const { projectId: secondClient } = (await add(c, { ...agency, name: "Agency client two", requestId: randomUUID() })).json();
      expect((await add(c, agency)).json()).toEqual({ projectId: agencyId });
      expect((await read(a)).json()).toMatchObject({ signedIn: true, accountType: "business", workspaces: [{ projectId: legacyProject, language: "hi-IN", goal: "First reel", role: "owner" }] });
      expect((await read(b)).json()).toMatchObject({ accountType: "freelancer", workspaces: [{ projectId: freelanceId }] });
      expect((await read(c)).json()).toMatchObject({ accountType: "agency", agencyName: "Studio" });
      expect((await read(c)).json().workspaces.map((w: { projectId: string }) => w.projectId).sort()).toEqual([agencyId, secondClient].sort());
      expect((await access(a, legacyProject, boardUrl)).json()).toEqual(first.json());
      expect((await access(a, legacyProject, `${resource}/storyboard?revision=2`)).json()).toEqual(second.json());
      expect((await access(a, legacyProject, "/v1/business/profile")).json()).toEqual(profile.json());
      expect((await access(b, legacyProject, boardUrl)).statusCode).toBe(403);
      for (const url of [resource, `${resource}/events`, boardUrl]) expect((await access(b, freelanceId, url)).statusCode).toBe(404);
      expect((await access(a, freelanceId, "/v1/investigations")).statusCode).toBe(403);
      expect((await access(c, agencyId, "/v1/investigations")).json()).toEqual({ investigations: [] });
      expect((await access(c, secondClient, "/v1/investigations")).json()).toEqual({ investigations: [] });
      const clientProfile = await app.inject({ method: "POST", url: "/v1/business/profile", headers: { cookie: c, origin, "x-scout-project": agencyId },
        payload: { link: "https://masalaandco.example/" } });
      expect(clientProfile.statusCode).toBe(201);
      expect((await access(c, agencyId, "/v1/business/profile")).json()).toEqual(clientProfile.json());
      expect((await access(c, secondClient, "/v1/business/profile?optional=1")).statusCode).toBe(204);
      expect((await access(c, legacyProject, "/v1/business/profile")).statusCode).toBe(403);
      const edit = (cookie: string, requestOrigin: string) => app.inject({ method: "PUT", url: "/v1/business/profile",
        headers: { ...oldHeader, cookie, origin: requestOrigin }, payload: { name: "Unauthorized change" } });
      expect((await edit(b, origin)).statusCode).toBe(403);
      expect((await edit(a, "https://other.example")).statusCode).toBe(403);
      expect((await access("", legacyProject, boardUrl)).statusCode).toBe(401);
      expect((await legacy.inject({ url: boardUrl, headers: oldHeader })).statusCode).toBe(401);
      // A reel shared on WhatsApp (WA-01) opens signed out: the route answers for itself (a bad link is 404), not the sign-in gate.
      expect((await app.inject({ url: "/v1/reels?t=not-a-link" })).statusCode).toBe(404);
      // The Scout feed (FEED-02): anyone may read it (a public route missing from the list answers 401 here); only a signed-in owner may
      // post, edit or take down. The list matches by URL, so every public route is a GET and every write sits under /v1/business/. The
      // owner routes also check the workspace themselves, so a signed-out write is refused even if one were listed by mistake.
      expect((await app.inject({ url: "/v1/feed" })).statusCode).toBe(200);
      expect((await app.inject({ url: "/v1/businesses/nobody-here" })).statusCode).toBe(404);
      expect((await app.inject({ url: `/v1/feed/post_${"0".repeat(20)}/video` })).statusCode).toBe(404);
      for (const [method, url] of [["GET", "/v1/business/page"], ["PUT", "/v1/business/page"], ["POST", "/v1/business/posts"], ["DELETE", `/v1/business/posts/post_${"0".repeat(20)}`]] as const) {
        expect((await app.inject({ method, url, headers: { origin }, payload: method === "GET" || method === "DELETE" ? undefined : {} })).statusCode, `${method} ${url}`).toBe(401);
      }
      expect((await app.inject({ method: "POST", url: "/v1/feed", payload: {} })).statusCode, "no write on a public URL").toBe(404);

      const phoneSession = signSession(phoneSecret, { nonce: "112233445566" });
      const phone = await app.inject({ method: "POST", url: "/v1/phone/ask", payload: {
        session: phoneSession, utterance: "find similar sunscreen ads and what customers say about white cast",
      } });
      expect(phone.statusCode).toBe(200);
      expect(phone.json().revision).toBe(1);
      expect((await app.inject({ url: boardUrl, headers: { ...oldHeader, "x-scout-phone-session": phoneSession } })).statusCode).toBe(401);

      expect((await app.inject({ method: "POST", url: "/v1/auth/logout", headers: { cookie: a, origin } })).statusCode).toBe(204);
      expect((await access(a, legacyProject, boardUrl)).statusCode).toBe(401);
      const relogin = await login(users[0]!);
      expect((await access(relogin, legacyProject, boardUrl)).json()).toEqual(first.json());
    } finally {
      await Promise.all(instances.map((app) => app.close()));
      await lite.close();
    }
  }, 20_000);

  it("starts a marketer with no details, defaults the workspace, and still asks a business for its own", async () => {
    const lite = new PGlite();
    let app: App | undefined;
    try {
      await applyMigrations(lite);
      const db = pgliteClient(lite);
      const google = mockSupabase();
      app = await buildApp({ auth: config, accounts: new Accounts(db), authFetch: google.send, rewind: new Rewind(new SqlStore(db)),
        provider: new ReplayProvider(fixture("research/fixtures/synthetic-sunscreen.json") as ReplayFixture),
        storeKind: "pglite", captures: new SqlCaptures(db), profiles: new SqlProfiles(db), storyboards: new SqlStoryboards(db) });
      const signIn = async (user: string) => {
        const begin = await app!.inject({ url: `/v1/auth/google?${new URLSearchParams({ returnTo: "/app" })}` });
        const code = randomUUID();
        google.challenges.set(code, { user, challenge: new URL(begin.headers.location!).searchParams.get("code_challenge")! });
        const done = await app!.inject({ url: `/v1/auth/callback?code=${code}`, headers: { cookie: String(begin.headers["set-cookie"]).split(";")[0]! } });
        return (done.headers["set-cookie"] as string[])[1]!.split(";")[0]!;
      };
      const [marketer, owner] = [await signIn(users[0]!), await signIn(users[1]!)];
      const add = (cookie: string, payload: Record<string, unknown>) =>
        app!.inject({ method: "POST", url: "/v1/auth/workspaces", headers: { cookie, origin }, payload });

      const first = { requestId: randomUUID(), accountType: "freelancer" };
      const created = await add(marketer, first);
      expect(created.statusCode).toBe(201);
      expect((await add(marketer, first)).json()).toEqual(created.json());
      const session = (await app.inject({ url: "/v1/auth/session", headers: { cookie: marketer } })).json();
      expect(session).toMatchObject({ accountType: "freelancer", workspaces: [{
        projectId: created.json().projectId, name: "Ad inspiration", language: "en-IN", sourceLink: null, role: "owner",
      }] });
      expect(session.workspaces[0].goal).toMatch(/ad inspiration/i);

      // The owner renames a workspace that got a bad name (a typed "agenda.tweets"), and another account cannot.
      const wsUrl = `/v1/auth/workspaces/${created.json().projectId}`;
      expect((await app.inject({ method: "PATCH", url: wsUrl, headers: { cookie: owner, origin }, payload: { name: "Not mine" } })).statusCode).toBeOneOf([403, 404]);
      expect((await app.inject({ method: "PATCH", url: wsUrl, headers: { cookie: marketer, origin }, payload: { name: "Ajanta Sweets" } })).statusCode).toBe(204);
      // The landing page's live lookup is open without signing in, like the plain one (it 401'd before it was listed).
      const live = await app.inject({ method: "POST", url: "/v1/weekly-move/stream", payload: { query: "Masala & Co. Café, Indiranagar" } });
      expect(live.statusCode).toBe(200);
      const renamed = (await app.inject({ url: "/v1/auth/session", headers: { cookie: marketer } })).json();
      expect(renamed.workspaces[0].name).toBe("Ajanta Sweets");
      const asMarketer = { cookie: marketer, origin, "x-scout-project": created.json().projectId };
      expect((await app.inject({ url: "/v1/business/profile?optional=1", headers: asMarketer })).statusCode).toBe(204);
      expect((await app.inject({ url: "/v1/investigations", headers: asMarketer })).json()).toEqual({ investigations: [] });

      const business = { requestId: randomUUID(), accountType: "business" };
      expect((await add(owner, business)).statusCode).toBe(400);
      expect((await add(owner, { ...business, name: "Masala & Co", goal: "More walk-ins" })).statusCode).toBe(400);
      expect((await add(owner, { ...business, name: "Masala & Co", goal: "More walk-ins", language: "en-IN", sourceLink: "https://masalaandco.example/" })).statusCode).toBe(201);
    } finally {
      await app?.close();
      await lite.close();
    }
  }, 20_000);
});
