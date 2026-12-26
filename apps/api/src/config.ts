import { z } from "zod";
import type { R2Config } from "./object-store.js";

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
  /** Scout's own Google OAuth web client (optional). Set both so Google's sign-in screen names Scout, not the Supabase host. */
  // "Forgot password?": leave off until the Supabase settings and migration 0017 are in place (docs/operations/accounts.md).
  SCOUT_PASSWORD_RESET: z.enum(["on", "off"]).default("off"),
  GOOGLE_OAUTH_CLIENT_ID: z.string().optional(),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().optional(),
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
  /** MongoDB Atlas for shop memory (signed-in shops). Without it, memory lives in the process (local runs). */
  MONGODB_URI: z.string().optional(),
  /** Firecrawl: the street report also reads the open web about the shop (listing pages, Instagram, news, its own site). */
  FIRECRAWL_API_KEY: z.string().optional(),
  /** Tavily: real photos of the shop, what it sells, and more pages about it, for the street report. */
  TAVILY_API_KEY: z.string().optional(),
  COMPOSIO_USER_ID: z.string().optional(),
  COMPOSIO_BASE_URL: z.string().url().default("https://backend.composio.dev"),
  /** AI ladder: our own Sarvam key -> the hosted Scout cloud -> off (browser speech + rules). */
  SARVAM_API_KEY: z.string().optional(),
  /** Scout's brain: understanding and the JSON tasks go through OpenRouter first when set. Keep it in Vercel's encrypted env vars. */
  OPENROUTER_API_KEY: z.string().optional(),
  /** Pin a model (an OpenRouter model id); default openrouter/auto picks one per request. */
  OPENROUTER_MODEL: z.string().optional(),
  SARVAM_STT_MODE: z.enum(["transcribe", "codemix", "translit", "verbatim"]).default("codemix"),
  SCOUT_AI_GATEWAY_URL: z.string().url().optional(),
  /** Turn on only for the hosted gateway: per-IP and daily caps on the /v1/ai routes. */
  AI_GATEWAY_LIMITS: z.enum(["on", "off"]).default("off"),
  /** Hosted gateway only: let signed-out clients call /v1/ai/*, so a keyless `docker compose up` still gets cloud speech. Needs AI_GATEWAY_LIMITS=on. */
  /** One workspace signed-out visitors may open read-only, from the sign-in page ("See a demo workspace"). Writes are refused. */
  SCOUT_DEMO_PROJECT: z.string().regex(/^[A-Za-z0-9_-]{2,60}$/).optional(),
  AI_GATEWAY_PUBLIC: z.enum(["on", "off"]).default("off"),
  AI_PER_IP_PER_MINUTE: z.coerce.number().int().positive().default(20),
  AI_DAILY_CALLS: z.coerce.number().int().positive().default(1500),
  /** Per-visitor limits on starting or revising an investigation (each can spend research credits). */
  RUN_LIMITS: z.enum(["on", "off"]).default("off"),
  RUN_PER_IP_PER_MINUTE: z.coerce.number().int().positive().default(6),
  RUN_DAILY_CALLS: z.coerce.number().int().positive().default(300),
  /** Live mode only: all visitors together may spend at most this many micro-USD per UTC day on research. Unset = no cap (local use). */
  LIVE_DAILY_COST_MICRO_USD: z.coerce.number().int().min(0).optional(),
  SCOUT_STORYBOARD_IMAGES: z.enum(["on", "off"]).default("off"),
  /** Use GPT-6.2 Sol to write storyboards and media prompts when set. */
  OPENAI_API_KEY: z.string().optional(),
  /** Reels: a Lyria music bed with beat-synced cuts. Needs GEMINI_API_KEY. */
  SCOUT_REEL_MUSIC: z.enum(["on", "off"]).default("off"),
  /** Reels: animate up to this many shots (the hook first, then the proof) with Gemini Omni; 0 keeps stills. Needs GEMINI_API_KEY. */
  SCOUT_REEL_MOTION_SHOTS: z.coerce.number().int().min(0).max(8).default(0),
  GEMINI_API_KEY: z.string().optional(),
  /** Per UTC day, all visitors together. 0 = no cap. */
  GEMINI_IMAGE_DAILY_CAP_MICRO_USD: z.coerce.number().int().refine((v) => v === 0 || v >= 100_000, "Use 0 for no cap, or at least 100000.").default(100_000),
  /** Private media storage on Cloudflare R2 (S3 API). The endpoint and both keys, or none: stills then live in Postgres. CLOUDFLARE_TOKEN and CLOUDFLARE_ACCOUNT_ID are not read. */
  CLOUDFLARE_S3_ENDPOINT: z.string().optional(),
  CLOUDFLARE_ACCESS_KEY: z.string().optional(),
  CLOUDFLARE_SECRET_ACCESS_KEY: z.string().optional(),
  CLOUDFLARE_R2_BUCKET: z.string().default("scout-media"),
  /** Bolna onboarding interview (a 3-minute call that fills the business profile). Both the key and the agent, or neither. Needs Google sign-in. */
  BOLNA_API_KEY: z.string().optional(),
  BOLNA_ONBOARDING_AGENT_ID: z.string().optional(),
  BOLNA_FROM_NUMBER: z.string().optional(),
  /** Path secret for Bolna's call-finished webhook, `/v1/onboarding/call/webhook/<secret>`. Optional: the page also polls Bolna. */
  BOLNA_WEBHOOK_SECRET: z.string().min(16).optional(),
  /** B2B outreach caller (scripts/bolna-outreach-agent.ts). Real calls go only to OUTREACH_TEST_NUMBERS; calls to businesses are simulated. */
  BOLNA_OUTREACH_AGENT_ID: z.string().optional(),
  /** "Scout, call me": the agent that talks an owner through this week's move (needs BOLNA_API_KEY). */
  BOLNA_MOVE_AGENT_ID: z.string().optional(),
  /** Calls the "call me" button may place per day across the site. */
  MOVE_CALLS_PER_DAY: z.coerce.number().int().min(0).default(30),
  /** Comma-separated E.164 numbers of the team's own phones that the outreach caller may really dial. */
  OUTREACH_TEST_NUMBERS: z.string().default(""),
  /** Real outreach test calls per server per day. */
  OUTREACH_TEST_CALLS_PER_DAY: z.coerce.number().int().min(0).default(20),
  /** Interview calls per workspace per day. Zero (the default) means no limit. */
  ONBOARDING_CALLS_PER_PROJECT_PER_DAY: z.coerce.number().int().min(0).default(0),
  /** Interview calls across the whole site per day. Zero (the default) means no limit. */
  ONBOARDING_CALLS_PER_DAY: z.coerce.number().int().min(0).default(0),
  /** AI motion for the video: each shot's still becomes a Gemini Omni clip (about $0.07 per second at 720p). Opt-in; needs GEMINI_API_KEY and a database. */
  SCOUT_VIDEO_CLIPS: z.enum(["on", "off"]).default("off"),
  GEMINI_VIDEO_MODEL: z.string().default("gemini-omni-1.2-flash"),
  /** Who narrates an AI-motion reel: Omni speaks each line inside its clip, or Sarvam records it separately. */
  SCOUT_REEL_VOICE: z.enum(["omni", "sarvam"]).default("omni"),
  GEMINI_VIDEO_RESOLUTION: z.enum(["360p", "720p", "1080p"]).default("720p"),
  /** All visitors together, per UTC day. A 30 second video at 720p is about $2.10. */
  GEMINI_VIDEO_DAILY_CAP_MICRO_USD: z.coerce.number().int().refine((v) => v === 0 || v >= 100_000, "Use 0 for no cap, or at least 100000.").default(3_000_000),
  /**
   * Which provider makes storyboard stills and AI clips: Gemini (default) or Voyager (voyager.so, one API for Nano Banana,
   * Seedance and more). Voyager's video list prices are higher than Gemini Omni's (Seedance 2.0 $0.15/s, 2.5 $0.23/s vs
   * Omni 720p about $0.07/s), so switch per test, not by default. The daily caps above still apply.
   */
  SCOUT_MEDIA_PROVIDER: z.enum(["gemini", "voyager"]).default("gemini"),
  VOYAGER_API_KEY: z.string().optional(),
  VOYAGER_IMAGE_MODEL: z.string().default("nano-banana-2.1"),
  /** Unverified default: check the id with `pnpm voyager:smoke` (it lists the account's models). */
  VOYAGER_VIDEO_MODEL: z.string().default("seedance-2.0"),
  VOYAGER_VIDEO_RESOLUTION: z.string().default("720p"),
  /** Video renders (each makes voice-over calls and a few CPU-minutes of ffmpeg). Per workspace and in total, per day. */
  RENDER_PER_PROJECT_PER_DAY: z.coerce.number().int().min(0).default(3),
  RENDER_PER_DAY: z.coerce.number().int().min(0).default(10),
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
  if (Boolean(c.GOOGLE_OAUTH_CLIENT_ID) !== Boolean(c.GOOGLE_OAUTH_CLIENT_SECRET)) {
    throw new Error("Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET together.");
  }
  if (c.GOOGLE_OAUTH_CLIENT_ID && !c.SCOUT_AUTH_ORIGIN) throw new Error("GOOGLE_OAUTH_CLIENT_ID needs the Supabase sign-in settings too.");
  if (c.AI_GATEWAY_PUBLIC === "on" && c.AI_GATEWAY_LIMITS !== "on") {
    throw new Error("AI_GATEWAY_PUBLIC=on needs AI_GATEWAY_LIMITS=on, so signed-out callers cannot spend the AI budget without a cap.");
  }
  if (c.SCOUT_MODE === "live" && !c.TREG_TOKEN) {
    throw new Error("SCOUT_MODE=live needs TREG_TOKEN. Use SCOUT_MODE=replay for the recorded demo.");
  }
  if ((c.SCOUT_REEL_MUSIC === "on" || c.SCOUT_REEL_MOTION_SHOTS > 0) && !c.GEMINI_API_KEY) {
    throw new Error("SCOUT_REEL_MUSIC and SCOUT_REEL_MOTION_SHOTS need GEMINI_API_KEY.");
  }
  const voyager = c.SCOUT_MEDIA_PROVIDER === "voyager";
  if (voyager && !c.VOYAGER_API_KEY) throw new Error("SCOUT_MEDIA_PROVIDER=voyager needs VOYAGER_API_KEY.");
  if (c.SCOUT_VIDEO_CLIPS === "on" && !voyager && !c.GEMINI_API_KEY) throw new Error("SCOUT_VIDEO_CLIPS=on needs GEMINI_API_KEY (or SCOUT_MEDIA_PROVIDER=voyager).");
  if (c.SCOUT_STORYBOARD_IMAGES === "on" && !voyager && !c.GEMINI_API_KEY) {
    throw new Error("SCOUT_STORYBOARD_IMAGES=on needs GEMINI_API_KEY (or SCOUT_MEDIA_PROVIDER=voyager).");
  }
  if (c.BOLNA_ONBOARDING_AGENT_ID && !c.BOLNA_API_KEY) throw new Error("BOLNA_ONBOARDING_AGENT_ID needs BOLNA_API_KEY.");
  if (c.BOLNA_MOVE_AGENT_ID && !c.BOLNA_API_KEY) throw new Error("BOLNA_MOVE_AGENT_ID needs BOLNA_API_KEY.");
  if (c.BOLNA_OUTREACH_AGENT_ID && !c.BOLNA_API_KEY) throw new Error("BOLNA_OUTREACH_AGENT_ID needs BOLNA_API_KEY.");
  const r2 = [c.CLOUDFLARE_S3_ENDPOINT, c.CLOUDFLARE_ACCESS_KEY, c.CLOUDFLARE_SECRET_ACCESS_KEY];
  if (r2.some(Boolean)) {
    if (!r2.every(Boolean)) {
      throw new Error("R2 media storage needs CLOUDFLARE_S3_ENDPOINT, CLOUDFLARE_ACCESS_KEY and CLOUDFLARE_SECRET_ACCESS_KEY.");
    }
    if (!/^https:\/\/[^/?#]+$/.test(c.CLOUDFLARE_S3_ENDPOINT!)) throw new Error("CLOUDFLARE_S3_ENDPOINT must be a bare https:// origin without a bucket path.");
    if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(c.CLOUDFLARE_R2_BUCKET)) throw new Error("CLOUDFLARE_R2_BUCKET is not a valid bucket name.");
  }
  return c;
}

/** The R2 settings when media storage is configured; `loadConfig` has already checked the three required ones come together. */
export function r2Config(c: Config): R2Config | undefined {
  return c.CLOUDFLARE_S3_ENDPOINT && c.CLOUDFLARE_ACCESS_KEY && c.CLOUDFLARE_SECRET_ACCESS_KEY
    ? { endpoint: c.CLOUDFLARE_S3_ENDPOINT, accessKeyId: c.CLOUDFLARE_ACCESS_KEY, secretAccessKey: c.CLOUDFLARE_SECRET_ACCESS_KEY, bucket: c.CLOUDFLARE_R2_BUCKET }
    : undefined;
}

export function loadDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return Env.shape.DATABASE_URL.parse(env.DATABASE_URL?.trim() || undefined);
}
