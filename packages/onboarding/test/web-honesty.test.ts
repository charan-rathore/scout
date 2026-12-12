import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildStreetReport, createReplayTools, type OnboardingFixture, type OnboardingTools } from "../src/index.js";

const fx: OnboardingFixture = JSON.parse(readFileSync(new URL("../fixtures/sample-business.json", import.meta.url), "utf8"));

/** A live-mode tool set that answers Maps normally and counts every paid call. */
function liveTools(over: Partial<OnboardingTools> = {}): OnboardingTools {
  const base = createReplayTools(fx);
  return {
    ...base,
    name: "treg",
    mode: "live",
    async mapsSearch(q: string) { return { ...(await base.mapsSearch(q)), costMicro: 2000 }; },
    async mapsReviews(p: string, n: number) { return { ...(await base.mapsReviews(p, n)), costMicro: 140 }; },
    async adsSearch(q: string) { return { ...(await base.adsSearch!(q)), costMicro: 1100 }; },
    ...over,
  };
}

const at = () => new Date("2026-12-11T10:00:00Z");

describe("the web stage tells a service that did not answer apart from a shop that is not on the web", () => {
  it("says the web could not be read when Firecrawl returned 500, instead of claiming no page named the shop", async () => {
    const failing: typeof fetch = async () => new Response("upstream exploded", { status: 500 });
    let audit: unknown;
    const report = await buildStreetReport({
      query: "Masala & Co. Café, Indiranagar",
      tools: liveTools(),
      firecrawlKey: "fc-live-key",
      tavilyKey: "tv-live-key",
      fetchImpl: failing,
      now: at,
      onStages: (a) => (audit = a),
    });
    expect(report.web).toBeUndefined();
    expect(report.notes).toContain("The open web could not be read this time (the search service did not answer), so this report does not say whether the shop appears online.");
    expect(report.notes).not.toContain("The open web was searched and no page named this shop.");
    const webStage = (audit as { records: Array<{ stage: string; outcome: string; reason?: string }> }).records.find((r) => r.stage === "web")!;
    expect(webStage).toMatchObject({ stage: "web", outcome: "skipped", reason: "the web search service did not answer" });
  });

  it("says the same when the network is unreachable", async () => {
    const offline: typeof fetch = async () => { throw new Error("ENOTFOUND api.firecrawl.dev"); };
    const report = await buildStreetReport({
      query: "Masala & Co. Café, Indiranagar",
      tools: liveTools(),
      firecrawlKey: "fc-live-key",
      fetchImpl: offline,
      now: at,
    });
    expect(report.web).toBeUndefined();
    expect(report.notes.some((n) => n.includes("could not be read this time"))).toBe(true);
  });

  it("still says no page named the shop when the web was really read and named nobody", async () => {
    const empty: typeof fetch = async (url: string | URL | Request) => {
      const href = String(url);
      if (href.includes("/v2/search")) return new Response(JSON.stringify({ data: { web: [] } }), { status: 200, headers: { "content-type": "application/json" } });
      return new Response("nope", { status: 500 });
    };
    const report = await buildStreetReport({
      query: "Masala & Co. Café, Indiranagar",
      tools: liveTools(),
      firecrawlKey: "fc-live-key",
      fetchImpl: empty,
      now: at,
    });
    expect(report.notes).toContain("The open web was searched and no page named this shop.");
  });

  it("never turns a failed read into an empty 'we found nothing' web block", async () => {
    const failingTavily: typeof fetch = async () => new Response("no", { status: 503 });
    const report = await buildStreetReport({
      query: "Masala & Co. Café, Indiranagar",
      tools: liveTools(),
      tavilyKey: "tv-live-key",
      fetchImpl: failingTavily,
      now: at,
    });
    expect(report.web).toBeUndefined();
  });
});
