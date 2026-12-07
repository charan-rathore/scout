import { describe, expect, it } from "vitest";
import { MemoryStore, Rewind } from "@scout/rewind";

const P = "proj_race";
const move = (what: string) => ({
  id: `mv_${what}`, reportId: "sr_1", generatedAt: "2026-12-05T10:00:00Z", shop: "Masala & Co. Café", vertical: "cafe" as const,
  promote: { what, hook: "best filter coffee", basis: "customer_phrase" as const },
  reasons: [{ kind: "customers" as const, text: "Customers praise it.", spoken: "Log tareef karte hain.", evidence: [] }],
  format: { kind: "reel" as const, seconds: 20, cta: "Aaj aaiye", channels: ["instagram"] },
  confidence: "strong" as const, confidenceWhy: "Many reviews.", alternatives: [], spoken: "Filter coffee promote karo.",
});

describe("weekly moves racing on a project's first move (MOVE-03)", () => {
  it("keeps every move when five distinct first requests arrive together", async () => {
    const store = new MemoryStore();
    const results = await Promise.all(
      ["a", "b", "c", "d", "e"].map((k) => new Rewind(store).recordMove(P, { move: move(k), category: "cafe", idempotencyKey: `k-${k}` })),
    );
    expect(results.map((r) => r.revision.number).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(results.map((r) => r.investigation.id)).size).toBe(1);
  });
});
