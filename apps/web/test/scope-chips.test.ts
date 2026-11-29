import { describe, expect, it } from "vitest";
import { scopeChips } from "../src/lib/scope-chips";

const base = { category: "sunscreen", topics: [] as string[], brandOrigin: "any" as const, exclude: [] as string[] };

describe("scopeChips", () => {
  it("shows only what was actually said", () => {
    expect(scopeChips(base)).toEqual(["sunscreen"]);
  });
  it("reads a full request back in plain words, with Indian rupee grouping", () => {
    expect(scopeChips({ ...base, topics: ["white cast"], brandOrigin: "indian", priceMax: 1500, exclude: ["Lakmé"] })).toEqual(["sunscreen", "white cast", "Indian brands only", "under ₹1,500", "not Lakmé"]);
    expect(scopeChips({ ...base, priceMax: 500000 })).toContain("under ₹5,00,000");
  });
  it("describes a price range and a lower bound", () => {
    expect(scopeChips({ ...base, priceMin: 300, priceMax: 500 })).toContain("₹300 to ₹500");
    expect(scopeChips({ ...base, priceMin: 800 })).toContain("above ₹800");
  });
});
