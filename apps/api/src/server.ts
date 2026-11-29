import { readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { coreMigrationSql, pgliteClient } from "@scout/rewind";
import type { ReplayFixture } from "@scout/research";
import { bootstrap } from "./bootstrap.js";
import { loadConfig } from "./config.js";

/** Long-lived server: `pnpm dev`, Docker. Falls back to a local PGlite file when DATABASE_URL is unset. */
const cfg = loadConfig();
const { app, kind } = await bootstrap({
  cfg,
  fixture: () => {
    const path = cfg.SCOUT_REPLAY_FIXTURE ?? fileURLToPath(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url));
    return JSON.parse(readFileSync(path, "utf8")) as ReplayFixture;
  },
  fallbackDb: async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    mkdirSync(cfg.PGLITE_DIR, { recursive: true });
    const lite = new PGlite(cfg.PGLITE_DIR);
    await lite.exec(coreMigrationSql()); // idempotent: create ... if not exists
    return { db: pgliteClient(lite as never), kind: `pglite:${cfg.PGLITE_DIR}` };
  },
});
await app.listen({ port: cfg.PORT, host: cfg.HOST });
app.log.info(`Scout API · mode=${cfg.SCOUT_MODE} · store=${kind}`);
