import { createHash, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pgliteClient } from "@scout/rewind";
import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { registerAccountRoutes } from "../src/account-routes.js";
import { Accounts } from "../src/accounts.js";
import { applyMigrations } from "../src/migrations.js";

const origin = "https://scout.local.test";
const config = {
  origin, supabaseUrl: "https://example.supabase.co", publishableKey: "test-key",
  google: { clientId: "scout-client.apps.googleusercontent.com", clientSecret: "synthetic-secret" },
};

/** Google's token endpoint and Supabase's id_token grant, faked with the checks the real ones make. */
function fakeProviders(user: string) {
  const codes = new Map<string, { challenge: string; nonceHash: string }>();
  const send: typeof fetch = async (url, options) => {
    const target = new URL(String(url));
    if (target.href === "https://oauth2.googleapis.com/token") {
      const form = new URLSearchParams(String(options?.body));
      expect(form.get("client_id")).toBe(config.google.clientId);
      expect(form.get("client_secret")).toBe(config.google.clientSecret);
      expect(form.get("redirect_uri")).toBe(`${origin}/v1/auth/google/callback`);
      const issued = codes.get(form.get("code") ?? "");
      const verifier = form.get("code_verifier") ?? "";
      if (!issued || issued.challenge !== createHash("sha256").update(verifier).digest("base64url")) return new Response(null, { status: 400 });
      codes.delete(form.get("code")!);
      return Response.json({ id_token: `idtoken.${issued.nonceHash}` });
    }
    expect(target.origin).toBe(config.supabaseUrl);
    expect(new Headers(options?.headers).get("apikey")).toBe(config.publishableKey);
    if (target.pathname === "/auth/v1/token") {
      expect(target.searchParams.get("grant_type")).toBe("id_token");
      const body = JSON.parse(String(options?.body));
      expect(body.provider).toBe("google");
      const nonceHash = String(body.id_token).split(".")[1];
      if (createHash("sha256").update(body.nonce).digest("hex") !== nonceHash) return new Response(null, { status: 400 });
      return Response.json({ access_token: user });
    }
    expect(target.pathname).toBe("/auth/v1/user");
    return Response.json({ id: user, is_anonymous: false });
  };
  return { codes, send };
}

describe("Google sign-in on Scout's own origin", () => {
  it("shows Google Scout's redirect URI, then signs in with the ID token", async () => {
    const lite = new PGlite();
    await applyMigrations(lite);
    const user = randomUUID();
    const providers = fakeProviders(user);
    const app = Fastify();
    registerAccountRoutes(app, config, new Accounts(pgliteClient(lite)), providers.send);
    try {
      const begin = await app.inject({ url: `/v1/auth/google?returnTo=${encodeURIComponent("/app/profile")}` });
      expect(begin.statusCode).toBe(302);
      const google = new URL(begin.headers.location!);
      expect(google.origin).toBe("https://accounts.google.com");
      expect(google.searchParams.get("redirect_uri")).toBe(`${origin}/v1/auth/google/callback`);
      expect(google.searchParams.get("client_id")).toBe(config.google.clientId);
      expect(google.searchParams.get("code_challenge_method")).toBe("S256");
      expect(google.searchParams.get("prompt")).toBe("select_account");
      const flowCookie = String(begin.headers["set-cookie"]).split(";")[0]!;
      expect(flowCookie).toMatch(/^__Host-scout-google=/);

      const code = "google-code";
      providers.codes.set(code, { challenge: google.searchParams.get("code_challenge")!, nonceHash: google.searchParams.get("nonce")! });
      const state = google.searchParams.get("state")!;

      const forged = await app.inject({ url: `/v1/auth/google/callback?code=${code}&state=wrong`, headers: { cookie: flowCookie } });
      expect(forged.headers.location).toBe(`${origin}/app/profile?signin=failed`);
      const unbound = await app.inject({ url: `/v1/auth/google/callback?code=${code}&state=${state}` });
      expect(unbound.headers.location).toBe(`${origin}/app?signin=failed`);

      const finish = await app.inject({ url: `/v1/auth/google/callback?code=${code}&state=${state}`, headers: { cookie: flowCookie } });
      expect(finish.headers.location).toBe(`${origin}/app/profile`);
      const cookies = finish.headers["set-cookie"] as string[];
      expect(cookies[0]).toMatch(/^__Host-scout-google=; .*Max-Age=0/);
      const session = cookies[1]!.split(";")[0]!;
      const read = await app.inject({ url: "/v1/auth/session", headers: { cookie: session } });
      expect(read.json()).toMatchObject({ enabled: true, signedIn: true });

      const replay = await app.inject({ url: `/v1/auth/google/callback?code=${code}&state=${state}`, headers: { cookie: flowCookie } });
      expect(replay.headers.location).toContain("signin=failed");
    } finally {
      await app.close();
      await lite.close();
    }
  });
});
