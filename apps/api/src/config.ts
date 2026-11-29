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
  /** Reserved for upcoming adapters (plan.md backlog). Read so /v1/health can say whether each is set. */
  SARVAM_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  BOLNA_API_KEY: z.string().optional(),
});
export type Config = z.infer<typeof Env>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // `.env.example` ships empty placeholders (`TREG_TOKEN=`, `DATABASE_URL=`), and Docker Compose passes
  // unset variables as "". An empty value means "not set", never "the empty string".
  const present = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v.trim() !== ""));
  const c = Env.parse(present);
  if (c.SCOUT_MODE === "live" && !c.TREG_TOKEN) {
    throw new Error("SCOUT_MODE=live needs TREG_TOKEN. Use SCOUT_MODE=replay for the recorded demo.");
  }
  return c;
}

/** Booleans for /v1/health: which keys are present. Never returns a value or a prefix of one. */
export function integrationsFrom(c: Config): Record<string, boolean> {
  return {
    database: Boolean(c.DATABASE_URL),
    treg: Boolean(c.TREG_TOKEN),
    composio: Boolean(c.COMPOSIO_API_KEY && c.COMPOSIO_USER_ID),
    sarvam: Boolean(c.SARVAM_API_KEY),
    openai: Boolean(c.OPENAI_API_KEY),
    bolna: Boolean(c.BOLNA_API_KEY),
  };
}
