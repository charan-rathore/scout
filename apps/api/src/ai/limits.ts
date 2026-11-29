/**
 * Usage limits for the hosted gateway. The repo is public, so the gateway URL is too: without a cap a stranger
 * could spend the credits before anyone evaluates the demo. Simple, in-memory, per process.
 */
export interface LimitConfig {
  perIpPerMinute: number;
  dailyCalls: number;
  now?: () => number;
}
export type LimitResult = { ok: true } | { ok: false; reason: "rate" | "daily"; retryAfterSeconds: number };

export function createLimits(cfg: LimitConfig) {
  const now = cfg.now ?? Date.now;
  const perIp = new Map<string, number[]>();
  let day = "";
  let used = 0;
  const today = () => new Date(now()).toISOString().slice(0, 10);

  return {
    check(ip: string): LimitResult {
      const t = now();
      if (today() !== day) {
        day = today();
        used = 0;
      }
      if (used >= cfg.dailyCalls) return { ok: false, reason: "daily", retryAfterSeconds: 3600 };
      const recent = (perIp.get(ip) ?? []).filter((x) => t - x < 60_000);
      if (recent.length >= cfg.perIpPerMinute) {
        perIp.set(ip, recent);
        return { ok: false, reason: "rate", retryAfterSeconds: Math.max(1, Math.ceil((60_000 - (t - recent[0]!)) / 1000)) };
      }
      recent.push(t);
      perIp.set(ip, recent);
      used += 1;
      // keep the map small
      if (perIp.size > 5000) for (const [k, v] of perIp) if (!v.some((x) => t - x < 60_000)) perIp.delete(k);
      return { ok: true };
    },
    usedToday: () => used,
  };
}
export type Limits = ReturnType<typeof createLimits>;
