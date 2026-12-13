import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildStreetReport, createReplayTools, themePhrases, type OnboardingFixture, type ReviewTheme } from "../src/index.js";

const fx: OnboardingFixture = JSON.parse(readFileSync(new URL("../fixtures/sample-business.json", import.meta.url), "utf8"));
const reviews = [
  { text: "Kaju katli is superb but the billing queue is long.", rating: 5 },
  { text: "Loved the kaju katli.", rating: 4 },
  { text: "Waited twenty minutes at billing.", rating: 2 },
  { text: "Staff was rude.", rating: 1 },
];
const theme = (label: string, tone: ReviewTheme["tone"], ids: number[], quote = ""): ReviewTheme => ({ label, tone, reviews: ids, quote });

describe("themePhrases", () => {
  it("counts and rates a theme from the reviews it cites, praise before complaints, most reviews first", () => {
    const out = themePhrases([
      theme("long billing queue", "complaint", [1, 3], "billing queue is long"),
      theme("Kaju Katli", "praise", [1, 2, 2, 99], "Loved the kaju katli."),
    ], reviews);
    expect(out).toEqual([
      { phrase: "kaju katli", reviews: 2, meanRating: 4.5, tone: "praise", example: "Loved the kaju katli." },
      { phrase: "long billing queue", reviews: 2, meanRating: 3.5, tone: "complaint", example: "billing queue is long" },
    ]);
  });

  it("drops what the reviews do not back, and never shows an invented quote", () => {
    const out = themePhrases([
      theme("rude staff", "complaint", [4]),
      theme("food", "praise", [1, 2]),
      theme("nice shop", "praise", [1, 2]),
      theme("parking", "complaint", [8, 9]),
      theme("kaju katli", "praise", [1, 2], "Best sweets in all of India"),
      theme("kaju katli", "praise", [1, 2]),
    ], reviews);
    expect(out).toEqual([{ phrase: "kaju katli", reviews: 2, meanRating: 4.5, tone: "praise", example: reviews[0]!.text }]);
  });
});

describe("street report review sorting", () => {
  const query = fx.place.title;

  it("uses the model's themes and says that it did", async () => {
    let read = 0;
    const report = await buildStreetReport({
      query,
      tools: createReplayTools(fx),
      sortReviews: async (all) => { read = all.length; return [theme("filter coffee", "praise", [1, 2])]; },
    });
    expect(read).toBe(report.reviewsRead);
    expect(report.phrases.map((p) => p.phrase)).toEqual(["filter coffee"]);
    expect(report.notes.some((n) => n.startsWith("An AI model grouped"))).toBe(true);
  });

  it("falls back to the word rules when the model fails", async () => {
    const plain = await buildStreetReport({ query, tools: createReplayTools(fx) });
    const report = await buildStreetReport({ query, tools: createReplayTools(fx), sortReviews: async () => { throw new Error("HTTP 500"); } });
    expect(report.phrases).toEqual(plain.phrases);
    expect(report.notes.some((n) => n.startsWith("An AI model grouped"))).toBe(false);
  });
});
