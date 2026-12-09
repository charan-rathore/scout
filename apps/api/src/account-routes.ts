import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { Accounts, WorkspaceInput } from "./accounts.js";

export interface GoogleAuthConfig {
  origin: string;
  supabaseUrl: string;
  publishableKey: string;
}

const callbackPath = "/v1/auth/callback";
const opaqueToken = /^[\w-]{43}$/;
const OAuthCookie = z.object({ verifier: z.string().regex(opaqueToken), returnTo: z.string() });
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

function cookie(req: FastifyRequest, name: string) {
  return req.headers.cookie?.split(/;\s*/).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

function destination(value: unknown, origin: string) {
  if (typeof value === "string" && value.startsWith("/app") && value.length <= 1024) {
    const url = new URL(value, origin);
    if (url.origin === origin && (url.pathname === "/app" || url.pathname.startsWith("/app/"))) return url;
  }
  return new URL("/app", origin);
}

const requestOptions = () => ({ signal: AbortSignal.timeout(8000), redirect: "error" as const });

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

type PasswordResult = { kind: "session"; userId: string } | { kind: "confirm" } | { kind: "refused"; status: number; message: string };

/**
 * Email and password through the same Supabase project as Google, so one email is one account either way.
 * Sign-up either returns a session (confirmation switched off in Supabase) or asks the person to confirm their email first.
 * Supabase's own wording is never passed on: it can say more than we want about who has an account.
 */
async function withPassword(config: GoogleAuthConfig, input: z.infer<typeof PasswordInput>, send: typeof fetch): Promise<PasswordResult> {
  const signUp = input.mode === "signup";
  const response = await send(new URL(signUp ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password", config.supabaseUrl), {
    ...requestOptions(), method: "POST", headers: { apikey: config.publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: input.email, password: input.password }),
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
  if (!token.success) return signUp ? { kind: "confirm" } : { kind: "refused", status: 401, message: "That email and password don’t match." };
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

export function registerAccountRoutes(app: FastifyInstance, config?: GoogleAuthConfig, accounts?: Accounts, send = fetch, demoProject?: string) {
  const origin = config ? new URL(config.origin).origin : "";
  const secure = origin.startsWith("https:");
  const prefix = secure ? "__Host-" : "";
  const sessionName = `${prefix}scout-session`;
  const pkceName = `${prefix}scout-pkce`;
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

  app.get<{ Querystring: { returnTo?: string } }>("/v1/auth/google", async (req, reply) => {
    const verifier = randomBytes(32).toString("base64url");
    const returnTo = destination(req.query.returnTo, origin);
    const url = new URL("/auth/v1/authorize", config.supabaseUrl);
    url.search = new URLSearchParams({ provider: "google", redirect_to: new URL(callbackPath, origin).href,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "s256" }).toString();
    const value = Buffer.from(JSON.stringify({ verifier, returnTo: returnTo.pathname + returnTo.search })).toString("base64url");
    return privateReply(reply).header("Set-Cookie", set(pkceName, value, 600)).redirect(url.href);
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
      result = await withPassword(config, input.data, send);
    } catch {
      return reply.code(502).send({ error: { code: "upstream_unavailable", message: "Sign-in is unavailable right now. Try again in a moment." } });
    }
    if (result.kind === "refused") return reply.code(result.status).send({ error: { code: "unauthorized", message: result.message } });
    if (result.kind === "confirm") return reply.code(202).send({ status: "confirm" });
    const session = await accounts.startSession(result.userId);
    await accounts.endSession(getSession(req));
    const returnTo = destination(input.data.returnTo, origin);
    return reply.header("Set-Cookie", set(sessionName, session.token, session.maxAge)).send({ status: "signed-in", returnTo: returnTo.pathname + returnTo.search });
  });

  app.get<{ Querystring: { code?: string } }>(callbackPath, { logLevel: "silent" }, async (req, reply) => {
    const headers = [set(pkceName, "", 0)];
    let returnTo = destination(null, origin);
    try {
      const flow = OAuthCookie.parse(JSON.parse(Buffer.from(cookie(req, pkceName) ?? "", "base64url").toString()));
      returnTo = destination(flow.returnTo, origin);
      const userId = await exchange(config, AuthCode.parse(req.query.code), flow.verifier, send);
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

  return { identify, origin };
}
