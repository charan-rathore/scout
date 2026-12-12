import { describe, expect, it } from "vitest";
import { journeyAt } from "./Journey";

describe("journeyAt", () => {
  it("starts at the shop, and comes back there after an error", () => {
    expect(journeyAt({ kind: "idle", foundShop: false })).toBe("shop");
    expect(journeyAt({ kind: "error", foundShop: false })).toBe("shop");
  });
  it("is finding the shop, then reading the street once it is found", () => {
    expect(journeyAt({ kind: "loading", foundShop: false })).toBe("found");
    expect(journeyAt({ kind: "loading", foundShop: true })).toBe("street");
  });
  it("lands on this week's move when the answer is in", () => {
    expect(journeyAt({ kind: "done", foundShop: true })).toBe("move");
  });
});
