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
