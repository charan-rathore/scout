import { mintRealtimeSecret } from "./ai/realtime.js";
import { Rewind, MemoryStore, SqlStore, pgPoolClient, type SqlClient } from "@scout/rewind";
import { MemoryResponseCache, ReplayProvider, SqlResponseCache, TregProvider, type ReplayFixture, type ResearchProvider, type ResponseCache } from "@scout/research";
import { buildApp, MemoryCaptures, SqlCaptures, type AppDeps } from "./app.js";
import { r2Config, type Config } from "./config.js";
import { sslFor } from "./db-ssl.js";
import { createMemorySpendGuard, createSqlSpendGuard, withSpendGuard, type SpendGuard } from "./live-guard.js";
import { createReplayTools, createTregTools, type OnboardingFixture, type OnboardingTools } from "@scout/onboarding";
import { MemoryProfiles, SqlProfiles } from "./profiles.js";
import { SqlMemoryLog } from "./memory-log.js";
import { MemoryStoryboards, SqlStoryboards } from "./storyboards.js";
import { Accounts } from "./accounts.js";
import { verifyWorkspaceSession, type GoogleAuthConfig } from "./account-routes.js";
import { geminiImageProvider, lyriaMusicProvider, omniVideoProvider } from "@scout/creative";
import { SqlStoryboardImages } from "./storyboard-images.js";
import { MemoryObjectStore, r2ObjectStore } from "./object-store.js";
import { SqlRenders } from "./renders.js";
import { SqlFeed } from "./feed.js";
import { omniClipProvider } from "./omni.js";
import { voyagerClipProvider, voyagerImageProvider } from "./voyager.js";
import { SqlCalls } from "./interview-calls.js";
import { interviewModel, liveCallProvider, replayCalls } from "./interview.js";
import { bolnaDialer } from "./outreach.js";
import { openAiCreative } from "./ai/openai-creative.js";
import { openAiIntentModel } from "./ai/openai-intent.js";
import { openAiPhotoPicker } from "./ai/openai-photos.js";
import { openAiReviewSorter } from "./ai/openai-reviews.js";
import { SqlBusinessPhotos } from "./business-photos.js";
import { sqlMoveCallLimits } from "./move-call-limits.js";

/**
 * One place that turns config into a running app, shared by the long-lived server (server.ts)
 * and the Vercel function (vercel.ts). Callers decide the fallback database and the fixture source,
 * because those are the parts that differ between a laptop and a serverless host.
 */
export interface BootstrapOptions {
  cfg: Config;
  fixture: () => ReplayFixture;
  /** The recorded sample business for onboarding in replay mode. */
  onboardingFixture?: () => OnboardingFixture;
  /** Used only when DATABASE_URL is unset. */
  fallbackDb?: () => Promise<{ db: SqlClient; kind: string }>;
  background?: AppDeps["background"];
  /** Called with the Postgres pool when one is created. The Vercel entry uses it to release idle connections before an instance is frozen. */
  onPool?: (pool: import("pg").Pool) => void;
  logger?: boolean;
}

export async function bootstrap(o: BootstrapOptions) {
  const { cfg } = o;
  let rewind: Rewind;
  let captures: AppDeps["captures"];
  let cacheFor: (projectId: string) => ResponseCache;
  let kind: string;

  const sql = cfg.DATABASE_URL ? await postgres(cfg.DATABASE_URL, cfg.DATABASE_POOL_MAX, o.onPool) : await o.fallbackDb?.();
  const auth = cfg.SCOUT_AUTH_ORIGIN && cfg.SUPABASE_AUTH_URL && cfg.SUPABASE_AUTH_PUBLISHABLE_KEY ? {
    origin: cfg.SCOUT_AUTH_ORIGIN, supabaseUrl: cfg.SUPABASE_AUTH_URL, publishableKey: cfg.SUPABASE_AUTH_PUBLISHABLE_KEY,
    passwordReset: cfg.SCOUT_PASSWORD_RESET === "on",
    ...(cfg.GOOGLE_OAUTH_CLIENT_ID && cfg.GOOGLE_OAUTH_CLIENT_SECRET
      ? { google: { clientId: cfg.GOOGLE_OAUTH_CLIENT_ID, clientSecret: cfg.GOOGLE_OAUTH_CLIENT_SECRET } } : {}),
  } satisfies GoogleAuthConfig : undefined;
  if (auth && !sql) throw new Error("Google sign-in needs a SQL database with the workspace accounts migration.");
  if (cfg.SCOUT_VIDEO_CLIPS === "on" && !sql) throw new Error("AI motion clips need a database for the shared daily spending cap.");
  if (cfg.SCOUT_STORYBOARD_IMAGES === "on" && !sql) throw new Error("Storyboard image generation needs a database for saved stills and the shared daily cap.");
  if (cfg.BOLNA_API_KEY && cfg.BOLNA_MOVE_AGENT_ID && !sql) throw new Error("Outbound move calls need a SQL database for shared call admission.");
  if (sql) {
    rewind = new Rewind(new SqlStore(sql.db));
    captures = new SqlCaptures(sql.db);
    cacheFor = (projectId) => new SqlResponseCache(sql.db, projectId);
    kind = sql.kind;
  } else {
    // No database at all: in-process memory. Honest about it in /v1/health.
    rewind = new Rewind(new MemoryStore());
    captures = new MemoryCaptures();
    const cache = new MemoryResponseCache();
    cacheFor = () => cache;
    kind = "memory (ephemeral: set DATABASE_URL to keep investigations)";
  }

  let provider: ResearchProvider =
    cfg.SCOUT_MODE === "live"
      ? new TregProvider({ token: cfg.TREG_TOKEN!, baseUrl: cfg.TREG_BASE_URL })
      : new ReplayProvider(o.fixture(), { latencyMs: cfg.SCOUT_REPLAY_LATENCY_MS });
  // One daily cap for everything that spends the research balance: research calls and onboarding fetches share it.
  let guard: SpendGuard | undefined;
  if (cfg.SCOUT_MODE === "live" && cfg.LIVE_DAILY_COST_MICRO_USD) {
    guard = sql ? createSqlSpendGuard(sql.db, cfg.LIVE_DAILY_COST_MICRO_USD) : createMemorySpendGuard(cfg.LIVE_DAILY_COST_MICRO_USD);
    provider = withSpendGuard(provider, guard);
  }
  const onboardingTools: OnboardingTools | undefined =
    cfg.SCOUT_MODE === "live"
      ? createTregTools({ token: cfg.TREG_TOKEN!, baseUrl: cfg.TREG_BASE_URL, reserve: guard ? (n) => guard!.reserve(n) : undefined })
      : o.onboardingFixture
        ? createReplayTools(o.onboardingFixture())
        : undefined;
  const profiles = sql ? new SqlProfiles(sql.db) : new MemoryProfiles();
  const storyboards = sql ? new SqlStoryboards(sql.db) : new MemoryStoryboards();

  const r2 = r2Config(cfg);
  const objects = sql && r2 ? await r2ObjectStore(r2) : undefined;
  const aiStack = await ai(cfg, sql?.db);
  const useVoyager = cfg.SCOUT_MEDIA_PROVIDER === "voyager" && Boolean(cfg.VOYAGER_API_KEY);
  const liveCalls = cfg.BOLNA_API_KEY && cfg.BOLNA_ONBOARDING_AGENT_ID;
  // A live call phones a real person, so it needs a signed-in owner behind it. Without sign-in only the labelled replay sample can run.
  if (liveCalls && !auth) throw new Error("The Bolna onboarding interview needs Google sign-in, because it places calls that cost money.");
  const interview = {
    calls: sql ? new SqlCalls(sql.db) : undefined,
    limits: { perProjectPerDay: cfg.ONBOARDING_CALLS_PER_PROJECT_PER_DAY, perDay: cfg.ONBOARDING_CALLS_PER_DAY },
    webhookSecret: cfg.BOLNA_WEBHOOK_SECRET,
    ...(liveCalls
      ? { provider: liveCallProvider({ apiKey: cfg.BOLNA_API_KEY!, agentId: cfg.BOLNA_ONBOARDING_AGENT_ID!, from: cfg.BOLNA_FROM_NUMBER }), model: interviewModel(aiStack.ai) }
      : cfg.SCOUT_MODE === "replay" ? replayCalls : {}),
  };
  const { createLimits, createSqlLimits } = await import("./ai/index.js");
  const runCfg = { perIpPerMinute: cfg.RUN_PER_IP_PER_MINUTE, dailyCalls: cfg.RUN_DAILY_CALLS, name: "run" };
  const runLimits = cfg.RUN_LIMITS === "on" ? (sql ? createSqlLimits(sql.db, runCfg) : createLimits(runCfg)) : undefined;
  const accounts = sql ? new Accounts(sql.db) : undefined;
  const resetLimit = (name: string, perIpPerMinute: number, dailyCalls: number) => {
    const limit = { name, perIpPerMinute, dailyCalls };
    return sql ? createSqlLimits(sql.db, limit) : createLimits(limit);
  };
  const passwordReset = { perVisitor: resetLimit("reset-ip", 5, 1000), perEmail: resetLimit("reset-email", 2, 1000), perSave: resetLimit("reset-save", 10, 2000) };
  const app = await buildApp({
    ...(guard ? { liveBudget: async () => ({ dailyCapMicroUsd: cfg.LIVE_DAILY_COST_MICRO_USD ?? 0, remainingMicroUsd: await guard!.remaining() }) } : {}),
    webEnrichment: Boolean(cfg.FIRECRAWL_API_KEY || cfg.TAVILY_API_KEY),
    rewind,
    provider,
    captures,
    apiKey: cfg.SCOUT_API_KEY,
    accounts,
    auth,
    passwordReset,
    allowedOrigins: cfg.ALLOWED_ORIGINS.split(",").map((s) => s.trim()),
    budget: { maxCalls: cfg.BUDGET_MAX_CALLS, maxCostMicroUsd: cfg.BUDGET_MAX_COST_MICRO_USD, taskTimeoutMs: 20_000, retries: 1 },
    firecrawlKey: cfg.FIRECRAWL_API_KEY?.trim() || undefined,
    tavilyKey: cfg.TAVILY_API_KEY?.trim() || undefined,
    memoryLog: sql ? new SqlMemoryLog(sql.db) : undefined,
    // shop memory: Atlas when configured (connected on first use, so a slow cluster never blocks boot), else Postgres, else in-process
    memory: (() => {
      let p: Promise<import("./shop-memory.js").MemoryStore> | undefined;
      const uri = cfg.MONGODB_URI?.trim();
      return () => (p ??= import("./shop-memory.js").then((m) => (uri ? m.connectMongoStore(uri).catch((e) => { p = undefined; throw e; }) : sql ? m.sqlStore(sql.db) : m.memoryStore())));
    })(),
    composio: !auth && cfg.COMPOSIO_API_KEY && cfg.COMPOSIO_USER_ID ? { apiKey: cfg.COMPOSIO_API_KEY, userId: cfg.COMPOSIO_USER_ID, baseUrl: cfg.COMPOSIO_BASE_URL } : undefined,
    storeKind: kind,
    cacheFor,
    background: o.background,
    ai: aiStack.ai,
    aiLimits: aiStack.limits,
    creativePrompting: cfg.OPENAI_API_KEY ? openAiCreative(cfg.OPENAI_API_KEY) : undefined,
    realtime: cfg.OPENAI_API_KEY ? (c) => mintRealtimeSecret(cfg.OPENAI_API_KEY!, c) : undefined,
    publicAi: cfg.AI_GATEWAY_PUBLIC === "on",
    demoProject: cfg.SCOUT_DEMO_PROJECT,
    runLimits,
    profiles,
    storyboards,
    interview,
    outreach: {
      testCallsPerDay: cfg.OUTREACH_TEST_CALLS_PER_DAY,
      // Real outreach calls cost money and ring a phone: only with sign-in, an agent, and at least one team test number.
      dialer: auth && cfg.BOLNA_API_KEY && cfg.BOLNA_OUTREACH_AGENT_ID && cfg.OUTREACH_TEST_NUMBERS.trim()
        ? bolnaDialer({ apiKey: cfg.BOLNA_API_KEY, agentId: cfg.BOLNA_OUTREACH_AGENT_ID, from: cfg.BOLNA_FROM_NUMBER, testNumbers: cfg.OUTREACH_TEST_NUMBERS })
        : undefined,
    },
    render: {
      renders: sql ? new SqlRenders(sql.db) : undefined,
      // Reels live in R2. With no database at all (a local run) they stay in memory; a hosted server without R2 reports rendering as unavailable.
      objects: objects ?? (sql ? undefined : new MemoryObjectStore()),
      // WhatsApp share links (WA-01) must verify on any instance, so the key comes from a server secret, kept apart by its prefix.
      shareKey: objects && r2 ? `reel-share:${r2.secretAccessKey}` : undefined,
      speak: aiStack.ai && (async (text, language) => {
        const spoken = await aiStack.ai!.speak(text, language, "narrator");
        return spoken ? { bytes: Buffer.from(spoken.audio) } : null;
      }),
      silentVoice: cfg.SCOUT_MODE === "replay",
      motion: cfg.SCOUT_VIDEO_CLIPS === "on" && sql && (useVoyager || cfg.GEMINI_API_KEY) ? {
        provider: useVoyager
          ? voyagerClipProvider({ apiKey: cfg.VOYAGER_API_KEY!, model: cfg.VOYAGER_VIDEO_MODEL, resolution: cfg.VOYAGER_VIDEO_RESOLUTION })
          : omniClipProvider({ apiKey: cfg.GEMINI_API_KEY!, model: cfg.GEMINI_VIDEO_MODEL, resolution: cfg.GEMINI_VIDEO_RESOLUTION }),
        spend: createSqlSpendGuard(sql.db, cfg.GEMINI_VIDEO_DAILY_CAP_MICRO_USD, Date.now, useVoyager ? "voyager-video-cost" : "gemini-video-cost"),
        nativeVoice: !useVoyager && cfg.SCOUT_REEL_VOICE === "omni",
      } : undefined,
      limits: { perProjectPerDay: cfg.RENDER_PER_PROJECT_PER_DAY, perDay: cfg.RENDER_PER_DAY },
      media: cfg.GEMINI_API_KEY ? {
        music: cfg.SCOUT_REEL_MUSIC === "on" ? lyriaMusicProvider(cfg.GEMINI_API_KEY) : undefined,
        video: cfg.SCOUT_REEL_MOTION_SHOTS > 0 ? omniVideoProvider(cfg.GEMINI_API_KEY) : undefined,
        motionShots: cfg.SCOUT_REEL_MOTION_SHOTS,
      } : undefined,
    },
    storyboardImages: sql ? new SqlStoryboardImages(sql.db, objects) : undefined,
    businessPhotos: sql ? new SqlBusinessPhotos(sql.db, objects) : undefined,
    photoPicker: cfg.OPENAI_API_KEY ? openAiPhotoPicker(cfg.OPENAI_API_KEY) : undefined,
    reviewSorter: cfg.OPENAI_API_KEY ? openAiReviewSorter(cfg.OPENAI_API_KEY) : undefined,
    feed: sql ? new SqlFeed(sql.db) : undefined,
    mediaKind: sql ? (objects ? "r2" : "postgres") : "memory",
    imageGeneration: cfg.SCOUT_STORYBOARD_IMAGES === "on" && sql && (useVoyager || cfg.GEMINI_API_KEY) ? {
      provider: useVoyager ? voyagerImageProvider({ apiKey: cfg.VOYAGER_API_KEY!, model: cfg.VOYAGER_IMAGE_MODEL }) : geminiImageProvider(cfg.GEMINI_API_KEY!),
      spend: createSqlSpendGuard(sql.db, cfg.GEMINI_IMAGE_DAILY_CAP_MICRO_USD, Date.now, useVoyager ? "voyager-image-cost" : "gemini-image-cost"),
    } : undefined,
    onboardingTools,
    replayCreativeSample: onboardingTools?.mode === "replay" && aiStack.tier === "off",
    trustProxy: cfg.TRUST_PROXY === "on",
    phoneSecret: cfg.PHONE_SESSION_SECRET,
    ...(cfg.BOLNA_API_KEY && cfg.BOLNA_MOVE_AGENT_ID
      ? { moveCall: { apiKey: cfg.BOLNA_API_KEY, agentId: cfg.BOLNA_MOVE_AGENT_ID, from: cfg.BOLNA_FROM_NUMBER, perDay: cfg.MOVE_CALLS_PER_DAY, limits: sqlMoveCallLimits(sql!.db, cfg.MOVE_CALLS_PER_DAY, cfg.BOLNA_API_KEY) } }
      : {}),
    logger: o.logger ?? true,
  });
  const relay = auth && accounts && aiStack.limits ? {
    origin: new URL(auth.origin).origin,
    limits: aiStack.limits,
    verify: (req: import("node:http").IncomingMessage, projectId: string | null) => verifyWorkspaceSession(accounts, auth.origin, req.headers.cookie, projectId),
  } : undefined;
  return { app, kind, aiTier: aiStack.tier, relay };
}

/** Pool settings. Idle connections are dropped after 10 s and a connection attempt gives up after 8 s, so a saturated pooler fails fast instead of hanging a request. */
export function poolOptions(url: string, max: number) {
  return { connectionString: url, max, ssl: sslFor(url), idleTimeoutMillis: 10_000, connectionTimeoutMillis: 8_000 };
}

async function postgres(url: string, max: number, onPool?: (pool: import("pg").Pool) => void): Promise<{ db: SqlClient; kind: string }> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool(poolOptions(url, max));
  onPool?.(pool);
  return { db: pgPoolClient(pool as never), kind: "postgres" };
}

async function ai(cfg: Config, db?: SqlClient) {
  const { SarvamAIClient } = await import("sarvamai");
  const { createAi, createLimits, createSqlLimits, openrouterProviders } = await import("./ai/index.js");
  const limitCfg = { perIpPerMinute: cfg.AI_PER_IP_PER_MINUTE, dailyCalls: cfg.AI_DAILY_CALLS };
  const sarvam = cfg.SARVAM_API_KEY ? (new SarvamAIClient({ apiSubscriptionKey: cfg.SARVAM_API_KEY }) as unknown as import("./ai/index.js").SarvamLike) : undefined;
  return {
    ai: createAi({
      sarvam, sttMode: cfg.SARVAM_STT_MODE, gatewayUrl: cfg.SCOUT_AI_GATEWAY_URL,
      intent: cfg.OPENAI_API_KEY ? openAiIntentModel(cfg.OPENAI_API_KEY) : undefined,
      brain: cfg.OPENROUTER_API_KEY ? openrouterProviders({
        apiKey: cfg.OPENROUTER_API_KEY, model: cfg.OPENROUTER_MODEL, appUrl: cfg.SCOUT_AUTH_ORIGIN,
        // One line per call in the server log; the full trace (prompt, output, cost) is in OpenRouter's activity log.
        onTrace: (t) => console.info(JSON.stringify({ brain: t })),
      }) : undefined,
    }),
    // Shared across instances when there is a database (serverless hosts); per-process otherwise.
    limits: cfg.AI_GATEWAY_LIMITS === "on" ? (db ? createSqlLimits(db, limitCfg) : createLimits(limitCfg)) : undefined,
    tier: sarvam ? "own key" : cfg.SCOUT_AI_GATEWAY_URL ? "scout cloud" : "off",
  };
}
