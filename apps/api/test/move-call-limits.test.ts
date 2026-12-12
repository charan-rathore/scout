import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pgliteClient, type SqlClient } from "@scout/rewind";
import { describe, expect, it } from "vitest";
import { memoryMoveCallLimits, sqlMoveCallLimits, type MoveCallLimits } from "../src/move-call-limits.js";

const start = Date.parse("2026-12-12T08:00:00Z");
const at = (minutes = 0) => new Date(start + minutes * 60_000);

for (const kind of ["memory", "SQL"] as const) {
  describe(`${kind} move-call admission`, () => {
    const host = async (perDay = 30) => {
      if (kind === "memory") return { limits: memoryMoveCallLimits(perDay), close: async () => {} };
      const lite = new PGlite();
      return { limits: sqlMoveCallLimits(pgliteClient(lite), perDay, "test-admission-key"), close: () => lite.close() };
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

it("shares admission across independently constructed SQL limiters and stores keyed pseudonymous identifiers", async () => {
  const lite = new PGlite();
  const db = pgliteClient(lite);
  const first = sqlMoveCallLimits(db, 2, "test-admission-key");
  const second = sqlMoveCallLimits(db, 2, "test-admission-key");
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
  const limits: MoveCallLimits = sqlMoveCallLimits(dead, 30, "test-admission-key");
  await expect(limits.reserve("number", "ip", at())).rejects.toThrow("offline");
  await expect(limits.reserve("number", "ip", at())).rejects.toThrow("offline");
});


it("keys identifiers with a server secret while preserving the daily cap across rotation", async () => {
  const lite = new PGlite();
  const db = pgliteClient(lite);
  try {
    const number = "+919876543210";
    const ip = "203.0.113.77";
    expect(await sqlMoveCallLimits(db, 2, "first-key").reserve(number, ip, at())).toBeNull();
    expect(await sqlMoveCallLimits(db, 2, "rotated-key").reserve(number, ip, at())).toBeNull();
    expect(await sqlMoveCallLimits(db, 2, "third-key").reserve("other", "other", at())).toBe("daily");
    const { rows } = await db.query<{ bucket: string }>("select bucket from ai_usage");
    const tokens = rows.map((row) => row.bucket.split(":"));
    expect(tokens[0]?.[1]).not.toBe(tokens[1]?.[1]);
    expect(tokens[0]?.[2]).not.toBe(tokens[1]?.[2]);
    for (const value of [number, ip]) {
      expect(JSON.stringify(rows)).not.toContain(createHash("sha256").update(value).digest("hex"));
    }
    expect(() => sqlMoveCallLimits(db, 2, "")).toThrow("server key");
  } finally { await lite.close(); }
});

it("bounds lock waits and acquires the lock before reading or writing admissions", async () => {
  const lite = new PGlite();
  const db = pgliteClient(lite);
  const statements: string[] = [];
  const tracked: SqlClient = {
    ...db,
    transaction: (fn) => db.transaction((tx) => fn({
      ...tx,
      query: <T>(statement: string, params?: unknown[]) => {
        statements.push(statement);
        return tx.query<T>(statement, params);
      },
    })),
  };
  try {
    const limits = sqlMoveCallLimits(tracked, 1, "test-admission-key");
    expect(await limits.reserve("number", "ip", at())).toBeNull();
    expect(statements.slice(0, 3)).toEqual([
      "set local lock_timeout = '2s'",
      "set local statement_timeout = '5s'",
      "select pg_advisory_xact_lock(547904565)",
    ]);
    const insert = statements.findIndex((s) => s.startsWith("insert into ai_usage"));
    expect(insert).toBeGreaterThan(3);
    expect(statements.findIndex((s) => s.startsWith("delete from ai_usage"))).toBeGreaterThan(insert);
    statements.length = 0;
    expect(await limits.reserve("other", "other", at())).toBe("daily");
    expect(statements).toHaveLength(4);
    expect(statements.some((s) => /^(insert|delete)/.test(s))).toBe(false);
  } finally { await lite.close(); }
});
