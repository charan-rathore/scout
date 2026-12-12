import { createHmac, randomUUID } from "node:crypto";
import type { SqlClient } from "@scout/rewind";
import { ensureUsageTable } from "./ai/limits.js";

const NUMBER_WINDOW = 10 * 60_000;
const IP_WINDOW = 60 * 60_000;
export type MoveCallLimit = "daily" | "number" | "ip" | null;
export interface MoveCallLimits {
  /** Admission counts attempts, including uncertain provider outcomes. Never refund an unconfirmed dispatch. */
  reserve(number: string, ip: string, at: Date): MoveCallLimit | Promise<MoveCallLimit>;
}

/** Local/test fallback. Reserve synchronously, before any provider work can yield. */
export function memoryMoveCallLimits(perDay: number): MoveCallLimits {
  const numbers = new Map<string, number>();
  const ips = new Map<string, number[]>();
  let day = "";
  let used = 0;
  return {
    reserve(number, ip, at) {
      const t = at.getTime();
      const today = at.toISOString().slice(0, 10);
      if (today !== day) { day = today; used = 0; }
      for (const [key, last] of numbers) if (t - last >= NUMBER_WINDOW) numbers.delete(key);
      for (const [key, times] of ips) {
        const recent = times.filter((time) => t - time < IP_WINDOW);
        if (recent.length) ips.set(key, recent);
        else ips.delete(key);
      }
      if (used >= perDay) return "daily";
      if (numbers.has(number)) return "number";
      const recent = ips.get(ip) ?? [];
      if (recent.length >= 3) return "ip";
      numbers.set(number, t);
      ips.set(ip, [...recent, t]);
      used++;
      return null;
    },
  };
}

/**
 * Reuse the private usage table and the render-admission transaction pattern. The short lock spans all three checks and
 * one reservation, never the dialer. Sliding windows stay exact across instances and UTC midnight. SQL failures propagate:
 * a per-process fallback cannot protect a shared phone budget. Only keyed pseudonymous identifiers enter the table; the server key is never stored there.
 */
export function sqlMoveCallLimits(db: SqlClient, perDay: number, secret: string): MoveCallLimits {
  let ready: Promise<void> | undefined;
  if (!secret) throw new Error("Move-call admission needs a server key");
  const hash = (kind: "number" | "ip", value: string) => createHmac("sha256", secret).update(`scout-move-call:${kind}:`).update(value).digest("hex");
  return {
    async reserve(number, ip, at) {
      await (ready ??= ensureUsageTable(db).catch((error) => { ready = undefined; throw error; }));
      return db.transaction(async (tx) => {
        await tx.query("set local lock_timeout = '2s'");
        await tx.query("set local statement_timeout = '5s'");
        await tx.query("select pg_advisory_xact_lock(547904565)");
        const t = at.getTime();
        const day = `${at.toISOString().slice(0, 10)}T00:00:00.000Z`;
        const numberKey = hash("number", number);
        const ipKey = hash("ip", ip);
        const { rows } = await tx.query<{ daily: string; phone: string; ip: string }>(`select
          count(*) filter (where created_at >= $1::timestamptz and created_at < $6::timestamptz) as daily,
          count(*) filter (where bucket like $2 and created_at > $3::timestamptz) as phone,
          count(*) filter (where bucket like $4 and created_at > $5::timestamptz) as ip
          from ai_usage where bucket like 'move-call:%'`,
        [day, `move-call:${numberKey}:%`, new Date(t - NUMBER_WINDOW).toISOString(), `move-call:%:${ipKey}:%`, new Date(t - IP_WINDOW).toISOString(), new Date(Date.parse(day) + 86_400_000).toISOString()]);
        const counts = rows[0];
        if (!counts) throw new Error("Move-call admission returned no counts");
        if (Number(counts.daily) >= perDay) return "daily";
        if (Number(counts.phone)) return "number";
        if (Number(counts.ip) >= 3) return "ip";
        await tx.query("insert into ai_usage (bucket, n, created_at) values ($1, 1, $2::timestamptz)", [`move-call:${numberKey}:${ipKey}:${randomUUID()}`, at.toISOString()]);
        // Rejected requests do no cleanup writes. The next accepted attempt removes identifiers older than two days.
        await tx.query("delete from ai_usage where bucket like 'move-call:%' and created_at < $1::timestamptz", [new Date(t - 2 * 86_400_000).toISOString()]);
        return null;
      });
    },
  };
}
