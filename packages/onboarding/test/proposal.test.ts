import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildProfile, createReplayTools, sanitiseProposal, type OnboardingFixture, type ProfileModel } from "@scout/onboarding";

const fx: OnboardingFixture = JSON.parse(readFileSync(new URL("../fixtures/sample-business.json", import.meta.url), "utf8"));
const LINK = "https://www.google.com/maps/place/Masala+%26+Co.+Caf%C3%A9/@12.97,77.64,17z";

describe("sanitiseProposal: one bad field must not discard the rest (the live-site bug)", () => {
  it("keeps every valid field of an answer that also contains nulls", () => {
    // the shape of a real answer that was discarded in full: unknown fields sent as null
    const { value, dropped } = sanitiseProposal({
      name: "Toit", category: "Brewpub", summary: null, audience: null, tone: "Lively and social",
      offerings: ["Craft beer", "Wood-fired pizza", null], languages: ["English", null], competitors: [],
      priceRange: { min: null, max: 2000 },
      customerVoice: [{ theme: "Great beer", sentiment: "positive", quotes: [{ text: "Best beer in Bangalore", reviewIndex: 0 }] }],
    });
    expect(value).toMatchObject({ name: "Toit", category: "Brewpub", tone: "Lively and social", offerings: ["Craft beer", "Wood-fired pizza"], languages: ["English"], priceRange: { max: 2000 } });
    expect(value.customerVoice).toHaveLength(1);
    expect(value.summary).toBeUndefined();
    expect(dropped).toEqual([]); // null and empty are "not provided", not "broken"
  });

  it("reads loosely typed values: numbers as strings, 'neutral', plain-string quotes, long values clipped, duplicates removed", () => {
    const { value } = sanitiseProposal({
      priceRange: { min: "₹1,299", max: "2,499" }, offerings: ["x".repeat(200), "Tea", "Tea", "  Coffee  "],
      customerVoice: [{ theme: "Mixed feelings", sentiment: "neutral", quotes: ["It was fine", { quote: "Decent value", reviewIndex: 2 }] }],
      summary: "s".repeat(900),
    });
    expect(value.priceRange).toEqual({ min: 1299, max: 2499 });
    expect(value.offerings).toEqual(["x".repeat(80), "Tea", "Coffee"]);
    expect(value.customerVoice![0]).toMatchObject({ sentiment: "mixed", quotes: [{ text: "It was fine" }, { text: "Decent value", reviewIndex: 2 }] });
    expect(value.summary).toHaveLength(600);
  });

  it("drops only what cannot be used, and names it", () => {
    const r = sanitiseProposal({
      name: "Fine Cafe", offerings: "not a list", priceRange: { min: "cheap", max: "lots" }, languages: [1, 2],
      customerVoice: [{ theme: "No quotes", sentiment: "positive", quotes: [] }, { sentiment: "positive", quotes: ["orphan"] }, "not an object"],
    });
    expect(r.value).toEqual({ name: "Fine Cafe" });
    expect(r.dropped.sort()).toEqual(["customerVoice", "languages", "offerings", "priceRange"]);
  });

  it("a contradictory price range keeps only the upper bound; a zero maximum is not a range", () => {
    expect(sanitiseProposal({ priceRange: { min: 500, max: 100 } }).value.priceRange).toEqual({ max: 100 });
    expect(sanitiseProposal({ priceRange: { max: 0 } }).value.priceRange).toBeUndefined();
  });

  it("never throws, whatever the model sent", () => {
    for (const raw of [undefined, null, "text", 7, [], [1, 2], { customerVoice: 5 }, { priceRange: [] }, { offerings: { a: 1 } }]) expect(() => sanitiseProposal(raw)).not.toThrow();
    expect(sanitiseProposal("text")).toEqual({ value: {}, dropped: ["(the whole answer was not an object)"] });
    expect(sanitiseProposal(undefined)).toEqual({ value: {}, dropped: [] });
  });
});

describe("buildProfile with an imperfect model answer", () => {
  const model = (answer: unknown): ProfileModel => ({ name: "m", extract: async () => answer });
  const NOW = () => new Date("2026-11-30T05:00:00Z");

  it("uses the valid fields of an answer that contains nulls, and says what it dropped", async () => {
    const warnings: string[] = [];
    const p = await buildProfile({
      projectId: "p", link: LINK, tools: createReplayTools(fx), now: NOW, onWarn: (m) => warnings.push(m),
      model: model({ category: "cafe", summary: null, tone: null, offerings: ["filter coffee", null], languages: ["English", "Hindi"], priceRange: { min: null, max: 240 }, competitors: "none", customerVoice: [{ theme: "slow service", sentiment: "negative", quotes: [{ text: "The service was very slow", reviewIndex: 2 }] }] }),
    });
    expect(p.offerings).toEqual(["filter coffee"]);
    expect(p.languages).toEqual(["English", "Hindi"]);
    expect(p.priceRange).toEqual({ max: 240, currency: "INR" });
    expect(p.customerVoice[0]!.quotes[0]!.text).toBe("The service was very slow");
    expect(p.fieldSources).toMatchObject({ offerings: "website", priceRange: "website", customerVoice: "maps" });
    expect(warnings).toEqual(["profile model: dropped unusable field(s): competitors"]);
  });

  it("reports (instead of hiding) a model that fails or sends nothing usable, and still builds the factual profile", async () => {
    const warnings: string[] = [];
    const opts = { projectId: "p", link: LINK, tools: createReplayTools(fx), now: NOW, onWarn: (m: string) => warnings.push(m) };
    expect((await buildProfile({ ...opts, model: { name: "boom", extract: async () => { throw new Error("gateway 502"); } } })).name).toBe("Masala & Co. Café");
    expect((await buildProfile({ ...opts, model: model("I cannot help with that") })).rating?.value).toBe(4.4);
    expect(warnings).toEqual(["profile model failed: gateway 502", "profile model: dropped unusable field(s): (the whole answer was not an object)", "profile model: no usable field in the answer"]);
  });
});


it.each(["", " ", "₹", "Rs.", "0x10", "1e3", "1rs2", "1 2", "1,2", "1,,299", "1,299.5,0"])("does not invent a price from %j", (min) => {
  expect(sanitiseProposal({ priceRange: { min, max: 10000 } }).value.priceRange).toEqual({ max: 10000 });
});
it("keeps an explicit zero minimum", () => {
  expect(sanitiseProposal({ priceRange: { min: "0", max: "Rs. 1,200" } }).value.priceRange).toEqual({ min: 0, max: 1200 });
});

it("keeps valid Indian and western comma grouping", () => {
  expect(sanitiseProposal({ priceRange: { min: "₹1,23,456.50", max: "234,567" } }).value.priceRange).toEqual({
    min: 123456.5, max: 234567,
  });
});
