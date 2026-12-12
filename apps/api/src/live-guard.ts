import type { TaskKind } from "@scout/contracts";
import type { ResearchProvider } from "@scout/research";
import { ProviderError } from "@scout/research";
import { ensureUsageTable, type SqlLike } from "./ai/limits.js";

/**
 * A daily spend cap for live research, shared by every serverless instance through the same Postgres counter table as the AI limits.
 * The repo and the site are public, so without a cap a stranger could run the research balance down.
 *
 * Each provider call first *reserves* a price for its kind, so a burst can never overshoot the cap by more than the calls already in
 * flight; when the call finishes the reservation is *settled* to the cost Treg actually reported, so the cap tracks real spend
 * instead of a flat worst case. A call that fails keeps its reservation (it may still have been charged). If the counter is
 * unreachable the call is refused: a live call costs real money, so unlike the AI limiter this one fails closed.
 */

/**
 * Reservation per call kind, in micro-USD. Verified Treg prices on 2026-11-30: ads 1,100, discussions 1,880, Amazon.in prices
 * 13,500; Google Trends via SerpApi 15,000 (catalogue price, 2026-12-13). Each estimate is about 1.6 to 2x the verified price, so a modest price rise still fits inside the reservation
 * (and any excess is added when the call settles).
 */
export const LIVE_ESTIMATE_MICRO_USD: Record<TaskKind, number> = {
  comparable_ads: 2_000,
  consumer_discussions: 3_000,
  price_check: 15_000,
  search_trends: 25_000,
};

/** A reservation that has been granted. Settling replaces the estimate with the real cost. */
export interface SpendTicket {
  settle(actualMicroUsd: number): Promise<void>;
}

export interface SpendGuard {
  /** A ticket when the reservation fits under today's cap, otherwise null. */
  reserve(microUsd: number): Promise<SpendTicket | null>;
  /**
   * What is left under today's cap in micro-USD, so health can say it. Null when no cap is configured or the counter
   * cannot be read: unknown is reported as unknown, never as a comfortable number.
   */
  remaining(): Promise<number | null>;
}

const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);

/** A cap of 0 (or less) means no cap: every reservation is granted, and the spend is still counted. */
export function createMemorySpendGuard(dailyCapMicroUsd: number, now: () => number = Date.now): SpendGuard {
  const used = new Map<string, number>();
  return {
    async remaining() {
      if (dailyCapMicroUsd <= 0) return null;
      return Math.max(0, dailyCapMicroUsd - (used.get(dayOf(now())) ?? 0));
    },
    async reserve(microUsd) {
      const day = dayOf(now());
      const so = used.get(day) ?? 0;
      if (dailyCapMicroUsd > 0 && so + microUsd > dailyCapMicroUsd) return null;
      used.set(day, so + microUsd);
      for (const d of used.keys()) if (d !== day) used.delete(d);
      return {
        async settle(actual) {
          used.set(day, Math.max(0, (used.get(day) ?? 0) + (actual - microUsd)));
        },
      };
    },
  };
}

export function createSqlSpendGuard(db: SqlLike, dailyCapMicroUsd: number, now: () => number = Date.now, name = "live-cost"): SpendGuard {
  let ready: Promise<void> | undefined;
  const bucket = (day: string) => `${name}:${day}`;
  const add = (day: string, delta: number) =>
    db.query<{ n: number }>(
      "insert into ai_usage (bucket, n) values ($1, greatest($2, 0)) on conflict (bucket) do update set n = greatest(0, ai_usage.n + $2) returning n",
      [bucket(day), delta],
    );
  return {
    async remaining() {
      if (dailyCapMicroUsd <= 0) return null;
      try {
        await (ready ??= ensureUsageTable(db).catch((e) => {
          ready = undefined;
          throw e;
        }));
        const r = await db.query<{ n: number | null }>("select n from ai_usage where bucket = $1", [bucket(dayOf(now()))]);
        return Math.max(0, dailyCapMicroUsd - Number(r.rows[0]?.n ?? 0));
      } catch {
        return null;
      }
    },
    async reserve(microUsd) {
      if (dailyCapMicroUsd <= 0) {
        // No cap: never refuse, and a counter that cannot be reached must not stop the work. The spend is still counted when it can be.
        const day = dayOf(now());
        try {
          await (ready ??= ensureUsageTable(db).catch((e) => {
            ready = undefined;
            throw e;
          }));
          await add(day, microUsd);
        } catch { /* counting is best effort without a cap */ }
        return { async settle(actual) { await add(day, Math.round(actual) - microUsd).catch(() => undefined); } };
      }
      try {
        await (ready ??= ensureUsageTable(db).catch((e) => {
          ready = undefined;
          throw e;
        }));
        const day = dayOf(now());
        const r = await add(day, microUsd);
        if (Number(r.rows[0]?.n ?? Infinity) > dailyCapMicroUsd) {
          await add(day, -microUsd).catch(() => undefined); // give the refused reservation back
          return null;
        }
        return {
          async settle(actual) {
            await add(day, Math.round(actual) - microUsd).catch(() => undefined); // if this fails the estimate stays: conservative
          },
        };
      } catch {
        return null;
      }
    },
  };
}

/** Wrap a provider so every call must first fit under the daily cap, and settles to the real cost when it succeeds. */
export function withSpendGuard(inner: ResearchProvider, guard: SpendGuard): ResearchProvider {
  return {
    name: inner.name,
    mode: inner.mode,
    async run(kind, scope, signal) {
      const estimate = LIVE_ESTIMATE_MICRO_USD[kind];
      const ticket = await guard.reserve(estimate);
      if (!ticket) {
        throw new ProviderError("Today's live research budget for this site is used up. Try again tomorrow, or run Scout with your own Treg key.", false, 429);
      }
      const result = await inner.run(kind, scope, signal);
      // A call whose price the provider did not report keeps its reservation: unknown cost is never treated as zero,
      // or the daily cap would silently stop counting the moment the cost header went missing.
      if (result.costKnown !== false) await ticket.settle(result.costMicroUsd);
      return result;
    },
  };
}
