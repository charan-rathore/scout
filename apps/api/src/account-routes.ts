import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { Accounts, WorkspaceInput } from "./accounts.js";

export interface GoogleAuthConfig {
  origin: string;
  supabaseUrl: string;
  publishableKey: string;
  /**
   * Scout's own Google OAuth client. When set, Google sign-in runs from Scout's origin and hands Supabase the Google
   * ID token, so Google's account chooser names Scout instead of the Supabase project host (`*.supabase.co`).
   * Without it, sign-in goes through Supabase's hosted Google flow as before.
   */
  google?: { clientId: string; clientSecret: string };
}

const callbackPath = "/v1/auth/callback";
const googleCallbackPath = "/v1/auth/google/callback";
const googleAuthorize = "https://accounts.google.com/o/oauth2/v2/auth";
const googleToken = "https://oauth2.googleapis.com/token";
const emailVerifierMaxAge = 24 * 60 * 60;
const opaqueToken = /^[\w-]{43}$/;
const PkceCookie = z.object({ verifier: z.string().regex(opaqueToken), returnTo: z.string() });
const GoogleCookie = PkceCookie.extend({ state: z.string().regex(opaqueToken), nonce: z.string().regex(opaqueToken) });
const GoogleToken = z.object({ id_token: z.string().min(1) });
const AuthCode = z.uuid();
const SupabaseUser = z.object({ id: z.uuid(), is_anonymous: z.boolean().optional() });
const SupabaseToken = z.object({ access_token: z.string().min(1) });
/** Email and password. 72 is the longest password the hash behind Supabase Auth reads; anything past it would be silently ignored. */
const PasswordInput = z.object({
  mode: z.enum(["signin", "signup"]),
  email: z.string().trim().max(254).pipe(z.email()).transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(72),
  returnTo: z.string().optional(),
});
const SupabaseError = z.object({ error_code: z.string().optional(), code: z.union([z.string(), z.number()]).optional() });

function readCookie(value: string | undefined, name: string) {
  return value?.split(/;\s*/).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

function cookie(req: FastifyRequest, name: string) {
  return readCookie(req.headers.cookie, name);
}

const sessionCookieName = (secure: boolean) => `${secure ? "__Host-" : ""}scout-session`;

export async function verifyWorkspaceSession(accounts: Accounts, origin: string, cookies: string | undefined, projectId: string | null) {
  const userId = await accounts.identify(readCookie(cookies, sessionCookieName(origin.startsWith("https:"))));
  if (!userId) return "unauthenticated";
  const role = projectId ? await accounts.role(userId, projectId) : undefined;
  return role === "owner" || role === "editor" ? "allowed" : "forbidden";
}

function destination(value: unknown, origin: string) {
  if (typeof value === "string" && value.startsWith("/app") && value.length <= 1024) {
    const url = new URL(value, origin);
    if (url.origin === origin && (url.pathname === "/app" || url.pathname.startsWith("/app/"))) return url;
  }
  return new URL("/app", origin);
}

const requestOptions = () => ({ signal: AbortSignal.timeout(8000), redirect: "error" as const });
const challengeFor = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

/** Who this access token belongs to: the signed-in account's id, never an anonymous one. */
async function identityOf(config: GoogleAuthConfig, accessToken: string, send: typeof fetch) {
  const identity = await send(new URL("/auth/v1/user", config.supabaseUrl), {
    ...requestOptions(), headers: { apikey: config.publishableKey, Authorization: `Bearer ${accessToken}` },
  });
  if (identity.status >= 500) throw new Error("Supabase Auth is unavailable"); // an outage is not a bad token
  if (!identity.ok) return undefined;
  const user = SupabaseUser.parse(await identity.json());
  return user.is_anonymous ? undefined : user.id;
}

type PasswordResult = { kind: "session"; userId: string } | { kind: "confirm"; verifier: string } | { kind: "refused"; status: number; message: string };

/**
 * Email and password through the same Supabase project as Google, so one email is one account either way.
 * Sign-up either returns a session (confirmation switched off in Supabase) or asks the person to confirm their email first.
 * Supabase's own wording is never passed on: it can say more than we want about who has an account.
 */
async function withPassword(config: GoogleAuthConfig, input: z.infer<typeof PasswordInput>, confirmationUrl: string, send: typeof fetch): Promise<PasswordResult> {
  const signUp = input.mode === "signup";
  const verifier = signUp ? randomBytes(32).toString("base64url") : undefined;
  const url = new URL(signUp ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password", config.supabaseUrl);
  if (verifier) url.searchParams.set("redirect_to", confirmationUrl);
  const response = await send(url, {
    ...requestOptions(), method: "POST", headers: { apikey: config.publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: input.email, password: input.password,
      ...(verifier && { code_challenge: challengeFor(verifier), code_challenge_method: "s256" }),
    }),
  });
  // A Supabase outage (5xx) says nothing about the person's email or password, so it must not read as "wrong password".
  // The route turns this into its 502 "try again in a moment".
  if (response.status >= 500) throw new Error("Supabase Auth is unavailable");
  if (!response.ok) {
    const body = SupabaseError.safeParse(await response.json().catch(() => undefined));
    const code = body.success ? body.data.error_code : undefined;
    if (code === "weak_password") return { kind: "refused", status: 400, message: "Choose a longer password that is harder to guess." };
    if (code === "email_not_confirmed") return { kind: "refused", status: 401, message: "Confirm your email first. We sent you a link." };
    if (response.status === 429 || code === "over_request_rate_limit" || code === "over_email_send_rate_limit") {
      return { kind: "refused", status: 429, message: "Too many tries. Wait a minute and try again." };
    }
    return signUp
      ? { kind: "refused", status: 400, message: "We couldn’t create that account. Check the email and try again." }
      : { kind: "refused", status: 401, message: "That email and password don’t match." };
  }
  const token = SupabaseToken.safeParse(await response.json().catch(() => undefined));
  if (!token.success) return verifier ? { kind: "confirm", verifier } : { kind: "refused", status: 401, message: "That email and password don’t match." };
  const userId = await identityOf(config, token.data.access_token, send);
  return userId ? { kind: "session", userId } : { kind: "refused", status: 401, message: "That email and password don’t match." };
}

async function exchange(config: GoogleAuthConfig, code: string, verifier: string, send: typeof fetch) {
  const options = requestOptions();
  const response = await send(new URL("/auth/v1/token?grant_type=pkce", config.supabaseUrl), {
    ...options, method: "POST", headers: { apikey: config.publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
  });
  if (!response.ok) return undefined;
  const token = SupabaseToken.parse(await response.json());
  return identityOf(config, token.access_token, send);
}

/**
 * Finish Scout's own Google flow: trade Google's code for an ID token, then sign in to Supabase with it.
 * Supabase checks the token's audience against its Google client IDs and the nonce against the SHA-256 we sent Google.
 */
async function exchangeGoogle(config: GoogleAuthConfig, code: string, verifier: string, nonce: string, redirectUri: string, send: typeof fetch) {
  const google = config.google!;
  const response = await send(googleToken, {
    ...requestOptions(), method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, code_verifier: verifier, client_id: google.clientId, client_secret: google.clientSecret,
      redirect_uri: redirectUri, grant_type: "authorization_code" }).toString(),
  });
  if (response.status >= 500) throw new Error("Google sign-in is unavailable");
  if (!response.ok) return undefined;
  const { id_token } = GoogleToken.parse(await response.json());
  const session = await send(new URL("/auth/v1/token?grant_type=id_token", config.supabaseUrl), {
    ...requestOptions(), method: "POST", headers: { apikey: config.publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify({ provider: "google", id_token, nonce }),
  });
  if (session.status >= 500) throw new Error("Supabase Auth is unavailable");
  if (!session.ok) return undefined;
  const token = SupabaseToken.parse(await session.json());
  return identityOf(config, token.access_token, send);
}

export function registerAccountRoutes(app: FastifyInstance, config?: GoogleAuthConfig, accounts?: Accounts, send = fetch, demoProject?: string) {
  const origin = config ? new URL(config.origin).origin : "";
  const secure = origin.startsWith("https:");
  const prefix = secure ? "__Host-" : "";
  const sessionName = sessionCookieName(secure);
  const pkceName = `${prefix}scout-pkce`;
  const emailPkceName = `${prefix}scout-email-pkce`;
  const set = (name: string, value: string, maxAge: number) =>
    `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
  const getSession = (req: FastifyRequest) => cookie(req, sessionName);
  const identify = (req: FastifyRequest) => accounts?.identify(getSession(req));
  const privateReply = (reply: FastifyReply) => reply.header("Cache-Control", "private, no-store").header("Referrer-Policy", "no-referrer");

  app.get("/v1/auth/session", async (req, reply) => {
    privateReply(reply);
    if (!config || !accounts) return { enabled: false };
    const userId = await identify(req);
    if (userId) return { enabled: true, signedIn: true, ...await accounts.list(userId) };
    const demo = demoProject ? await accounts.summary(demoProject) : undefined;
    return { enabled: true, signedIn: false, ...(demo ? { demo } : {}) };
  });
  if (!config || !accounts) return undefined;

  const emailCallback = new URL(callbackPath, origin);
  emailCallback.searchParams.set("flow", "email");
  const setVerifier = (name: string, verifier: string, returnTo: URL, maxAge: number) => {
    const value = Buffer.from(JSON.stringify({ verifier, returnTo: returnTo.pathname + returnTo.search })).toString("base64url");
    return set(name, value, maxAge);
  };

  const googleRedirect = new URL(googleCallbackPath, origin).href;
  const googleCookieName = `${prefix}scout-google`;

  app.get<{ Querystring: { returnTo?: string } }>("/v1/auth/google", async (req, reply) => {
    const verifier = randomBytes(32).toString("base64url");
    const returnTo = destination(req.query.returnTo, origin);
    if (config.google) {
      const state = randomBytes(32).toString("base64url");
      const nonce = randomBytes(32).toString("base64url");
      const url = new URL(googleAuthorize);
      url.search = new URLSearchParams({
        client_id: config.google.clientId, redirect_uri: googleRedirect, response_type: "code", scope: "openid email profile",
        state, nonce: createHash("sha256").update(nonce).digest("hex"), code_challenge: challengeFor(verifier),
        code_challenge_method: "S256", prompt: "select_account",
      }).toString();
      const value = Buffer.from(JSON.stringify({ verifier, state, nonce, returnTo: returnTo.pathname + returnTo.search })).toString("base64url");
      return privateReply(reply).header("Set-Cookie", set(googleCookieName, value, 600)).redirect(url.href);
    }
    const url = new URL("/auth/v1/authorize", config.supabaseUrl);
    // Supabase passes `prompt` on to Google, so Google asks which account every time instead of reusing the last one.
    url.search = new URLSearchParams({ provider: "google", redirect_to: new URL(callbackPath, origin).href,
      code_challenge: challengeFor(verifier), code_challenge_method: "s256", prompt: "select_account" }).toString();
    return privateReply(reply).header("Set-Cookie", setVerifier(pkceName, verifier, returnTo, 600)).redirect(url.href);
  });

  app.post("/v1/auth/password", async (req, reply) => {
    privateReply(reply);
    if (req.headers.origin !== origin) return reply.code(403).send({ error: { code: "unauthorized", message: "Open Scout to sign in." } });
    const input = PasswordInput.safeParse(req.body);
    if (!input.success) {
      const short = input.error.issues.some((issue) => issue.path[0] === "password");
      return reply.code(400).send({ error: { code: "validation_failed", message: short ? "Use a password of 8 to 72 characters." : "Enter a valid email address." } });
    }
    let result: PasswordResult;
    try {
      result = await withPassword(config, input.data, emailCallback.href, send);
    } catch {
      return reply.code(502).send({ error: { code: "upstream_unavailable", message: "Sign-in is unavailable right now. Try again in a moment." } });
    }
    if (result.kind === "refused") return reply.code(result.status).send({ error: { code: "unauthorized", message: result.message } });
    const returnTo = destination(input.data.returnTo, origin);
    if (result.kind === "confirm") {
      return reply.header("Set-Cookie", setVerifier(emailPkceName, result.verifier, returnTo, emailVerifierMaxAge))
        .code(202).send({ status: "confirm" });
    }
    const session = await accounts.startSession(result.userId);
    await accounts.endSession(getSession(req));
    return reply.header("Set-Cookie", set(sessionName, session.token, session.maxAge)).send({ status: "signed-in", returnTo: returnTo.pathname + returnTo.search });
  });

  app.get<{ Querystring: { code?: string; flow?: string } }>(callbackPath, { logLevel: "silent" }, async (req, reply) => {
    const email = req.query.flow === "email";
    const verifierName = email ? emailPkceName : pkceName;
    const headers = [set(verifierName, "", 0)];
    let returnTo = destination(email ? "/app/sign-in" : null, origin);
    try {
      const flow = PkceCookie.parse(JSON.parse(Buffer.from(cookie(req, verifierName) ?? "", "base64url").toString()));
      returnTo = destination(flow.returnTo, origin);
      const userId = await exchange(config, AuthCode.parse(req.query.code), flow.verifier, send);
      if (!userId) throw new Error("No authenticated identity");
      const session = await accounts.startSession(userId);
      await accounts.endSession(getSession(req));
      headers.push(set(sessionName, session.token, session.maxAge));
    } catch {
      returnTo.searchParams.set("signin", email ? "email-confirmation" : "failed");
    }
    return privateReply(reply).header("Set-Cookie", headers).redirect(returnTo.href);
  });

  app.get<{ Querystring: { code?: string; state?: string } }>(googleCallbackPath, { logLevel: "silent" }, async (req, reply) => {
    const headers = [set(googleCookieName, "", 0)];
    let returnTo = destination(null, origin);
    try {
      if (!config.google) throw new Error("Scout's own Google client is not configured");
      const flow = GoogleCookie.parse(JSON.parse(Buffer.from(cookie(req, googleCookieName) ?? "", "base64url").toString()));
      returnTo = destination(flow.returnTo, origin);
      if (!req.query.code || req.query.state !== flow.state) throw new Error("State does not match this browser");
      const userId = await exchangeGoogle(config, req.query.code, flow.verifier, flow.nonce, googleRedirect, send);
      if (!userId) throw new Error("No authenticated identity");
      const session = await accounts.startSession(userId);
      await accounts.endSession(getSession(req));
      headers.push(set(sessionName, session.token, session.maxAge));
    } catch {
      returnTo.searchParams.set("signin", "failed");
    }
    return privateReply(reply).header("Set-Cookie", headers).redirect(returnTo.href);
  });

  app.post("/v1/auth/logout", async (req, reply) => {
    privateReply(reply);
    if (req.headers.origin !== origin) return reply.code(403).send({ error: { code: "unauthorized", message: "Open Scout to sign out." } });
    await accounts.endSession(getSession(req));
    return reply.header("Set-Cookie", set(sessionName, "", 0)).code(204).send();
  });

  app.post("/v1/auth/workspaces", async (req, reply) => {
    privateReply(reply);
    const userId = req.headers.origin === origin ? await identify(req) : undefined;
    if (!userId) return reply.code(401).send({ error: { code: "unauthorized", message: "Sign in to create a workspace." } });
    const projectId = await accounts.create(userId, WorkspaceInput.parse(req.body));
    if (!projectId) return reply.code(409).send({ error: { code: "validation_failed", message: "This browser has no unclaimed Scout drafts to bring over." } });
    return reply.code(201).send({ projectId });
  });

  const WorkspaceRename = z.object({ name: z.string().trim().min(1).max(100) });
  app.patch<{ Params: { id: string } }>("/v1/auth/workspaces/:id", async (req, reply) => {
    privateReply(reply);
    const userId = req.headers.origin === origin ? await identify(req) : undefined;
    if (!userId) return reply.code(401).send({ error: { code: "unauthorized", message: "Sign in to rename a workspace." } });
    const { name } = WorkspaceRename.parse(req.body);
    if (!(await accounts.rename(userId, req.params.id, name))) return reply.code(404).send({ error: { code: "not_found", message: "You don't own a workspace with that id." } });
    return reply.code(204).send();
  });

  app.delete<{ Params: { id: string } }>("/v1/auth/workspaces/:id", async (req, reply) => {
    privateReply(reply);
    const userId = req.headers.origin === origin ? await identify(req) : undefined;
    if (!userId) return reply.code(401).send({ error: { code: "unauthorized", message: "Sign in to remove a workspace." } });
    if (!(await accounts.leave(userId, req.params.id))) return reply.code(404).send({ error: { code: "not_found", message: "That workspace is not on your list." } });
    return reply.code(204).send();
  });

  return { identify, origin };
}
