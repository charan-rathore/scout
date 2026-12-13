import type { TaskKind } from "@scout/contracts";

const HOUR_MS = 60 * 60 * 1000;

/** Freshness defaults for response caches. Saved evidence in an immutable revision does not expire. */
const RESPONSE_TTL_MS: Record<TaskKind, number> = {
  comparable_ads: 6 * HOUR_MS,
  consumer_discussions: 24 * HOUR_MS,
  price_check: HOUR_MS / 2,
  // Rising queries are computed over weeks; a day-old answer is still today's answer.
  search_trends: 24 * HOUR_MS,
};

export function responseTtlMs(kind?: TaskKind): number {
  return kind ? RESPONSE_TTL_MS[kind] : RESPONSE_TTL_MS.comparable_ads;
}
