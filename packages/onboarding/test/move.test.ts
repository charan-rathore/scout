import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { WeeklyMove, type StreetReport } from "@scout/contracts";
import {
  OCCASIONS,
  buildStreetReport,
  buildWeeklyMove,
  createReplayTools,
  todayInIndia,
  upcomingOccasions,
  verticalOf,
  type OnboardingFixture,
} from "../src/index.js";

const fx: OnboardingFixture = JSON.parse(readFileSync(new URL("../fixtures/sample-business.json", import.meta.url), "utf8"));
const at = () => new Date("2026-12-05T10:00:00Z");
const sampleReport = () => buildStreetReport({ query: "Masala & Co. Café, Indiranagar", tools: createReplayTools(fx), now: at });

/** A report with chosen phrases, for rules that the sample does not reach. */
const withPhrases = (base: StreetReport, phrases: StreetReport["phrases"], category?: string): StreetReport => ({
  ...base,
  shop: { ...base.shop, ...(category ? { category } : {}) },
  phrases,
});

describe("occasion calendar", () => {
  it("is sorted, dated, sourced, and still covers at least 60 days from today", () => {
    const dates = OCCASIONS.map((o) => o.date);
    expect([...dates].sort()).toEqual(dates);
    for (const o of OCCASIONS) {
      expect(o.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(o.source).toMatch(/^https:\/\//);
      expect(Object.keys(o.sells).length).toBeGreaterThan(0);
    }
    const last = Date.parse(`${dates.at(-1)}T00:00:00Z`);
    expect(last - Date.parse(`${todayInIndia()}T00:00:00Z`)).toBeGreaterThan(60 * 86_400_000);
  });

  it("reads the vertical from a Maps category, and returns only occasions that shop sells for, nearest first", () => {
    expect(verticalOf("Sweet shop")).toBe("mithai");
    expect(verticalOf("Bakery")).toBe("bakery");
    expect(verticalOf("Cafe")).toBe("cafe");
    expect(verticalOf("Beauty parlour")).toBe("salon");
    expect(verticalOf("Hardware store")).toBe("other");
    expect(upcomingOccasions("mithai", "2027-01-01", 21).map((o) => [o.name, o.daysAway])).toEqual([
      ["New Year", 0],
      ["Lohri", 12],
      ["Makar Sankranti / Pongal", 13],
    ]);
    expect(upcomingOccasions("other", "2026-12-05")).toEqual([]);
  });

  it("knows India's date at the turn of the day", () => {
    expect(todayInIndia(new Date("2026-12-04T19:00:00Z"))).toBe("2026-12-05");
    expect(todayInIndia(new Date("2026-12-04T18:00:00Z"))).toBe("2026-12-04");
  });
});

describe("buildWeeklyMove", () => {
  it("picks the customers' phrase as the hook, adds the timing and the street, and keeps the complaint out (sample café)", async () => {
    const move = buildWeeklyMove({ report: await sampleReport(), today: "2026-12-05", now: at });
    expect(() => WeeklyMove.parse(move)).not.toThrow();
    expect(move.vertical).toBe("cafe");
    expect(move.promote).toEqual({ what: "filter coffee", hook: "filter coffee", basis: "customer_phrase" });
    expect(move.occasion).toMatchObject({ name: "Christmas", daysAway: 20 });
    expect(move.reasons.map((r) => r.kind)).toEqual(["customers", "occasion", "street", "reviews"]);
    expect(move.reasons[0]!.text).toContain('2 of 8 recent reviews mention "filter coffee"');
    expect(move.avoid?.text).toContain('"service slow"');
    expect(move.format.cta).toBe("Order on WhatsApp or visit today"); // keep the purchase action separate from reviews
    expect(move.confidence).toBe("fair");
    expect(move.spoken).toContain('Reel ka pehla line hoga: "filter coffee"');
    expect(move.spoken).not.toMatch(/service slow"\./); // the complaint is named only as something to avoid
    // Every reason carries evidence a person can open.
    for (const r of move.reasons) expect(r.evidence.length).toBeGreaterThan(0);
  });

  it("does not infer cheap reach or add a review CTA when no ads are found", async () => {
    const tools = { ...createReplayTools(fx), async adsSearch() { return { ads: [], costMicro: 0 }; } };
    const report = await buildStreetReport({ query: fx.place.title, tools, now: at });
    const move = buildWeeklyMove({ report, today: "2026-12-05" });
    expect(move.reasons.find(r => r.kind === "street")?.text).toContain("0 of 5 checked peers");
    expect(move.reasons.find(r => r.kind === "street")?.text).not.toMatch(/cheap|little paid competition/i);
    expect(move.format.cta).toBe("Order on WhatsApp or visit today");
  });
  it("ties a phrase to the occasion it fits, and calls it strong", async () => {
    const base = await sampleReport();
    const report = withPhrases(base, [
      { phrase: "til laddoo", reviews: 4, meanRating: 4.8, tone: "praise", example: "Best til laddoo in Civil Lines" },
      { phrase: "kaju katli", reviews: 5, meanRating: 4.6, tone: "praise", example: "Kaju katli melts" },
    ], "Sweet shop");
    const move = buildWeeklyMove({ report, today: "2027-01-05" });
    expect(move.vertical).toBe("mithai");
    // 4 reviews + fits Sankranti beats 5 reviews that fit nothing.
    expect(move.promote.what).toBe("til laddoo for Makar Sankranti / Pongal");
    expect(move.confidence).toBe("strong");
    expect(move.alternatives[0]).toMatchObject({ what: "kaju katli" });
    expect(move.alternatives[0]!.whyNot).not.toContain("fewer than");
    expect(move.alternatives[0]!.whyNot).toContain("5 reviews");
    expect(move.alternatives[0]!.whyNot).toContain("Makar Sankranti / Pongal");
  });

  it("explains equal review counts accurately when an occasion match breaks the tie", async () => {
    const base = await sampleReport();
    const report = withPhrases(base, [
      { phrase: "kaju katli", reviews: 4, meanRating: 4.6, tone: "praise", example: "Kaju katli melts" },
      { phrase: "til laddoo", reviews: 4, meanRating: 4.8, tone: "praise", example: "Best til laddoo in Civil Lines" },
    ], "Sweet shop");
    const move = buildWeeklyMove({ report, today: "2027-01-05" });
    expect(move.promote.hook).toBe("til laddoo");
    expect(move.alternatives[0]!.whyNot).toContain("same as");
    expect(move.alternatives[0]!.whyNot).not.toContain("fewer than");
  });

  it("falls back to the occasion, and asks the owner what they make, when no phrase repeats", async () => {
    const move = buildWeeklyMove({ report: withPhrases(await sampleReport(), [], "Bakery"), today: "2027-02-01" });
    expect(move.promote).toMatchObject({ basis: "occasion", what: "heart cakes and pastries for Valentine's Day" });
    expect(move.confidence).toBe("fair");
    expect(move.askOwner).toContain("Valentine's Day");
  });

  it("does not decide when the evidence is thin: it asks", async () => {
    const move = buildWeeklyMove({ report: withPhrases(await sampleReport(), [], "Hardware store"), today: "2026-12-05" });
    expect(move.confidence).toBe("thin");
    expect(move.promote.basis).toBe("ask_owner");
    expect(move.askOwner).toBeTruthy();
    expect(move.spoken.startsWith("Abhi data kam hai")).toBe(true);
    expect(move.spoken).not.toContain("promote karo");
  });

  it("never makes a complaint the hook", async () => {
    const report = withPhrases(await sampleReport(), [{ phrase: "cold coffee", reviews: 6, meanRating: 1.8, tone: "complaint", example: "Cold coffee was watery" }]);
    const move = buildWeeklyMove({ report, today: "2026-12-05" });
    expect(move.promote.hook).not.toBe("cold coffee");
    expect(move.avoid?.text).toContain("cold coffee");
  });

  it("asks the owner instead of falling back to an occasion item customers complain about", async () => {
    const report = withPhrases(
      await sampleReport(),
      [{ phrase: "christmas specials", reviews: 6, meanRating: 1.8, tone: "complaint", example: "Christmas specials were stale" }],
      "Cafe",
    );
    const move = buildWeeklyMove({ report, today: "2026-12-05" });
    expect(move.promote).toEqual({ what: "your best seller", hook: "", basis: "ask_owner" });
    expect(move.confidence).toBe("thin");
    expect(move.askOwner).toContain("Christmas");
    expect(move.avoid?.text).toContain("christmas specials");
    expect(move.spoken).toContain("Abhi data kam hai");
  });
});
