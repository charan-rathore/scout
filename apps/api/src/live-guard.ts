import type { ResearchProvider } from "@scout/research";
import { ProviderError } from "@scout/research";
import { ensureUsageTable, type SqlLike } from "./ai/limits.js";

/**
 * A daily spend cap for live research, shared by every serverless instance through the same Postgres counter table as the AI limits.
 * The repo and the site are public, so without a cap a stranger could run the research balance down. Each provider call
 * reserves a worst-case price *before* it is made (the dearest verified endpoint is about 13,500 micro-USD), so the cap can only
 * be overshot by the calls already in flight, never by a burst. If the counter is unreachable the call is refused: a live call
 * costs real money, so unlike the AI limiter this one fails closed.
 */
export const LIVE_CALL_ESTIMATE_MICRO_USD = 15_000;

export interface SpendGuard {
  /** True when the reservation fits under today's cap. */
  reserve(microUsd: number): Promise<boolean>;
}

export function createMemorySpendGuard(dailyCapMicroUsd: number, now: () => number = Date.now): SpendGuard {
  let day = "";
  let used = 0;
  return {
    async reserve(microUsd) {
      const today = new Date(now()).toISOString().slice(0, 10);
      if (today !== day) {
        day = today;
        used = 0;
      }
      if (used + microUsd > dailyCapMicroUsd) return false;
      used += microUsd;
      return true;
    },
  };
}

export function createSqlSpendGuard(db: SqlLike, dailyCapMicroUsd: number, now: () => number = Date.now): SpendGuard {
  let ready: Promise<void> | undefined;
  return {
    async reserve(microUsd) {
      try {
        await (ready ??= ensureUsageTable(db).catch((e) => {
          ready = undefined;
          throw e;
        }));
        const day = new Date(now()).toISOString().slice(0, 10);
        const r = await db.query<{ n: number }>("insert into ai_usage (bucket, n) values ($1, $2) on conflict (bucket) do update set n = ai_usage.n + $2 returning n", [`live-cost:${day}`, microUsd]);
        return Number(r.rows[0]?.n ?? Infinity) <= dailyCapMicroUsd;
      } catch {
        return false;
      }
    },
  };
}

/** Wrap a provider so every call must first fit under the daily cap. A refused call is a normal, non-retried task failure with a plain reason. */
export function withSpendGuard(inner: ResearchProvider, guard: SpendGuard): ResearchProvider {
  return {
    name: inner.name,
    mode: inner.mode,
    async run(kind, scope, signal) {
      if (!(await guard.reserve(LIVE_CALL_ESTIMATE_MICRO_USD))) {
        throw new ProviderError("Today's live research budget for this site is used up. Try again tomorrow, or run Scout with your own Treg key.", false, 429);
      }
      return inner.run(kind, scope, signal);
    },
  };
}
