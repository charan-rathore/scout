import { createHash } from "node:crypto";

/**
 * Usage limits for the hosted gateway. The repo is public, so the gateway URL is too: without a cap a stranger
 * could spend the credits before anyone evaluates the demo. Simple, in-memory, per process.
 */
export interface LimitConfig {
  perIpPerMinute: number;
  dailyCalls: number;
  /** A daily cap for each key on its own, for the few things a per-minute rate cannot protect (guessing a code). */
  perKeyPerDay?: number;
  now?: () => number;
  /** Separates this limiter's counters from another's in the shared table (the AI limiter uses none, to keep its existing rows). */
  name?: string;
}
export type LimitResult = { ok: true } | { ok: false; reason: "rate" | "daily"; retryAfterSeconds: number };

export function createLimits(cfg: LimitConfig) {
  const now = cfg.now ?? Date.now;
  const perIp = new Map<string, number[]>();
  let day = "";
  let used = 0;
  const usedBy = new Map<string, number>();
  const today = () => new Date(now()).toISOString().slice(0, 10);

  return {
    check(ip: string): LimitResult {
      const t = now();
      if (today() !== day) {
        day = today();
        used = 0;
        usedBy.clear();
      }
      if (used >= cfg.dailyCalls) return { ok: false, reason: "daily", retryAfterSeconds: 3600 };
      if (cfg.perKeyPerDay !== undefined && (usedBy.get(ip) ?? 0) >= cfg.perKeyPerDay) return { ok: false, reason: "daily", retryAfterSeconds: 3600 };
      const recent = (perIp.get(ip) ?? []).filter((x) => t - x < 60_000);
      if (recent.length >= cfg.perIpPerMinute) {
        perIp.set(ip, recent);
        return { ok: false, reason: "rate", retryAfterSeconds: Math.max(1, Math.ceil((60_000 - (t - recent[0]!)) / 1000)) };
      }
      recent.push(t);
      perIp.set(ip, recent);
      used += 1;
      usedBy.set(ip, (usedBy.get(ip) ?? 0) + 1);
      // keep the map small
      if (perIp.size > 5000) for (const [k, v] of perIp) if (!v.some((x) => t - x < 60_000)) perIp.delete(k);
      return { ok: true };
    },
    usedToday: () => used,
  };
}
/** What the routes need. In-memory limiters answer synchronously; the shared one answers from the database. */
export interface Limits {
  check(ip: string): LimitResult | Promise<LimitResult>;
}

/**
 * The same limits, shared by every instance. A serverless host (Vercel) runs many short-lived instances, so counters kept in
 * memory would reset constantly and a "daily" cap would not be global. Counters live in Postgres: one atomic
 * `insert ... on conflict do update` per counter. IPs are hashed (no raw addresses stored). The table has row level security on
 * and no policies, so Supabase's public API cannot read or write it. If the database is unreachable we fall back to the
 * in-memory limiter: still capped (per instance) rather than open.
 */
export interface SqlLike {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}
/** The shared counter table (idempotent). Row level security is on with no policies, so Supabase's public API cannot touch it. */
export async function ensureUsageTable(db: SqlLike): Promise<void> {
  await db.query("create table if not exists ai_usage (bucket text primary key, n integer not null default 0, created_at timestamptz not null default now())");
  await db.query("alter table ai_usage enable row level security");
}
export function createSqlLimits(db: SqlLike, cfg: LimitConfig): Limits {
  const now = cfg.now ?? Date.now;
  const memory = createLimits(cfg);
  let ready: Promise<void> | undefined;
  const ensure = () =>
    (ready ??= ensureUsageTable(db).catch((e) => {
      ready = undefined; // try again next call
      throw e;
    }));
  const bump = async (bucket: string) => {
    const r = await db.query<{ n: number }>("insert into ai_usage (bucket, n) values ($1, 1) on conflict (bucket) do update set n = ai_usage.n + 1 returning n", [bucket]);
    return Number(r.rows[0]?.n ?? 0);
  };
  const hash = (ip: string) => createHash("sha256").update(ip).digest("hex").slice(0, 16);
  const ns = cfg.name ? `${cfg.name}:` : "";
  return {
    async check(ip: string): Promise<LimitResult> {
      const t = now();
      try {
        await ensure();
        const minute = Math.floor(t / 60_000);
        if ((await bump(`${ns}m:${hash(ip)}:${minute}`)) > cfg.perIpPerMinute) {
          return { ok: false, reason: "rate", retryAfterSeconds: Math.max(1, 60 - Math.floor((t % 60_000) / 1000)) };
        }
        const day = new Date(t).toISOString().slice(0, 10);
        if (cfg.perKeyPerDay !== undefined && (await bump(`${ns}k:${hash(ip)}:${day}`)) > cfg.perKeyPerDay) return { ok: false, reason: "daily", retryAfterSeconds: 3600 };
        if ((await bump(`${ns}d:${day}`)) > cfg.dailyCalls) return { ok: false, reason: "daily", retryAfterSeconds: 3600 };
        if (Math.random() < 0.01) await db.query("delete from ai_usage where created_at < now() - interval '2 days'").catch(() => undefined);
        return { ok: true };
      } catch {
        return memory.check(ip);
      }
    },
  };
}
