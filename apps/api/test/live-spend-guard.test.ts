import { describe, expect, it } from "vitest";
import { TregProvider } from "@scout/research";
import { createMemorySpendGuard, withSpendGuard } from "../src/live-guard.js";

/** A Treg that answers 200 with an empty result set. `cost` is what it puts in x-treg-cost-micro (undefined = header absent). */
function treg(cost: string | undefined, calls: { n: number }) {
  const fetchImpl = (async () => {
    calls.n++;
    const headers = new Headers({ "content-type": "application/json" });
    if (cost !== undefined) headers.set("x-treg-cost-micro", cost);
    return new Response(JSON.stringify({ data: [] }), { status: 200, headers });
  }) as unknown as typeof fetch;
  return new TregProvider({ token: "t", fetchImpl });
}

const CAP = 100_000; // 10 cents, the shape of a deployed LIVE_DAILY_COST_MICRO_USD
const scope = { market: "IN", category: "x", topics: [] } as never;

describe("the daily research cap counts every call, including calls whose price the provider did not report", () => {
  it("counts spend when Treg sends x-treg-cost-micro", async () => {
    const guard = createMemorySpendGuard(CAP);
    const provider = withSpendGuard(treg("2000", { n: 0 }), guard);
    for (let i = 0; i < 10; i++) await provider.run("comparable_ads", scope, new AbortController().signal);
    expect(await guard.remaining()).toBe(CAP - 10 * 2000);
  });

  it("keeps the reservation when the header is missing, so the cap still bites", async () => {
    const guard = createMemorySpendGuard(CAP);
    const calls = { n: 0 };
    const provider = withSpendGuard(treg(undefined, calls), guard);
    let refused = 0;
    for (let i = 0; i < 100; i++) {
      try {
        await provider.run("comparable_ads", scope, new AbortController().signal);
      } catch {
        refused++;
      }
    }
    // 100 reservations of 2,000 against a 100,000 cap: the last 50 are refused.
    expect(refused).toBe(50);
    expect(await guard.remaining()).toBeLessThan(2_000);
  });

  it("does the same through the onboarding tools path", async () => {
    const { createTregTools } = await import("@scout/onboarding");
    const guard = createMemorySpendGuard(CAP);
    const calls = { n: 0 };
    const fetchImpl = (async () => {
      calls.n++;
      return new Response(JSON.stringify({ result: { output: { places: [] } } }), { status: 200, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const tools = createTregTools({ token: "t", fetchImpl, reserve: (n) => guard.reserve(n) });
    let refused = 0;
    for (let i = 0; i < 60; i++) {
      try { await tools.mapsSearch("x"); } catch { refused++; }
    }
    // 5,000 per search against 100,000: 20 calls fit, the rest are refused.
    expect(calls.n).toBe(20);
    expect(refused).toBe(40);
  });
});
