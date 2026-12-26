import { describe, expect, it } from "vitest";
import type { InvestigationView } from "@scout/contracts";
import { evidenceCounts, headline } from "../src/lib/headline";

const found = (id: string, taskKind = "consumer_discussions", applicability = "active") => ({ id, taskKind, applicability });
const insight = (basis: string[], claimType = "inferred_pattern") => ({ claimType, text: "People look for a quiet corner.", basis });
const view = (over: { evidence?: unknown[]; insights?: unknown[]; move?: unknown; street?: unknown }) =>
  ({
    investigation: { title: "Filter coffee ads nearby" },
    revision: { number: 1, move: over.move, street: over.street },
    evidence: over.evidence ?? [],
    insights: over.insights ?? [],
  }) as unknown as InvestigationView;
const move = (basis: string, confidence = "fair") => ({
  promote: { what: "filter coffee", hook: "best coffee", basis }, confidence, confidenceWhy: "Two reviews say it.",
  askOwner: "Which dish do you want more people to try?", spoken: "Try filter coffee.",
});

describe("findings headline", () => {
  it("uses this week's move only when Scout picked one", () => {
    expect(headline(view({ move: move("customer_phrase") })).title).toBe("Try promoting filter coffee.");
    for (const unsure of [move("ask_owner"), move("customer_phrase", "thin")]) {
      expect(headline(view({ move: unsure }))).toMatchObject({ title: "Which dish do you want more people to try?", thin: "question" });
    }
  });

  it("says what a move was read from, and no more", () => {
    const street = { report: { reviewsRead: 8, rivals: [{}] } };
    expect(headline(view({ move: move("occasion"), street })).sub).toBe("From 8 reviews read and 1 nearby shop.");
  });

  it("labels a conclusion and counts only its live sources", () => {
    const h = headline(view({ evidence: [found("a"), found("b", "comparable_ads", "excluded")], insights: [insight(["a", "b"], "hypothesis")] }));
    expect(h).toMatchObject({ title: "People look for a quiet corner.", claim: { label: "Hypothesis", sources: 1 }, basis: ["a"], sub: "Your search: Filter coffee ads nearby." });
  });

  it("falls back to the search's name when no conclusion has live evidence", () => {
    const h = headline(view({ evidence: [found("a", "consumer_discussions", "excluded"), found("b"), found("c")], insights: [insight(["a"])] }));
    expect(h).toEqual({ title: "Filter coffee ads nearby", sub: "From 2 customer posts.", basis: [] });
  });

  it("says when there is too little to pick", () => {
    expect(headline(view({ evidence: [found("a")] }))).toMatchObject({ sub: "Scout found too little to pick for you.", thin: "little" });
    expect(headline(view({ evidence: [found("a", "consumer_discussions", "excluded")] })).thin).toBe("little");
    expect(headline(view({})).thin).toBeUndefined();
  });

  it("counts what is still in scope", () => {
    expect(evidenceCounts(view({ evidence: [found("a"), found("b", "comparable_ads"), found("c", "price_check", "excluded")] }).evidence))
      .toBe("1 comparable ad and 1 customer post");
  });
});
