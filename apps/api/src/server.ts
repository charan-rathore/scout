import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { coreMigrationSql, pgliteClient, type SqlClient } from "@scout/rewind";
import { type ReplayFixture } from "@scout/research";
import type { OnboardingFixture } from "@scout/onboarding";
import { bootstrap } from "./bootstrap.js";
import { loadConfig } from "./config.js";

// Load repo-root .env files for direct `pnpm dev` / `pnpm start` runs without overriding shell vars.
for (const file of ["../../../.env.local", "../../../.env"]) {
  const path = new URL(file, import.meta.url);
  if (existsSync(path)) process.loadEnvFile?.(path);
}

const cfg = loadConfig();

async function database(): Promise<{ db: SqlClient; kind: string }> {
  const { PGlite } = await import("@electric-sql/pglite");
  mkdirSync(cfg.PGLITE_DIR, { recursive: true });
  const lite = new PGlite(cfg.PGLITE_DIR);
  await lite.exec(coreMigrationSql()); // idempotent: create ... if not exists
  if (cfg.SCOUT_AUTH_ORIGIN) {
    for (const name of ["0006_workspace_accounts.sql", "0017_password_recovery.sql"]) {
      await lite.exec(readFileSync(new URL(`../../../supabase/migrations/${name}`, import.meta.url), "utf8"));
    }
  }
  return { db: pgliteClient(lite as never), kind: `pglite:${cfg.PGLITE_DIR}` };
}

function fixture(): ReplayFixture {
  const path = cfg.SCOUT_REPLAY_FIXTURE ?? fileURLToPath(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url));
  return JSON.parse(readFileSync(path, "utf8")) as ReplayFixture;
}

function onboardingFixture(): OnboardingFixture {
  return JSON.parse(readFileSync(fileURLToPath(new URL("../../../packages/onboarding/fixtures/sample-business.json", import.meta.url)), "utf8")) as OnboardingFixture;
}

const { app, kind, aiTier, relay } = await bootstrap({ cfg, fixture, onboardingFixture, fallbackDb: database });
await app.listen({ port: cfg.PORT, host: cfg.HOST });
app.log.info(`Scout API · mode=${cfg.SCOUT_MODE} · store=${kind} · ai=${aiTier}${cfg.AI_GATEWAY_LIMITS === "on" ? " (limits on)" : ""}`);

// Live listening (Sarvam realtime) needs a long-lived process, which this server is (Docker, a VM); on Vercel the
// browser falls back to rolling clips. See listen-relay.ts.
if (cfg.SARVAM_API_KEY && relay) {
  const { attachListenRelay } = await import("./listen-relay.js");
  attachListenRelay(app.server, {
    apiKey: cfg.SARVAM_API_KEY,
    allowOrigin: (origin) => origin === relay.origin,
    verify: relay.verify,
    limits: relay.limits,
    log: app.log,
  });
}
