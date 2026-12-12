import type { FastifyInstance } from "fastify";
import { isE164, isQuietHours, placeAgentCall } from "./bolna.js";
import { memoryMoveCallLimits, type MoveCallLimits } from "./move-call-limits.js";

/**
 * "Scout, call me": the owner reads this week's move on screen, taps once, and Scout rings their phone to talk it through
 * (the Bolna agent "Scout · this week's move"). The page sends the move it already has; nothing is looked up again.
 *
 * Anyone signed out can ask, and every call costs money, so: Indian mobiles only (+91, ten digits starting 6 to 9), no calls
 * in quiet hours (22:00 to 08:00 India time), one call per number per 10 minutes, three per visitor per hour, and a daily cap.
 */
export const INDIAN_MOBILE = /^\+91[6-9]\d{9}$/;

export function normaliseIndianMobile(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, "");
  const n = digits.startsWith("+") ? digits : digits.length === 10 ? `+91${digits}` : digits.length === 12 && digits.startsWith("91") ? `+${digits}` : digits.length === 11 && digits.startsWith("0") ? `+91${digits.slice(1)}` : digits;
  return INDIAN_MOBILE.test(n) && isE164(n) ? n : null;
}

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : "");

export interface MoveCallOptions {
  apiKey: string;
  agentId: string;
  from?: string;
  perDay: number;
  limits?: MoveCallLimits;
  now?: () => Date;
  place?: typeof placeAgentCall;
  fail: (status: number, code: "validation_failed" | "budget_exceeded" | "provider_unavailable", message: string) => never;
}

export async function registerMoveCall(app: FastifyInstance, o: MoveCallOptions) {
  const now = o.now ?? (() => new Date());
  const place = o.place ?? placeAgentCall;
  const limits = o.limits ?? memoryMoveCallLimits(o.perDay);

  app.post("/v1/move/call", async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const to = normaliseIndianMobile(typeof b.phone === "string" ? b.phone : "");
    if (!to) o.fail(400, "validation_failed", "Enter an Indian mobile number, like 98765 43210.");
    const shop = clip(b.shop, 120);
    const promote = clip(b.promote, 200);
    if (!shop || !promote) o.fail(400, "validation_failed", "Look up your shop first, then Scout can call you about it.");
    const t = now();
    if (isQuietHours(t)) o.fail(400, "validation_failed", "Scout doesn't call between 10 pm and 8 am. Try again in the morning, or read the plan on screen.");
    let limit;
    try {
      limit = await limits.reserve(to!, req.ip, t);
    } catch (e) {
      req.log.warn({ err: (e as Error).message }, "move call admission failed");
      return o.fail(503, "provider_unavailable", "Scout couldn't check the call limit. Read the plan on screen and try again later.");
    }
    if (limit === "daily") o.fail(429, "budget_exceeded", "Scout has used all of today's call attempts. Read the plan on screen, or try tomorrow.");
    if (limit === "number") o.fail(429, "budget_exceeded", "Scout tried this number a few minutes ago. Try again in ten minutes.");
    if (limit === "ip") o.fail(429, "budget_exceeded", "Too many call attempts from here this hour. Try again later.");
    try {
      const r = await place(o.apiKey, {
        agentId: o.agentId,
        to: to!,
        from: o.from,
        userData: {
          shop,
          area: clip(b.area, 120) || "aapke area",
          promote,
          why: clip(b.why, 400) || "customers isi ki baat karte hain",
          hook: clip(b.hook, 160) || promote,
          avoid: clip(b.avoid, 200) || "kuch khaas nahi",
          street: clip(b.street, 300) || "aas-paas ki dukaanein",
        },
      });
      return reply.code(201).send({ status: r.status, executionId: r.execution_id, to: `${to!.slice(0, 5)}•••••${to!.slice(-2)}` });
    } catch (e) {
      req.log.warn({ err: (e as Error).message }, "move call failed");
      return o.fail(503, "provider_unavailable", "Scout couldn't place the call just now. The plan is on screen; try again in a minute.");
    }
  });
}
