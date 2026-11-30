import type { IncomingMessage, ServerResponse } from "node:http";
import { attachDatabasePool, waitUntil } from "@vercel/functions";
import type { ReplayFixture } from "@scout/research";
// Real Treg responses recorded on 2026-11-30 (trimmed, labelled replay). The invented sample stays for tests and keyless local runs.
import fixture from "../../../evals/fixtures/captured-sunscreen.json" with { type: "json" };
import onboardingFixture from "../../../packages/onboarding/fixtures/sample-business.json" with { type: "json" };
import type { OnboardingFixture } from "@scout/onboarding";
import { bootstrap } from "./bootstrap.js";
import { loadConfig } from "./config.js";
import { originalUrl } from "./vercel-url.js";

/**
 * Vercel Function entry. scripts/vercel-build.mjs bundles this into .vercel/output/functions/v1.func.
 * The app is built once per instance and reused across requests. Runs that continue after a 202
 * are kept alive with waitUntil. Keys come from Vercel's encrypted environment variables.
 */
let ready: ReturnType<typeof bootstrap> | undefined;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  ready ??= bootstrap({
    // The session pooler allows few connections in total (Supabase: 15) and every serverless instance holds its own: default to 3 here.
    cfg: (() => {
      const c = loadConfig();
      return process.env.DATABASE_POOL_MAX?.trim() ? c : { ...c, DATABASE_POOL_MAX: 3 };
    })(),
    // Close idle connections before the instance is frozen, so frozen instances do not hold the pooler's slots.
    onPool: (pool) => attachDatabasePool(pool as never),
    fixture: () => fixture as unknown as ReplayFixture,
    onboardingFixture: () => onboardingFixture as unknown as OnboardingFixture,
    background: (work) => waitUntil(work),
    // Vercel keeps stdout, so structured request and error logs are the only trace of a failed background run.
    logger: true,
  }).then(async (b) => {
    await b.app.ready();
    return b;
  });
  const { app } = await ready;
  req.url = originalUrl(req.url ?? "/");
  app.server.emit("request", req, res);
}
