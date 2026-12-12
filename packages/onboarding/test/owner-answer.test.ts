import { describe, expect, it } from "vitest";
import { WeeklyMove } from "@scout/contracts";
import { withOwnerAnswer } from "../src/move";

const thin = WeeklyMove.parse({
  id: "wm_1", reportId: "r_1", generatedAt: "2026-12-12T00:00:00Z", shop: "Mittal dryfruits", vertical: "other",
  promote: { what: "your best seller", hook: "", basis: "ask_owner" },
  reasons: [{ kind: "customers", text: "Not enough repeated praise in the reviews to choose for the owner.", spoken: "Reviews mein koi baat baar-baar nahi aati.", evidence: [] }],
  format: { kind: "reel", seconds: 20, cta: "Order on WhatsApp", channels: ["Instagram Reels"] },
  confidence: "thin", confidenceWhy: "Too few reviews.", askOwner: "Aapki dukaan mein sabse zyada kya bikta hai?", alternatives: [], spoken: "Abhi data kam hai.",
});

describe("the owner's answer becomes the move", () => {
  it("takes the first thing they name and drops the question", () => {
    const m = withOwnerAnswer(thin, "Kaju aur badam, log Diwali gifting ke liye aate hain");
    expect(m.promote).toEqual({ what: "Kaju", hook: "Kaju", basis: "ask_owner" });
    expect(m.confidence).toBe("fair");
    expect(m.askOwner).toBeUndefined();
    expect(m.reasons[0]!.text).toContain("Kaju aur badam");
    expect(m.reasons.some((r) => r.text.startsWith("Not enough"))).toBe(false);
  });
  it("keeps a phrase and strips filler", () => {
    expect(withOwnerAnswer(thin, "sabse zyada mixed dry fruit gift box, festival mein").promote.what).toBe("mixed dry fruit gift box");
  });
  it("ignores an answer with no real word", () => {
    expect(withOwnerAnswer(thin, "hm, ok")).toBe(thin);
  });
});

describe("corrections to an existing recommendation", () => {
  const prior = { ...thin, promote: { ...thin.promote, what: "cake" } };
  it.each([
    ["Don't promote the cake. I have more bread left today.", "bread"],
    ["Do not promote cake I have more bread left today", "bread"],
    ["Cake nahi, bread promote karo", "bread"],
    ["केक नहीं, ब्रेड बची है", "ब्रेड"],
    ["केक नहीं, ताज़ी ब्रेड", "ताज़ी ब्रेड"],
    ["Not cake, promote sourdough instead", "sourdough"],
    ["Masala dosa", "Masala dosa"],
  ])("changes only the product for %s", (said, product) => {
    const next = withOwnerAnswer(prior, said);
    expect(next.promote.what).toBe(product);
    expect(next.reportId).toBe(prior.reportId);
    expect(next.format).toEqual(prior.format);
    expect(next.spoken).not.toContain("cake");
    expect(next.reasons[0]?.evidence).toEqual([]);
    expect(prior.promote.what).toBe("cake");
  });
  it.each(["Don't promote cake", "No bread left", "not this one", "Cake, actually no", "bread sold out", "केक नहीं", "केक खत्म है", "Not this one. My customers mostly come in the evening.", "price is ₹80", "50% off", "Bread?"])("asks again instead of guessing for %s", said => {
    expect(withOwnerAnswer(prior, said)).toBe(prior);
  });
});
