import { PGlite } from "@electric-sql/pglite";
import { pgliteClient } from "@scout/rewind";
import { describe, expect, it } from "vitest";
import { memoryMoveCallLimits, sqlMoveCallLimits, type MoveCallLimits } from "../src/move-call-limits.js";

const start = Date.parse("2026-12-12T08:00:00Z");
const at = (minutes = 0) => new Date(start + minutes * 60_000);

for (const kind of ["memory", "SQL"] as const) {
  describe(`${kind} move-call admission`, () => {
    const host = async (perDay = 30) => {
      if (kind === "memory") return { limits: memoryMoveCallLimits(perDay), close: async () => {} };
      const lite = new PGlite();
      return { limits: sqlMoveCallLimits(pgliteClient(lite), perDay), close: () => lite.close() };
    };

    it("reserves before concurrent work and counts only accepted attempts", async () => {
      const h = await host(1);
      try {
        const results = await Promise.all(Array.from({ length: 10 }, (_, i) => h.limits.reserve(`number-${i}`, `ip-${i}`, at())));
        expect(results.filter((r) => r === null)).toHaveLength(1);
        expect(results.filter((r) => r === "daily")).toHaveLength(9);
      } finally { await h.close(); }
    });

    it("keeps number and IP limits across the exact sliding windows", async () => {
      const h = await host();
      try {
        expect(await h.limits.reserve("a", "ip", at())).toBeNull();
        expect(await h.limits.reserve("a", "other", at(9.99))).toBe("number");
        expect(await h.limits.reserve("a", "ip", at(10))).toBeNull();
        expect(await h.limits.reserve("b", "ip", at(20))).toBeNull();
        expect(await h.limits.reserve("c", "ip", at(59.99))).toBe("ip");
        expect(await h.limits.reserve("c", "ip", at(60))).toBeNull();
      } finally { await h.close(); }
    });

    it("resets the UTC daily cap without resetting the number cooldown", async () => {
      const h = await host(1);
      try {
        const before = new Date("2026-12-12T23:59:00Z");
        expect(await h.limits.reserve("a", "ip", before)).toBeNull();
        expect(await h.limits.reserve("a", "ip", new Date("2026-12-13T00:01:00Z"))).toBe("number");
        expect(await h.limits.reserve("b", "other", new Date("2026-12-13T00:01:00Z"))).toBeNull();
      } finally { await h.close(); }
    });
  });
}

it("shares admission across independently constructed SQL limiters and stores only hashed identifiers", async () => {
  const lite = new PGlite();
  const db = pgliteClient(lite);
  const first = sqlMoveCallLimits(db, 2);
  const second = sqlMoveCallLimits(db, 2);
  try {
    expect(await first.reserve("+919876543210", "203.0.113.77", at())).toBeNull();
    expect(await second.reserve("+919876543210", "different", at())).toBe("number");
    const results = await Promise.all([first.reserve("other", "ip2", at()), second.reserve("third", "ip3", at())]);
    expect(results.filter((r) => r === null)).toHaveLength(1);
    expect(results).toContain("daily");
    const rows = (await db.query<{ bucket: string; n: number }>("select bucket,n from ai_usage")).rows;
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toMatch(/9876543210|203\.0\.113\.77/);
    const security = await db.query<{ relrowsecurity: boolean }>("select relrowsecurity from pg_class where relname='ai_usage'");
    expect(security.rows[0]?.relrowsecurity).toBe(true);
  } finally { await lite.close(); }
});

it("does not silently switch a failed shared database to per-process admission", async () => {
  const dead = { query: async () => { throw new Error("offline"); }, transaction: async () => { throw new Error("offline"); } };
  const limits: MoveCallLimits = sqlMoveCallLimits(dead, 30);
  await expect(limits.reserve("number", "ip", at())).rejects.toThrow("offline");
  await expect(limits.reserve("number", "ip", at())).rejects.toThrow("offline");
});
