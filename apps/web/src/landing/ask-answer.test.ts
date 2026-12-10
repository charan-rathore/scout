import { describe, expect, it } from "vitest";
import type { StreetReport } from "@scout/contracts";
import { answerFor } from "./ask-answer";

const report = {
  id: "gr_test_00001", mode: "live", generatedAt: "", search: "Sweet shop in Shyam Ganj, Bareilly",
  shop: { title: "Ajanta Sweets", rating: { value: 4.3, count: 2869 }, lat: 28.364, lng: 79.43 },
  rivals: [
    { title: "Ramkoomal", rating: { value: 4.3, count: 147 }, lat: 28.3685, lng: 79.43, runsMetaAds: false },
    { title: "Adarsh Misthan Bhandar", rating: { value: 4.1, count: 130 }, runsMetaAds: true },
    { title: "Goel Sweets", rating: { value: 5, count: 1 } },
  ],
  phrases: [{ phrase: "kaju katli", reviews: 3, tone: "praise", example: "Their Kaju Katli is a must." }, { phrase: "quality", reviews: 4, tone: "complaint", example: "Quality bad." }],
  findings: [], spoken: "Search mein 3 dukaanein mili.", reviewsRead: 14, cost: { microUsd: 0, calls: 0 }, notes: [],
  web: { mentions: [{ title: "Insta", url: "https://instagram.com/a", site: "instagram.com", kind: "social", stat: "6,312 followers" }], onListings: [], onSocial: ["instagram.com"], source: "Firecrawl" },
} as unknown as StreetReport;

describe("answers to 'what is this?'", () => {
  it("answers about a selected rival with its numbers and points at it", () => {
    const a = answerFor(report, "bars", "Ramkoomal");
    expect(a.keys).toEqual(["Ramkoomal"]);
    expect(a.say).toContain("147 Google reviews");
    expect(a.say).toContain("500 meter");
    expect(a.say).toContain("koi Meta ad nahi");
  });
  it("answers about a phrase, quoting the review that fits its tone", () => {
    expect(answerFor(report, "words", "quality").say).toContain('"Quality bad."');
    expect(answerFor(report, "words", "kaju katli").keys).toEqual(["kaju katli"]);
  });
  it("answers about a card when nothing specific is selected", () => {
    expect(answerFor(report, "plot", "").keys).toEqual(["Adarsh Misthan Bhandar"]);
    expect(answerFor(report, "bars", "").say).toContain("2,869");
    expect(answerFor(report, "web", "").say).toContain("zomato.com");
    expect(answerFor(report, "move", "", "Iss hafte gift boxes promote karo.").say).toBe("Iss hafte gift boxes promote karo.");
  });
  it("finds a site named in the selection", () => {
    expect(answerFor(report, "web", "instagram.com").say).toContain("6,312 followers");
  });
});
