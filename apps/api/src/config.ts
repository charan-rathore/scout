import { z } from "zod";

/** Every environment variable the API reads. Documented in .env.example. */
const Env = z.object({
  PORT: z.coerce.number().int().default(8787),
  HOST: z.string().default("0.0.0.0"),
  /** replay = recorded fixtures (labelled), live = Treg. Never silently switches. */
  SCOUT_MODE: z.enum(["replay", "live"]).default("replay"),
  SCOUT_REPLAY_FIXTURE: z.string().optional(),
  SCOUT_REPLAY_LATENCY_MS: z.coerce.number().int().min(0).default(700),
  /** Optional shared secret. When set, every /v1 request needs `Authorization: Bearer <key>`. */
  SCOUT_API_KEY: z.string().optional(),
  ALLOWED_ORIGINS: z.string().default("http://localhost:5173,http://127.0.0.1:5173"),
  DATABASE_URL: z.string().optional(),
  PGLITE_DIR: z.string().default(".data/pglite"),
  TREG_TOKEN: z.string().optional(),
  TREG_BASE_URL: z.string().url().default("https://treg.to"),
  BUDGET_MAX_CALLS: z.coerce.number().int().positive().default(8),
  BUDGET_MAX_COST_MICRO_USD: z.coerce.number().int().positive().default(50_000),
  COMPOSIO_API_KEY: z.string().optional(),
  COMPOSIO_USER_ID: z.string().optional(),
  COMPOSIO_BASE_URL: z.string().url().default("https://backend.composio.dev"),
});
export type Config = z.infer<typeof Env>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const c = Env.parse(env);
  if (c.SCOUT_MODE === "live" && !c.TREG_TOKEN) {
    throw new Error("SCOUT_MODE=live needs TREG_TOKEN. Use SCOUT_MODE=replay for the recorded demo.");
  }
  return c;
}
