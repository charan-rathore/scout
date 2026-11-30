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

async function exchange(config: GoogleAuthConfig, code: string, verifier: string, send: typeof fetch) {
  const options = { signal: AbortSignal.timeout(8000), redirect: "error" as const };
  const response = await send(new URL("/auth/v1/token?grant_type=pkce", config.supabaseUrl), {
    ...options, method: "POST", headers: { apikey: config.publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
  });
  if (!response.ok) return undefined;
  const token = SupabaseToken.parse(await response.json());
  const identity = await send(new URL("/auth/v1/user", config.supabaseUrl), {
    ...options, headers: { apikey: config.publishableKey, Authorization: `Bearer ${token.access_token}` },
  });
  if (!identity.ok) return undefined;
  const user = SupabaseUser.parse(await identity.json());
  return user.is_anonymous ? undefined : user.id;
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
