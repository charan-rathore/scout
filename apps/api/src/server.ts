import { readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Rewind, SqlStore, coreMigrationSql, pgPoolClient, pgliteClient, type SqlClient } from "@scout/rewind";
import { ReplayProvider, SqlResponseCache, TregProvider, type ReplayFixture, type ResearchProvider } from "@scout/research";
import { buildApp, SqlCaptures } from "./app.js";
import { loadConfig } from "./config.js";
import { sslFor } from "./db-ssl.js";

const cfg = loadConfig();

async function database(): Promise<{ db: SqlClient; kind: string }> {
  if (cfg.DATABASE_URL) {
    const { default: pg } = await import("pg");
    const pool = new pg.Pool({ connectionString: cfg.DATABASE_URL, max: 5, ssl: sslFor(cfg.DATABASE_URL) });
    return { db: pgPoolClient(pool as never), kind: "postgres" };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  mkdirSync(cfg.PGLITE_DIR, { recursive: true });
  const lite = new PGlite(cfg.PGLITE_DIR);
  await lite.exec(coreMigrationSql()); // idempotent: create ... if not exists
  return { db: pgliteClient(lite as never), kind: `pglite:${cfg.PGLITE_DIR}` };
}

function provider(): ResearchProvider {
  if (cfg.SCOUT_MODE === "live") return new TregProvider({ token: cfg.TREG_TOKEN!, baseUrl: cfg.TREG_BASE_URL });
  const path = cfg.SCOUT_REPLAY_FIXTURE ?? fileURLToPath(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url));
  const fixture = JSON.parse(readFileSync(path, "utf8")) as ReplayFixture;
  return new ReplayProvider(fixture, { latencyMs: cfg.SCOUT_REPLAY_LATENCY_MS });
}

async function ai() {
  const { SarvamAIClient } = await import("sarvamai");
  const { createAi, createLimits } = await import("./ai/index.js");
  const sarvam = cfg.SARVAM_API_KEY ? (new SarvamAIClient({ apiSubscriptionKey: cfg.SARVAM_API_KEY }) as unknown as import("./ai/index.js").SarvamLike) : undefined;
  return {
    ai: createAi({ sarvam, sttMode: cfg.SARVAM_STT_MODE, gatewayUrl: cfg.SCOUT_AI_GATEWAY_URL }),
    limits: cfg.AI_GATEWAY_LIMITS === "on" ? createLimits({ perIpPerMinute: cfg.AI_PER_IP_PER_MINUTE, dailyCalls: cfg.AI_DAILY_CALLS }) : undefined,
    tier: sarvam ? "own key" : cfg.SCOUT_AI_GATEWAY_URL ? "scout cloud" : "off",
  };
}

const { db, kind } = await database();
const aiStack = await ai();
const app = await buildApp({
  rewind: new Rewind(new SqlStore(db)),
  provider: provider(),
  captures: new SqlCaptures(db),
  apiKey: cfg.SCOUT_API_KEY,
  allowedOrigins: cfg.ALLOWED_ORIGINS.split(",").map((s) => s.trim()),
  budget: { maxCalls: cfg.BUDGET_MAX_CALLS, maxCostMicroUsd: cfg.BUDGET_MAX_COST_MICRO_USD, taskTimeoutMs: 20_000, retries: 1 },
  composio: cfg.COMPOSIO_API_KEY && cfg.COMPOSIO_USER_ID ? { apiKey: cfg.COMPOSIO_API_KEY, userId: cfg.COMPOSIO_USER_ID, baseUrl: cfg.COMPOSIO_BASE_URL } : undefined,
  ai: aiStack.ai,
  aiLimits: aiStack.limits,
  trustProxy: cfg.TRUST_PROXY === "on",
  phoneSecret: cfg.PHONE_SESSION_SECRET,
  storeKind: kind,
  cacheFor: (projectId) => new SqlResponseCache(db, projectId),
  logger: true,
});
await app.listen({ port: cfg.PORT, host: cfg.HOST });
app.log.info(`Scout API · mode=${cfg.SCOUT_MODE} · store=${kind} · ai=${aiStack.tier}${aiStack.limits ? " (limits on)" : ""}`);
