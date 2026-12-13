import { registerAgnost } from "./agnost.js";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ApiError,
  Capture,
  CaptureInput,
  CONTRACTS_VERSION,
  ExportInput,
  InstructionInput,
  RestoreInput,
  ReviseInput,
  WeeklyMove,
  type InvestigationView,
  type Storyboard,
  type ResearchOp,
  type Said,
  type Revision,
} from "@scout/contracts";
import { compile, type CompileContext } from "@scout/compiler";
import { Rewind, RewindError, type SqlClient } from "@scout/rewind";
import { DEFAULT_BUDGET, MemoryResponseCache, executePlan, researchFindings, type Budget, type ResearchProvider, type ResponseCache } from "@scout/research";
import { briefMarkdown, obsidianVault } from "@scout/exports";
import { EventBus } from "./bus.js";
import { createGoogleDoc, type ComposioConfig } from "./composio.js";
import { registerMemoryRoutes, userMemory } from "./user-memory.js";
import { RECORDED_READS, callEntry, entriesFor } from "./memory-capture.js";
import { InProcessMemoryLog, type MemoryLog } from "./memory-log.js";
import { InstagramNotConnected, connectInstagram, postReel, reelResults, sayResults } from "./instagram.js";
import { registerAiRoutes } from "./ai/routes.js";
import type { RealtimeContext, RealtimeSecret } from "./ai/realtime.js";
import { registerPhoneRoutes, verifySession } from "./phone.js";
import { registerMoveCall, type MoveCallOptions } from "./move-call.js";
import { registerAccountRoutes, type GoogleAuthConfig } from "./account-routes.js";
import type { Accounts } from "./accounts.js";
import { profileModel, registerOnboardingRoutes } from "./onboarding.js";
import { registerStreetRoutes } from "./street.js";
import { registerOutreachRoutes, type OutreachDialer } from "./outreach.js";
import { registerInterviewRoutes, type CallProvider, type InterviewLimits, type InterviewModel } from "./interview.js";
import { MemoryCalls, type CallRepo } from "./interview-calls.js";
import { MemoryProfiles, type ProfileRepo } from "./profiles.js";
import { registerCreativeRoutes, storyboardModel } from "./creative.js";
import { shopBrief } from "./shot-context.js";
import { MemoryStoryboards, type StoryboardRepo } from "./storyboards.js";
import { ownerLanguage, type GeneratedImage } from "@scout/creative";
import { registerImageRoutes, type ImageGeneration } from "./creative-images.js";
import { MemoryBusinessPhotos, referenceImages, type BusinessPhotos } from "./business-photos.js";
import { registerPhotoRoutes } from "./photo-routes.js";
import type { PublicGet } from "./website-photos.js";
import type { PhotoPicker } from "./ai/openai-photos.js";
import { MemoryStoryboardImages, lockBoard, type StoryboardImages } from "./storyboard-images.js";
import { registerRenderRoutes, type ReelMedia, type RenderLimits, type RenderTools } from "./render-routes.js";
import { MemoryRenders, type RenderRepo } from "./renders.js";
import { MemoryFeed, registerFeedRoutes, type FeedRepo } from "./feed.js";
import { reelIsReplay } from "./reel-provenance.js";
import { GENERATED_REEL_FILE, GENERATED_REELS, registerGeneratedReels } from "./generated-reels.js";
import type { ObjectStore } from "./object-store.js";
import type { RenderInput, RenderResult, Voice } from "./render.js";
import type { ClipProvider } from "./omni.js";
import type { SpendGuard } from "./live-guard.js";
import { LinkError, ToolError, buildStreetReport, buildWeeklyMove, todayInIndia, type OnboardingTools, type ReviewSorter } from "@scout/onboarding";
import type { Ai, Limits } from "./ai/index.js";
import { replayProfile, replayStoryboard } from "./creative-replay.js";
import type { CreativePrompting } from "./ai/openai-creative.js";

export interface CaptureRepo {
  put(c: Capture): Promise<void>;
  get(projectId: string, id: string): Promise<Capture | null>;
}

export class MemoryCaptures implements CaptureRepo {
  private m = new Map<string, Capture>();
  async put(c: Capture) {
    this.m.set(c.id, c);
  }
  async get(projectId: string, id: string) {
    const c = this.m.get(id);
    return c && c.projectId === projectId ? c : null;
  }
}

export class SqlCaptures implements CaptureRepo {
  constructor(private db: SqlClient) {}
  async put(c: Capture) {
    await this.db.query(`insert into projects (id, name) values ($1, $1) on conflict (id) do nothing`, [c.projectId]);
    await this.db.query(`insert into captures (id, project_id, content_hash, payload) values ($1, $2, $3, $4)`, [c.id, c.projectId, c.contentHash, JSON.stringify(c)]);
  }
  async get(projectId: string, id: string) {
    const { rows } = await this.db.query<{ payload: unknown }>(`select payload from captures where project_id = $1 and id = $2`, [projectId, id]);
    const p = rows[0]?.payload;
    return p ? Capture.parse(typeof p === "string" ? JSON.parse(p) : p) : null;
  }
}

/** A shop's street (ranks, reviews, rivals' ads) barely moves in a day: a weekly move asked again within this reuses the kept report. */
const STREET_REUSE_MS = 24 * 60 * 60_000;

export interface AppDeps {
  /** Mints a short-lived key for one live Talk to Scout call (VOICE-RT); absent without an OpenAI key. */
  realtime?: (c: RealtimeContext) => Promise<RealtimeSecret>;
  /** Firecrawl key for the street report's open-web step; absent means Maps and ads only. */
  firecrawlKey?: string;
  /** Tavily key for real shop photos and products in the street report. */
  tavilyKey?: string;
  /** Sorts a street report's reviews into love and complaints; without it, word-counting rules do. */
  reviewSorter?: ReviewSorter;
  /** Shop memory for signed-in workspaces (MongoDB Atlas or in-process). */
  memory?: () => Promise<import("./shop-memory.js").MemoryStore>;
  /** The user memory's log (MEM-01): Postgres in a deployment, in-process when omitted. */
  memoryLog?: MemoryLog;
  /** Test seam for the Agnost export; production passes nothing and the environment decides. */
  agnost?: import("./agnost.js").AgnostOptions;
  rewind: Rewind;
  provider: ResearchProvider;
  captures: CaptureRepo;
  budget?: Budget;
  apiKey?: string;
  auth?: GoogleAuthConfig;
  accounts?: Accounts;
  authFetch?: typeof fetch;
  allowedOrigins?: string[];
  composio?: ComposioConfig;
  /** AI ladder: own Sarvam key -> hosted Scout cloud -> off. Absent = rules and browser speech only. */
  ai?: Ai;
  /** Usage limits, set only on the hosted gateway. */
  aiLimits?: Limits;
  /** Let signed-out callers use /v1/ai/* (only ever with aiLimits set), so keyless Docker installs can borrow this server's speech and understanding. */
  publicAi?: boolean;
  /** A workspace signed-out visitors may read (GET only) as a demo. */
  demoProject?: string;
  /** Per-visitor limits on starting or revising an investigation (each can spend provider credits). Absent = unlimited. */
  runLimits?: Limits;
  /** A run still open after this long is closed as failed (a killed serverless function never finishes it). Default 2 minutes. */
  staleRunMs?: number;
  /** Behind a reverse proxy (hosted): take the client IP from X-Forwarded-For. */
  trustProxy?: boolean;
  /** Phone channel (Bolna). Absent = /v1/phone routes do not exist. */
  phoneSecret?: string;
  /** "Scout, call me" (Bolna). Absent = the route does not exist and the page hides the button. */
  moveCall?: Pick<MoveCallOptions, "apiKey" | "agentId" | "from" | "perDay" | "limits">;
  storeKind: string;
  background?: (work: Promise<unknown>) => void;
  logger?: boolean;
  /** Business onboarding: where profiles are kept, and how a link is read (Treg live, or the replay sample). Absent tools = the route answers 503. */
  profiles?: ProfileRepo;
  storyboards?: StoryboardRepo;
  /** Public pages and posted reels (FEED-02). Memory when omitted. */
  feed?: FeedRepo;
  storyboardImages?: StoryboardImages;
  /** The owner's business photos, the model that picks the reference ones, and (for tests) the website reader. */
  businessPhotos?: BusinessPhotos;
  photoPicker?: PhotoPicker;
  websitePhotos?: (website: string, limit: number) => Promise<GeneratedImage[]>;
  /** Downloads the photos found online. Tests replace it; production refuses non-public addresses. */
  photoGet?: PublicGet;
  /** Approve a storyboard, then render it to a video. Without `objects` (or ffmpeg) the routes report rendering as unavailable. */
  render?: {
    renders?: RenderRepo; objects?: ObjectStore; speak?: (text: string, language: "en-IN" | "hi-IN") => Promise<Voice | null>;
    silentVoice?: boolean; motion?: { provider: ClipProvider; spend: SpendGuard; nativeVoice?: boolean }; limits?: RenderLimits; tools?: RenderTools; renderer?: (input: RenderInput) => Promise<RenderResult>;
    media?: ReelMedia;
    /** Signs reel share links for WhatsApp (WA-01); stable across instances in production. Absent: a random key per process (local runs). */
    shareKey?: string;
  };
  /** The 3-minute onboarding interview. Without a provider the routes report it as unavailable. */
  interview?: { provider?: CallProvider; model?: InterviewModel; calls?: CallRepo; limits?: InterviewLimits; webhookSecret?: string };
  /** Today's live research budget, reported by /v1/health. Absent when no cap is configured. */
  liveBudget?: () => Promise<{ dailyCapMicroUsd: number; remainingMicroUsd: number | null }>;
  /** Whether Firecrawl or Tavily is configured, reported by /v1/health: the lookup reads the open web when it is. */
  webEnrichment?: boolean;
  /** Where generated stills are kept, reported by /v1/health: "r2", "postgres" or "memory". */
  mediaKind?: string;
  imageGeneration?: ImageGeneration;
  creativePrompting?: CreativePrompting;
  onboardingTools?: OnboardingTools;
  /** B2B outreach: real calls only to the team's test numbers. Absent = calls are simulated only. */
  outreach?: { dialer?: OutreachDialer; testCallsPerDay?: number; now?: () => Date };
  /** Use the bundled creative sample in replay mode without calling a writing model. */
  replayCreativeSample?: boolean;
  /** Per-project provider response cache; defaults to in-process memory. */
  cacheFor?: (projectId: string) => ResponseCache;
}

/**
 * The database is saturated or unreachable (a pooler out of client slots, a connection that timed out, a dropped connection). That is the
 * host being busy, not a bug in the request, so it is reported as "try again" (503 with Retry-After), not as a generic 500 that looks like a crash.
 */
export function isDatabaseBusy(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  const text = `${e?.code ?? ""} ${e?.message ?? ""}`;
  return /EMAXCONNSESSION|EMAXCONN|max clients reached|too many (clients|connections)|53300|timeout exceeded when trying to connect|connection terminated|ECONNRESET|ETIMEDOUT/i.test(text);
}

class HttpError extends Error {
  constructor(
    public status: number,
    public code: ApiError["error"]["code"],
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

/** The voice guide on the setup screens (VOICE-ONB): for a signed-in account that may not have a workspace yet. */
const ACCOUNT_GUIDE = "/v1/account/guide";
const ProjectHeader = z.string().regex(/^[a-z0-9_-]{2,60}$/i);

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: deps.logger ?? false, bodyLimit: 256 * 1024, trustProxy: deps.trustProxy ?? false });
  await app.register(cors, { origin: deps.allowedOrigins ?? true });
  registerAgnost(app, deps.agnost); // off unless AGNOST_PROJECT_ID is set; test workspaces only
  const bus = new EventBus();
  const memoryCache = new MemoryResponseCache();
  const cacheFor = deps.cacheFor ?? (() => memoryCache);
  const serverBudget = deps.budget ?? DEFAULT_BUDGET;
  /** The user may lower the call cap for a run, never raise it above the server's. */
  const budgetFor = (user?: { maxCalls: number }): Budget => (user ? { ...serverBudget, maxCalls: Math.min(user.maxCalls, serverBudget.maxCalls) } : serverBudget);
  const controllers = new Map<string, AbortController>();
  /** The SSE route writes its own headers, so apply the same origin allowlist the CORS plugin uses. */
  const corsHeader = (origin: string | undefined): Record<string, string> => {
    const allowed = deps.allowedOrigins;
    if (!origin) return {};
    if (!allowed || allowed.includes("*") || allowed.includes(origin)) return { "access-control-allow-origin": origin, vary: "Origin" };
    return {};
  };
  const { rewind } = deps;
  const replayCreative = deps.provider.mode === "replay" && Boolean(deps.replayCreativeSample);

  app.setErrorHandler((err, _req, reply) => {
    const send = (status: number, code: ApiError["error"]["code"], message: string, details?: unknown) =>
      reply.status(status).send({ error: { code, message, details } } satisfies ApiError);
    if (err instanceof HttpError) return send(err.status, err.code, err.message, err.details);
    if (err instanceof RewindError) {
      const status = err.code === "not_found" ? 404 : err.code === "revision_conflict" ? 409 : 422;
      return send(status, err.code === "run_closed" ? "validation_failed" : err.code, err.message, err.details);
    }
    if (err instanceof z.ZodError) return send(400, "validation_failed", "Request did not match the contract.", err.issues);
    const e = err as { statusCode?: number; message?: string };
    if (e.statusCode && e.statusCode < 500) return send(e.statusCode, "validation_failed", e.message ?? "Bad request");
    app.log.error(err);
    if (isDatabaseBusy(err)) {
      reply.header("retry-after", "2");
      return send(503, "provider_unavailable", "Scout is busy for a moment. Try again in a couple of seconds.", { retryAfterSeconds: 2 });
    }
    return send(500, "internal", "Something went wrong on our side.");
  });

  if (deps.auth && !deps.accounts) throw new Error("Google sign-in needs the workspace account store.");
  const browserAuth = registerAccountRoutes(app, deps.auth, deps.accounts, deps.authFetch, deps.demoProject);
  const scopes = new WeakMap<FastifyRequest, string>();
  const readProject = (req: FastifyRequest) => {
    const p = ProjectHeader.safeParse(req.headers["x-scout-project"] ?? "demo");
    if (!p.success) throw new HttpError(400, "validation_failed", "x-scout-project must be 2–60 letters, digits, _ or -.");
    return p.data;
  };
  const project = (req: FastifyRequest) => {
    if (browserAuth) {
      const scope = scopes.get(req);
      if (!scope) throw new HttpError(401, "unauthorized", "Sign in to continue.");
      return scope;
    }
    if (deps.apiKey && req.headers.authorization !== `Bearer ${deps.apiKey}`) {
      throw new HttpError(401, "unauthorized", "Missing or wrong API key.");
    }
    return readProject(req);
  };

  const publicRoutes = new Set(["/v1/health", "/v1/stats", "/v1/street-report", "/v1/weekly-move", "/v1/weekly-move/stream", "/v1/shops-here", "/v1/phone/ask", "/v1/move/call", "/v1/auth/session",
    "/v1/auth/google", "/v1/auth/password", "/v1/auth/callback", "/v1/auth/logout", "/v1/auth/workspaces", "/v1/auth/workspaces/:id", "/v1/onboarding/call/webhook/:secret", "/v1/reels",
    // the Scout feed (FEED-02): read-only, and only what an owner posted. Every route here is GET; the owner's own are under /v1/business/.
    "/v1/feed", "/v1/feed/:postId/video", "/v1/feed/:postId/poster", "/v1/businesses/:handle", "/v1/businesses/:handle/logo"]);
  app.addHook("onRequest", async (req, reply) => {
    const path = req.routeOptions.url;
    if (req.method === "OPTIONS" || !path?.startsWith("/v1/") || publicRoutes.has(path)) return;
    // these routes authorize the account rather than an active workspace
    if (path === GENERATED_REELS || path === GENERATED_REEL_FILE || path === ACCOUNT_GUIDE) return;
    if (!browserAuth) {
      const header = req.headers["x-scout-project"];
      if (typeof header === "string" && await deps.accounts?.isManaged(header)) {
        throw new HttpError(401, "unauthorized", "This workspace requires account sign-in.");
      }
      return;
    }

    // The shared AI gateway is open to signed-out callers only when its per-IP and daily limits are on.
    if (deps.publicAi && deps.aiLimits && path.startsWith("/v1/ai/")) {
      scopes.set(req, readProject(req));
      return;
    }
    reply.header("Cache-Control", "private, no-store");
    const projectId = readProject(req);
    // The phone webhook authenticates its own short-lived, isolated project.
    if (deps.phoneSecret && req.headers["x-scout-phone-session"] && path.startsWith("/v1/investigations")) {
      const phone = verifySession(deps.phoneSecret, req.headers["x-scout-phone-session"]);
      if (phone.ok && projectId === `phone-${phone.nonce}`) {
        scopes.set(req, projectId);
        return;
      }
    }
    if (path.startsWith("/v1/ai/") && deps.apiKey && req.headers.authorization === `Bearer ${deps.apiKey}`) {
      scopes.set(req, projectId);
      return;
    }
    const userId = await browserAuth.identify(req);
    const reading = req.method === "GET" || req.method === "HEAD";
    if (!userId && deps.demoProject && projectId === deps.demoProject) {
      // The demo workspace: anyone may look, nobody signed out may change it.
      if (!reading) throw new HttpError(403, "unauthorized", "This is a read-only demo. Sign in to make your own workspace.");
      scopes.set(req, projectId);
      return;
    }
    if (!userId) throw new HttpError(401, "unauthorized", "Sign in to continue.");
    if (!reading && req.headers.origin !== browserAuth.origin) throw new HttpError(403, "unauthorized", "Open Scout to make changes.");
    const role = await deps.accounts!.role(userId, projectId);
    if (!role || (!reading && role === "viewer")) throw new HttpError(403, "unauthorized", "You do not have access to this workspace.");
    scopes.set(req, projectId);
  });

  // User memory (MEM-01): one hook sees what every owner-driven route did (memory-capture.ts). It never fails the request.
  const memoryLog = deps.memoryLog ?? new InProcessMemoryLog();
  const memory = userMemory({ log: memoryLog, facts: deps.memory, onError: (error, message) => app.log.warn(error, message) });
  let storyboardOf: ((projectId: string, jobId: string) => Promise<string | undefined>) | undefined;
  app.addHook("onSend", async (req, reply, payload) => {
    const route = req.routeOptions.url;
    // phone sessions are throwaway projects with no owner behind them
    if (!route?.startsWith("/v1/") || req.headers["x-scout-phone-session"]) return payload;
    // the app polls large views: don't parse what would never be recorded
    if (req.method === "GET" && !RECORDED_READS.has(route)) return payload;
    try {
      const projectId = project(req);
      // signed-out visitors may look at the demo workspace; what they look at is not its owner's doing
      if (projectId === deps.demoProject && req.method === "GET") return payload;
      const entries = await entriesFor({
        method: req.method,
        route,
        params: (req.params ?? {}) as Record<string, string>,
        body: req.body,
        status: reply.statusCode,
        payload: typeof payload === "string" && payload.startsWith("{") ? JSON.parse(payload) : undefined,
        sampleWriting: replayCreative && !deps.creativePrompting,
        storyboardOf: (jobId) => storyboardOf?.(projectId, jobId) ?? Promise.resolve(undefined),
      });
      if (entries.length) await memory.record(projectId, entries);
    } catch {
      /* no workspace on this request, or an unreadable payload: nothing to remember */
    }
    return payload;
  });

  /** Starting or revising research can spend provider credits, so it is rate limited per visitor when limits are configured. */
  const enterRun = async (req: FastifyRequest) => {
    const r = await deps.runLimits?.check(req.ip);
    if (r && !r.ok) {
      throw new HttpError(429, "budget_exceeded", r.reason === "daily" ? "Today's research budget for this site is used up. Try again tomorrow." : "Too many requests. Try again in a moment.", { retryAfterSeconds: r.retryAfterSeconds });
    }
  };

  const startRun = async (projectId: string, revision: Revision, budget: Budget = serverBudget) => {
    const run = await rewind.startRun(revision.investigationId, revision.number, deps.provider.mode);
    const ac = new AbortController();
    controllers.set(run.id, ac);
    const work = executePlan({
      rewind,
      provider: deps.provider,
      projectId,
      run,
      scope: revision.scope,
      plan: revision.plan,
      budget,
      cache: cacheFor(projectId),
      signal: ac.signal,
      emit: (e) => bus.publish(e),
    })
      .catch((e) => app.log.error(e))
      .finally(() => controllers.delete(run.id));
    deps.background?.(work);
    return run;
  };

  const staleRunMs = deps.staleRunMs ?? 120_000;
  const view = async (projectId: string, id: string, revision?: number): Promise<InvestigationView> => {
    let v = await rewind.view(projectId, id, revision);
    const last = v.runs.at(-1);
    if (last && (last.status === "running" || last.status === "queued") && Date.now() - Date.parse(last.startedAt) >= staleRunMs && !controllers.has(last.id)) {
      await rewind.closeStaleRuns(id, staleRunMs);
      v = await rewind.view(projectId, id, revision);
    }
    const { evidence, insights } = researchFindings(v.evidence, v.revision.scope);
    const order = { active: 0, reused: 1, preserved: 2, needs_check: 3, excluded: 4 } as const;
    evidence.sort((a, b) => order[a.applicability] - order[b.applicability]);
    return {
      investigation: v.investigation,
      revision: v.revision,
      revisions: v.revisions.map((r) => ({
        number: r.number, parentNumber: r.parentNumber, summary: r.summary, createdAt: r.createdAt, ...(r.said ? { said: r.said } : {}),
        ...(r.operation.operation === "restore_revision" ? { restoredFrom: r.operation.targetRevision } : {}),
      })),
      run: v.runs.at(-1),
      evidence,
      insights,
    };
  };

  const compileFor = async (text: string, ctx: CompileContext) => {
    const { op } = await compile(text, ctx, deps.ai?.intentModel());
    if (op.operation === "clarify") {
      throw new HttpError(422, "clarification_needed", op.question, op);
    }
    return op;
  };

  const captureCtx = async (projectId: string, captureId?: string): Promise<CompileContext["capture"]> => {
    if (!captureId) return undefined;
    const c = await deps.captures.get(projectId, captureId);
    if (!c) throw new HttpError(404, "not_found", "Capture not found.");
    return { id: c.id, title: c.title, selectedText: c.selectedText };
  };

  /**
   * The owner's own business, so "make a reel like Cadbury's" researches what they sell. A profile that cannot be read leaves it out:
   * understanding still works from the words alone.
   */
  const businessCtx = async (projectId: string): Promise<CompileContext["business"]> => {
    const p = await (deps.profiles ?? defaultProfiles).latest(projectId).catch(() => null);
    if (!p) return undefined;
    return {
      name: p.name,
      ...(p.category ? { category: p.category } : {}),
      ...(p.offerings.length ? { offerings: p.offerings.slice(0, 6) } : {}),
      ...(p.location?.city ? { city: p.location.city } : {}),
    };
  };

  // One live Talk to Scout call (VOICE-RT): a short-lived key for the browser, told who the owner is and what is on screen.
  const RealtimeBody = z.object({ lang: z.enum(["hi-IN", "en-IN"]).default("hi-IN"), research: z.object({ title: z.string().trim().min(1).max(200) }).optional() });
  app.post("/v1/ai/realtime", async (req) => {
    const projectId = project(req);
    if (!deps.realtime) throw new HttpError(503, "provider_unavailable", "Live voice isn't set up on this server. Chat with Scout instead.");
    const limit = await deps.aiLimits?.check(req.ip);
    if (limit && !limit.ok) throw new HttpError(429, "budget_exceeded", "Too many voice calls. Try again in a moment.", { retryAfterSeconds: limit.retryAfterSeconds });
    const p = RealtimeBody.safeParse(req.body ?? {});
    if (!p.success) throw new HttpError(400, "validation_failed", "Body must be {lang: hi-IN | en-IN, research?: {title}}.", p.error.issues);
    try {
      return await deps.realtime({ lang: p.data.lang, business: await businessCtx(projectId), ...(p.data.research ? { research: p.data.research } : {}) });
    } catch (e) {
      req.log.warn({ err: (e as Error).message }, "realtime session failed");
      throw new HttpError(503, "provider_unavailable", "Scout's live voice couldn't start just now. Try again, or chat with Scout.");
    }
  });

  // The voice guide on the setup screens (VOICE-ONB). A new owner has no workspace yet, so the account is what's checked.
  const GuideBody = z.object({ screen: z.enum(["role", "setup", "steps"]), lang: z.enum(["hi-IN", "en-IN"]).default("hi-IN"), accountType: z.enum(["business", "freelancer", "agency"]).optional() });
  const signedIn = async (req: FastifyRequest) => {
    if (browserAuth) {
      if (!(await browserAuth.identify(req))) throw new HttpError(401, "unauthorized", "Sign in to continue.");
      if (req.method !== "GET" && req.headers.origin !== browserAuth.origin) throw new HttpError(403, "unauthorized", "Open Scout to make changes.");
    } else if (deps.apiKey && req.headers.authorization !== `Bearer ${deps.apiKey}`) {
      throw new HttpError(401, "unauthorized", "Missing or wrong API key.");
    }
  };
  app.get(ACCOUNT_GUIDE, async (req, reply) => {
    await signedIn(req);
    reply.header("Cache-Control", "private, no-store");
    return { realtime: deps.realtime ? "on" : "off" };
  });
  app.post(ACCOUNT_GUIDE, async (req, reply) => {
    await signedIn(req);
    reply.header("Cache-Control", "private, no-store");
    if (!deps.realtime) throw new HttpError(503, "provider_unavailable", "Live voice isn't set up on this server. You can type instead.");
    const limit = await deps.aiLimits?.check(req.ip);
    if (limit && !limit.ok) throw new HttpError(429, "budget_exceeded", "Too many voice calls. Try again in a moment.", { retryAfterSeconds: limit.retryAfterSeconds });
    const p = GuideBody.safeParse(req.body);
    if (!p.success) throw new HttpError(400, "validation_failed", "Body must be {screen: role | setup | steps, lang?: hi-IN | en-IN, accountType?}.", p.error.issues);
    const { lang, screen, accountType } = p.data;
    try {
      return await deps.realtime({ lang, guide: { screen, ...(accountType ? { accountType } : {}) } });
    } catch (e) {
      req.log.warn({ err: (e as Error).message }, "voice guide session failed");
      throw new HttpError(503, "provider_unavailable", "Scout's voice couldn't start just now. You can type instead.");
    }
  });

  /** Apply a compiled op to an existing investigation and (if needed) start research. */
  /** The words behind an instruction, kept on the revision it makes (VGIT-01). */
  /** Its language is what the client heard the owner speak, else what the words are in; the reel is written in it. */
  const saidFrom = (body: { text: string; channel?: Said["channel"]; lang?: Said["lang"] }): Said => ({
    text: body.text.trim().slice(0, 2000),
    lang: body.lang ?? ownerLanguage(body.text),
    channel: body.channel ?? "unknown",
  });
  const applyOp = async (projectId: string, id: string, op: ResearchOp, idempotencyKey: string, reply: FastifyReply, budget?: Budget, said?: Said) => {
    if (op.operation === "export_investigation") {
      return reply.status(200).send({ export: await doExport(projectId, id, op.revision, op.format) });
    }
    if (op.operation === "weekly_move") return weeklyMove(projectId, idempotencyKey, reply, said);
    const res =
      op.operation === "restore_revision"
        ? await rewind.restore(projectId, id, op, idempotencyKey, said)
        : op.operation === "revise_investigation"
          ? await rewind.revise(projectId, id, op, idempotencyKey, said)
          : (() => {
              throw new HttpError(422, "clarification_needed", "That sounds like a new investigation. Start one from the home screen.");
            })();
    if (!res.replayed && res.revision.plan.some((d) => d.action === "run")) await startRun(projectId, res.revision, budget);
    return reply.status(res.replayed ? 200 : 201).send(await view(projectId, id, res.revision.number));
  };

  const doExport = async (projectId: string, id: string, revision: number, format: "markdown" | "obsidian" | "google_docs") => {
    const v = await view(projectId, id, revision);
    const input = { investigation: v.investigation, revision: v.revision, evidence: v.evidence, insights: v.insights, generatedAt: new Date().toISOString() };
    const md = briefMarkdown(input);
    if (format === "markdown") return { format, files: [{ path: "brief.md", content: md }] };
    if (format === "obsidian") return { format, files: obsidianVault(input) };
    if (!deps.composio) {
      return { format: "markdown" as const, fallbackFrom: "google_docs", reason: "Google Docs isn't connected yet.", files: [{ path: "brief.md", content: md }] };
    }
    try {
      const doc = await createGoogleDoc(deps.composio, `Scout brief: ${v.investigation.title}`, md);
      return { format, url: doc.url, files: [{ path: "brief.md", content: md }] };
    } catch (e) {
      return { format: "markdown" as const, fallbackFrom: "google_docs", reason: (e as Error).message, files: [{ path: "brief.md", content: md }] };
    }
  };

  /* ------------------------------------------------------------ routes */

  // The shop's own Instagram, through Composio: signed-in workspaces only, each its own Composio user.
  const InstagramPost = z.object({ videoUrl: z.string().url().startsWith("https://"), caption: z.string().trim().min(1).max(2200) });
  const needComposio = () => {
    if (!browserAuth || !deps.composio) throw new HttpError(503, "provider_unavailable", "Instagram posting is not available in this deployment.");
    return deps.composio;
  };
  const igFail = (e: unknown): never => {
    if (e instanceof InstagramNotConnected) throw new HttpError(409, "validation_failed", e.message, { connectLink: e.connectLink });
    throw new HttpError(502, "provider_unavailable", (e as Error).message);
  };
  app.post("/v1/share/instagram/connect", async (req) => {
    try { return await connectInstagram(needComposio(), project(req)); } catch (e) { return igFail(e); }
  });
  app.post("/v1/share/instagram/reel", async (req, reply) => {
    const body = InstagramPost.parse(req.body);
    try { return reply.status(201).send(await postReel(needComposio(), project(req), body)); } catch (e) { return igFail(e); }
  });
  app.get("/v1/share/instagram/results/:mediaId", async (req) => {
    const { mediaId } = z.object({ mediaId: z.string().regex(/^\d{5,30}$/) }).parse(req.params);
    try {
      const metrics = await reelResults(needComposio(), project(req), mediaId);
      return { metrics, say: sayResults(metrics) };
    } catch (e) { return igFail(e); }
  });

  await registerAiRoutes(app, {
    ai: deps.ai,
    limits: deps.aiLimits,
    realtime: !!deps.realtime,
    guard: (req) => void project(req),
    fail: (status, code, message, details) => {
      throw new HttpError(status, code, message, details);
    },
  });

  const defaultProfiles = new MemoryProfiles(); // shared by the onboarding and storyboard routes when no repo is supplied
  const storyboards = deps.storyboards ?? new MemoryStoryboards();

  /** The project's newest weekly-move revision (MOVE-02), with the street report it was built from when one was kept (STREET-03). */
  async function latestMoveRevision(projectId: string): Promise<Revision | undefined> {
    const inv = await rewind.weeklyMoveInvestigation(projectId);
    return inv ? (await rewind.view(projectId, inv.id)).revision : undefined;
  }

  /**
   * "Iss hafte kya promote karu?" spoken in the app (MOVE-02): this shop's street report and weekly move, kept as a Rewind revision
   * so an earlier move can be seen and restored. Needs the owner's profile (which shop) and live or replay research.
   * Asked again for the same shop within a day, the move reuses the street report its last revision kept (STREET-03): no provider calls.
   */
  async function weeklyMove(projectId: string, idempotencyKey: string | undefined, reply: FastifyReply, said?: Said) {
    const profile = await (deps.profiles ?? defaultProfiles).latest(projectId);
    if (!profile) throw new HttpError(422, "clarification_needed", "Tell me about your business first: paste a website or Google Maps link and I will build your profile.");
    if (!deps.onboardingTools) throw new HttpError(503, "provider_unavailable", "The weekly move needs live research (TREG_TOKEN) or the replay sample.");
    const query = profile.mapsUrl ?? [profile.name, profile.location?.city].filter(Boolean).join(", ");
    try {
      const kept = (await latestMoveRevision(projectId))?.street;
      const reused = kept && kept.query === query && kept.report.mode === deps.onboardingTools.mode && Date.now() - Date.parse(kept.report.generatedAt) < STREET_REUSE_MS ? kept.report : undefined;
      const report = reused ?? await buildStreetReport({ query, tools: deps.onboardingTools });
      const move = WeeklyMove.parse(buildWeeklyMove({ report, today: todayInIndia() }));
      const res = await rewind.recordMove(projectId, { move, category: profile.category ?? move.vertical, said, idempotencyKey, street: { query, report }, reusedStreet: Boolean(reused) });
      reply.header("x-scout-street", reused ? "reused" : "fresh");
      return reply.status(res.replayed ? 200 : 201).send({ ...(await view(projectId, res.investigation.id, res.revision.number)), move: res.revision.move ?? move });
    } catch (e) {
      if (e instanceof LinkError) throw new HttpError(400, "validation_failed", e.message);
      if (e instanceof ToolError && e.status === 429) throw new HttpError(429, "budget_exceeded", e.message);
      if (e instanceof HttpError || e instanceof RewindError) throw e;
      app.log.error(e);
      throw new HttpError(502, "provider_unavailable", "Could not read your street right now. Try again in a moment.");
    }
  }
  await registerStreetRoutes(app, {
    tools: deps.onboardingTools,
    firecrawlKey: deps.firecrawlKey,
    tavilyKey: deps.tavilyKey,
    sortReviews: deps.reviewSorter,
    corsHeader,
    enterRun,
    fail: (status, code, message, details) => {
      throw new HttpError(status, code, message, details);
    },
  });
  await registerOnboardingRoutes(app, {
    project,
    enterRun,
    tools: deps.onboardingTools,
    model: replayCreative ? replayProfile : profileModel(deps.ai),
    profiles: deps.profiles ?? defaultProfiles,
    fail: (status, code, message, details) => {
      throw new HttpError(status, code, message, details);
    },
  });

  await registerOutreachRoutes(app, {
    project,
    enterRun,
    tools: deps.onboardingTools,
    profiles: deps.profiles ?? defaultProfiles,
    dialer: deps.outreach?.dialer,
    testCallsPerDay: deps.outreach?.testCallsPerDay,
    now: deps.outreach?.now,
    fail: (status, code, message, details) => {
      throw new HttpError(status, code, message, details);
    },
  });

  await registerInterviewRoutes(app, {
    project,
    profiles: deps.profiles ?? defaultProfiles,
    calls: deps.interview?.calls ?? new MemoryCalls(),
    provider: deps.interview?.provider,
    model: deps.interview?.model,
    limits: deps.interview?.limits ?? { perProjectPerDay: 0, perDay: 0 },
    webhookSecret: deps.interview?.webhookSecret,
    onTranscript: (call, transcript, mode) => memory.record(call.projectId, [callEntry(call, transcript, mode)]),
    onFacts: deps.memory && (async (call, facts, transcript) => {
      // the call's entry takes the story lines first: no fact is kept that forgetting the call would leave behind
      const { event, key } = callEntry(call, transcript, "live", facts.map((fact) => fact.text));
      await memoryLog.add(call.projectId, event, key);
      const store = await deps.memory!();
      await Promise.all(facts.map((fact) => store.add(call.projectId, fact)));
    }),
    fail: (status, code, message, details) => {
      throw new HttpError(status, code, message, details);
    },
  });

  const photos = deps.businessPhotos ?? new MemoryBusinessPhotos();
  const references = (projectId: string, profileId: string) => referenceImages(photos, { projectId, profileId });
  // The business behind the storyboard's own profile. Profiles are read by latest only, so after the owner sets up another business the
  // older storyboard gets no business brief rather than the new one's, which would contradict its photos.
  const shop = async (projectId: string, profileId: string) => {
    const profile = await (deps.profiles ?? defaultProfiles).latest(projectId);
    return shopBrief(profile?.id === profileId ? profile : null);
  };
  await registerCreativeRoutes(app, {
    project,
    enterRun,
    view,
    model: deps.creativePrompting?.storyboard ?? (replayCreative ? replayStoryboard : deps.ai && storyboardModel(deps.ai)),
    profiles: deps.profiles ?? defaultProfiles,
    storyboards,
    videoApproved: async (projectId, storyboardId) => Boolean(await renders.approvedAt({ projectId, storyboardId })),
    lockBoard: (projectId, storyboardId) => lockBoard(stills, { projectId, storyboardId }),
    forgetPicture: (projectId, storyboardId, shot) => stills.remove({ projectId, storyboardId, shot }),
    memory: memory.digest,
    latestMove: async (projectId) => {
      const rev = await latestMoveRevision(projectId);
      return rev?.move ? { move: rev.move, ...(rev.street ? { street: rev.street.report } : {}) } : undefined;
    },
    references,
    fail: (status, code, message, details) => {
      throw new HttpError(status, code, message, details);
    },
  });

  await registerPhotoRoutes(app, {
    project,
    enterRun,
    profiles: deps.profiles ?? defaultProfiles,
    photos,
    pick: deps.photoPicker,
    fromWebsite: deps.websitePhotos,
    tools: deps.onboardingTools,
    get: deps.photoGet,
    background: deps.background,
    fail: (status, code, message) => {
      throw new HttpError(status, code, message);
    },
  });

  const stills = deps.storyboardImages ?? new MemoryStoryboardImages();
  await registerImageRoutes(app, {
    project,
    enterRun,
    storyboards,
    images: stills,
    generation: deps.imageGeneration,
    writePrompt: deps.creativePrompting?.writeShot,
    references,
    shop,
    fail: (status, code, message) => {
      throw new HttpError(status, code, message);
    },
  });

  const renders = deps.render?.renders ?? new MemoryRenders();
  storyboardOf = async (projectId, jobId) => (await renders.get(projectId, jobId))?.storyboardId;
  await registerMemoryRoutes(app, {
    project,
    log: memoryLog,
    facts: deps.memory,
    profiles: deps.profiles ?? defaultProfiles,
    memory,
    fail: (status, code, message) => {
      throw new HttpError(status, code, message);
    },
  });
  await registerRenderRoutes(app, {
    project,
    storyboards,
    images: stills,
    renders,
    objects: deps.render?.objects,
    speak: deps.render?.speak,
    silentVoice: deps.render?.silentVoice ?? false,
    motion: deps.render?.motion,
    references,
    writePrompt: deps.creativePrompting?.writeShot,
    shop,
    background: deps.background,
    limits: deps.render?.limits ?? { perProjectPerDay: 3, perDay: 10 },
    tools: deps.render?.tools,
    renderer: deps.render?.renderer,
    media: deps.render?.media,
    shareKey: deps.render?.shareKey ?? randomBytes(32).toString("hex"),
    fail: (status, code, message) => {
      throw new HttpError(status, code, message);
    },
  });

  const replayOfReel = (projectId: string, board: Storyboard) =>
    reelIsReplay({
      sources: (p, id, revision) => rewind.view(p, id, revision),
      profileModes: async (p) => ((await (deps.profiles ?? defaultProfiles).latest(p))?.sources ?? []).map((s) => s.mode),
    }, projectId, board);
  registerGeneratedReels(app, {
    identify: async (req) => browserAuth?.identify(req),
    accounts: deps.accounts,
    renders,
    storyboards,
    objects: deps.render?.objects,
    replay: replayOfReel,
    fail: (status, code, message) => {
      throw new HttpError(status, code, message);
    },
  });

  await registerFeedRoutes(app, {
    project,
    repo: deps.feed ?? new MemoryFeed(),
    profiles: deps.profiles ?? defaultProfiles,
    storyboards,
    renders,
    objects: deps.render?.objects,
    replay: replayOfReel,
    fail: (status, code, message) => {
      throw new HttpError(status, code, message);
    },
  });

  if (deps.moveCall) {
    await registerMoveCall(app, { ...deps.moveCall, fail: (status, code, message) => { throw new HttpError(status, code, message); } });
  }

  if (deps.phoneSecret) {
    await registerPhoneRoutes(app, {
      secret: deps.phoneSecret,
      fail: (status, code, message) => {
        throw new HttpError(status, code, message);
      },
    });
  }

  app.get("/v1/health", async () => ({
    ok: true,
    // Which build is serving: Vercel sets these at build time, so a check can compare live against main.
    commit: (process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GIT_COMMIT ?? "unknown").slice(0, 7),
    branch: process.env.VERCEL_GIT_COMMIT_REF ?? null,
    webEnrichment: deps.webEnrichment ? "on" : "off",
    moveCall: deps.moveCall ? "on" : "off",
    ...(deps.liveBudget ? { budget: await deps.liveBudget() } : {}),
    contracts: CONTRACTS_VERSION,
    mode: deps.provider.mode,
    creativeReplay: Boolean(replayCreative && !deps.creativePrompting),
    provider: deps.provider.name,
    store: deps.storeKind,
    media: deps.mediaKind ?? "memory",
    googleDocs: Boolean(deps.composio),
    limits: { maxCalls: serverBudget.maxCalls, maxCostMicroUsd: serverBudget.maxCostMicroUsd, taskTimeoutMs: serverBudget.taskTimeoutMs },
  }));

  /**
   * Public, content-free counters for the landing page's live board. No auth, no project:
   * only counts and sums, never text, ids or URLs. Cached for 2 s so a busy landing page
   * costs at most one aggregate query every 2 s.
   */
  let totalsCache: { at: number; body: unknown } | null = null;
  app.get("/v1/stats", async (_req, reply) => {
    if (!totalsCache || Date.now() - totalsCache.at > 2000) {
      const t = await rewind.totals();
      totalsCache = {
        at: Date.now(),
        body: { ...t, mode: deps.provider.mode, savedByReuse: t.reusedTasks + t.cacheHits, at: new Date().toISOString() },
      };
    }
    // Public and content-free: let the CDN absorb the landing page's polling instead of querying the database for every visitor.
    // Vercel caches function responses from its own header (it strips s-maxage from Cache-Control before the browser sees it), and a
    // `Vary: Origin` (added by the CORS plugin) splits the cache per origin or stops it caching at all: this endpoint is public, so
    // answer any origin the same way and drop the Vary.
    reply.header("cache-control", "public, max-age=2");
    reply.header("vercel-cdn-cache-control", "public, max-age=10, stale-while-revalidate=60");
    reply.header("access-control-allow-origin", "*");
    reply.removeHeader("vary");
    return totalsCache.body;
  });

  app.post("/v1/captures", async (req, reply) => {
    const projectId = project(req);
    const input = CaptureInput.parse({ ...(req.body as object), projectId });
    const capture: Capture = {
      ...input,
      selectedText: input.selectedText?.slice(0, 4000),
      id: `cap_${randomUUID().slice(0, 12)}`,
      createdAt: new Date().toISOString(),
      contentHash: createHash("sha256").update(JSON.stringify([input.url, input.title, input.selectedText, input.mediaAssetId, input.playbackSeconds])).digest("hex"),
    };
    await deps.captures.put(capture);
    return reply.status(201).send(capture);
  });

  app.get("/v1/investigations", async (req) => ({ investigations: await rewind.list(project(req)) }));

  app.post("/v1/investigations", async (req, reply) => {
    const projectId = project(req);
    await enterRun(req);
    const body = InstructionInput.parse(req.body);
    const op = await compileFor(body.text, { capture: await captureCtx(projectId, body.captureId), business: await businessCtx(projectId) });
    if (op.operation === "weekly_move") return weeklyMove(projectId, body.idempotencyKey, reply, saidFrom(body));
    if (op.operation !== "create_investigation") {
      throw new HttpError(422, "clarification_needed", "Open an investigation first, then ask me to change it.");
    }
    const s = op.scope;
    const title = `${s.category.charAt(0).toUpperCase()}${s.category.slice(1)} ads${s.topics.length ? ` and ${s.topics.join(", ")}` : ""}${s.brandOrigin === "indian" ? ", Indian brands" : ""}`;
    const res = await rewind.create(projectId, op, { idempotencyKey: body.idempotencyKey, title, said: saidFrom(body) });
    if (!res.replayed) await startRun(projectId, res.revision, budgetFor(body.budget));
    return reply.status(res.replayed ? 200 : 201).send(await view(projectId, res.investigation.id));
  });

  app.get<{ Params: { id: string }; Querystring: { revision?: string } }>("/v1/investigations/:id", async (req) => {
    const r = req.query.revision ? Number(req.query.revision) : undefined;
    return view(project(req), req.params.id, Number.isFinite(r) ? r : undefined);
  });

  app.get<{ Params: { id: string } }>("/v1/investigations/:id/revisions", async (req) => {
    const v = await view(project(req), req.params.id);
    return { revisions: v.revisions, active: v.investigation.activeRevision };
  });

  /** Spoken follow-up: compiled into revise / restore / export against baseRevision. */
  app.post<{ Params: { id: string } }>("/v1/investigations/:id/revise", async (req, reply) => {
    const projectId = project(req);
    await enterRun(req);
    const body = ReviseInput.parse(req.body);
    const base = await rewind.view(projectId, req.params.id, body.baseRevision);
    const op = await compileFor(body.text, {
      current: { revision: body.baseRevision, parentRevision: base.revision.parentNumber, scope: base.revision.scope },
      capture: await captureCtx(projectId, body.captureId),
      business: await businessCtx(projectId),
    });
    return applyOp(projectId, req.params.id, op, body.idempotencyKey, reply, budgetFor(body.budget), saidFrom(body));
  });

  app.post<{ Params: { id: string } }>("/v1/investigations/:id/restore", async (req, reply) => {
    const projectId = project(req);
    await enterRun(req); // a restore re-plans tasks that never succeeded as "run", so it can start paid research too
    const body = RestoreInput.parse(req.body);
    return applyOp(projectId, req.params.id, { operation: "restore_revision", ...body }, body.idempotencyKey, reply);
  });

  app.post<{ Params: { id: string } }>("/v1/investigations/:id/export", async (req) => {
    const projectId = project(req);
    const body = ExportInput.parse(req.body);
    return { export: await doExport(projectId, req.params.id, body.revision, body.format) };
  });

  app.post<{ Params: { id: string } }>("/v1/runs/:id/cancel", async (req) => {
    const projectId = project(req);
    const run = await rewind.cancelRunFor(projectId, req.params.id); // 404 for another project's run
    controllers.get(req.params.id)?.abort();
    return { run };
  });

  app.post("/v1/media/:id/index", async () => {
    throw new HttpError(501, "provider_unavailable", "Media indexing runs in the Python worker (workers/media). The API endpoint lands with MF-03 in plan.md.");
  });

  /** Server-sent events: progress hints for one investigation. */
  app.get<{ Params: { id: string }; Querystring: { after?: string; run?: string } }>("/v1/investigations/:id/events", async (req, reply) => {
    const projectId = project(req);
    await rewind.view(projectId, req.params.id); // 404s across tenants
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "private, no-store, no-transform",
      connection: "keep-alive",
      ...corsHeader(req.headers.origin),
    });
    const write = (e: unknown) => res.write(`data: ${JSON.stringify(e)}\n\n`);
    for (const e of bus.since(req.params.id, req.query.run, Number(req.query.after ?? -1))) write(e);
    const off = bus.subscribe(req.params.id, write);
    const ping = setInterval(() => res.write(": ping\n\n"), 15000);
    req.raw.on("close", () => {
      off();
      clearInterval(ping);
    });
  });

  return app;
}
