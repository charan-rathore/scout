import { z } from "zod";

/** Every environment variable the API reads. Documented in .env.example. */
const Env = z.object({
  PORT: z.coerce.number().int().default(8787),
  HOST: z.string().default("0.0.0.0"),
  /** replay = recorded fixtures (labelled), live = Treg. Never silently switches. */
  SCOUT_MODE: z.enum(["replay", "live"]).default("replay"),
  SCOUT_REPLAY_FIXTURE: z.string().optional(),
  SCOUT_REPLAY_LATENCY_MS: z.coerce.number().int().min(0).default(700),
  /** Shared key for legacy project routes and server-to-server AI gateway requests. */
  SCOUT_API_KEY: z.string().optional(),
  SCOUT_AUTH_ORIGIN: z.url().optional(),
  SUPABASE_AUTH_URL: z.url().optional(),
  SUPABASE_AUTH_PUBLISHABLE_KEY: z.string().optional(),
  ALLOWED_ORIGINS: z.string().default("http://localhost:5173,http://127.0.0.1:5173"),
  DATABASE_URL: z.string().optional(),
  /** Connections one API process may hold. A serverless host runs many processes against a pooler with a small total (Supabase session mode: 15), so keep this low there. */
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
  PGLITE_DIR: z.string().default(".data/pglite"),
  TREG_TOKEN: z.string().optional(),
  TREG_BASE_URL: z.string().url().default("https://treg.to"),
  BUDGET_MAX_CALLS: z.coerce.number().int().positive().default(8),
  BUDGET_MAX_COST_MICRO_USD: z.coerce.number().int().positive().default(50_000),
  COMPOSIO_API_KEY: z.string().optional(),
  COMPOSIO_USER_ID: z.string().optional(),
  COMPOSIO_BASE_URL: z.string().url().default("https://backend.composio.dev"),
  /** AI ladder: our own Sarvam key -> the hosted Scout cloud -> off (browser speech + rules). */
  SARVAM_API_KEY: z.string().optional(),
  SARVAM_STT_MODE: z.enum(["transcribe", "codemix", "translit", "verbatim"]).default("codemix"),
  SCOUT_AI_GATEWAY_URL: z.string().url().optional(),
  /** Turn on only for the hosted gateway: per-IP and daily caps on the /v1/ai routes. */
  AI_GATEWAY_LIMITS: z.enum(["on", "off"]).default("off"),
  AI_PER_IP_PER_MINUTE: z.coerce.number().int().positive().default(20),
  AI_DAILY_CALLS: z.coerce.number().int().positive().default(1500),
  /** Per-visitor limits on starting or revising an investigation (each can spend research credits). */
  RUN_LIMITS: z.enum(["on", "off"]).default("off"),
  RUN_PER_IP_PER_MINUTE: z.coerce.number().int().positive().default(6),
  RUN_DAILY_CALLS: z.coerce.number().int().positive().default(300),
  /** Live mode only: all visitors together may spend at most this many micro-USD per UTC day on research. Unset = no cap (local use). */
  LIVE_DAILY_COST_MICRO_USD: z.coerce.number().int().positive().optional(),
  SCOUT_STORYBOARD_IMAGES: z.enum(["on", "off"]).default("off"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_IMAGE_DAILY_CAP_MICRO_USD: z.coerce.number().int().min(100_000).default(100_000),
  TRUST_PROXY: z.enum(["on", "off"]).default("off"),
  /** Phone channel: signs per-call session tokens. Unset = no /v1/phone routes. Use 32+ random characters. */
  PHONE_SESSION_SECRET: z.string().min(16).optional(),
});
export type Config = z.infer<typeof Env>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // `.env.example` ships empty placeholders (`TREG_TOKEN=`, `DATABASE_URL=`), and Docker Compose passes
  // unset variables as "". An empty value means "not set", never "the empty string".
  const present = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v.trim() !== ""));
  const c = Env.parse(present);
  if (c.SCOUT_AUTH_ORIGIN || c.SUPABASE_AUTH_URL || c.SUPABASE_AUTH_PUBLISHABLE_KEY) {
    if (!c.SCOUT_AUTH_ORIGIN || !c.SUPABASE_AUTH_URL || !c.SUPABASE_AUTH_PUBLISHABLE_KEY) {
      throw new Error("Google sign-in needs SCOUT_AUTH_ORIGIN, SUPABASE_AUTH_URL and SUPABASE_AUTH_PUBLISHABLE_KEY.");
    }
    for (const value of [c.SCOUT_AUTH_ORIGIN, c.SUPABASE_AUTH_URL]) {
      const url = new URL(value);
      const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
      if ((url.protocol !== "https:" && !(loopback && url.protocol === "http:")) || url.href !== `${url.origin}/`) {
        throw new Error("Scout and Supabase auth origins must be bare HTTPS origins or local HTTP origins.");
      }
    }
  }
  if (c.SCOUT_MODE === "live" && !c.TREG_TOKEN) {
    throw new Error("SCOUT_MODE=live needs TREG_TOKEN. Use SCOUT_MODE=replay for the recorded demo.");
  }
  if (c.SCOUT_STORYBOARD_IMAGES === "on" && !c.GEMINI_API_KEY) {
    throw new Error("SCOUT_STORYBOARD_IMAGES=on needs GEMINI_API_KEY.");
  }
  return c;
}

export function loadDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return Env.shape.DATABASE_URL.parse(env.DATABASE_URL?.trim() || undefined);
}
