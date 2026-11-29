import { Rewind, MemoryStore, SqlStore, pgPoolClient, type SqlClient } from "@scout/rewind";
import { MemoryResponseCache, ReplayProvider, SqlResponseCache, TregProvider, type ReplayFixture, type ResearchProvider, type ResponseCache } from "@scout/research";
import { buildApp, MemoryCaptures, SqlCaptures, type AppDeps } from "./app.js";
import { integrationsFrom, type Config } from "./config.js";
import { sslFor } from "./db-ssl.js";

/**
 * One place that turns config into a running app, shared by the long-lived server (server.ts)
 * and the Vercel function (vercel.ts). Callers decide the fallback database and the fixture source,
 * because those are the parts that differ between a laptop and a serverless host.
 */
export interface BootstrapOptions {
  cfg: Config;
  fixture: () => ReplayFixture;
  /** Used only when DATABASE_URL is unset. */
  fallbackDb?: () => Promise<{ db: SqlClient; kind: string }>;
  background?: AppDeps["background"];
  logger?: boolean;
}

export async function bootstrap(o: BootstrapOptions) {
  const { cfg } = o;
  let rewind: Rewind;
  let captures: AppDeps["captures"];
  let cacheFor: (projectId: string) => ResponseCache;
  let kind: string;

  const sql = cfg.DATABASE_URL ? await postgres(cfg.DATABASE_URL) : await o.fallbackDb?.();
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

  const provider: ResearchProvider =
    cfg.SCOUT_MODE === "live"
      ? new TregProvider({ token: cfg.TREG_TOKEN!, baseUrl: cfg.TREG_BASE_URL })
      : new ReplayProvider(o.fixture(), { latencyMs: cfg.SCOUT_REPLAY_LATENCY_MS });

  const app = await buildApp({
    rewind,
    provider,
    captures,
    apiKey: cfg.SCOUT_API_KEY,
    allowedOrigins: cfg.ALLOWED_ORIGINS.split(",").map((s) => s.trim()),
    budget: { maxCalls: cfg.BUDGET_MAX_CALLS, maxCostMicroUsd: cfg.BUDGET_MAX_COST_MICRO_USD, taskTimeoutMs: 20_000, retries: 1 },
    composio: cfg.COMPOSIO_API_KEY && cfg.COMPOSIO_USER_ID ? { apiKey: cfg.COMPOSIO_API_KEY, userId: cfg.COMPOSIO_USER_ID, baseUrl: cfg.COMPOSIO_BASE_URL } : undefined,
    storeKind: kind,
    cacheFor,
    background: o.background,
    integrations: integrationsFrom(cfg),
    logger: o.logger ?? true,
  });
  return { app, kind };
}

async function postgres(url: string): Promise<{ db: SqlClient; kind: string }> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: url, max: 5, ssl: sslFor(url) });
  return { db: pgPoolClient(pool as never), kind: "postgres" };
}
