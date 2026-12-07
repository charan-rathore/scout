import { describe, expect, it } from "vitest";
import { buildOffer, emptyOffer, offerShareLink, paise } from "../src/lib/price-offer";
const now = Date.parse("2026-12-08T08:00:00Z");
const valid = { ...emptyOffer, product: "Paneer 500 g", price: "190", cost: "175", stock: "10", until: "2026-12-08T12:00:00Z", comparisonPrice: "202", comparisonSource: "Other app", comparisonArea: "HSR", checkedAt: "2026-12-08T07:00:00Z", samePack: true };
describe("price offer", () => {
  it("uses integer paise and rejects invalid numbers", () => {
    expect(paise("190.12")).toBe(19012); expect(paise("1e3")).toBeNull(); expect(paise("-1")).toBeNull(); expect(paise("1.001")).toBeNull();
  });
  it("shows a ₹12 item-price gap and not a total basket claim", () => {
    const r = buildOffer(valid, now, "en-IN");
    expect(r.savings).toBe(1200); expect(r.contribution).toBe(1500); expect(r.message).toContain("Delivery and other fees excluded");
    expect(new URL(offerShareLink(r.message!)).searchParams.get("text")).toBe(r.message);
  });
  it("omits stale, future, unconfirmed, cheaper or missing comparisons", () => {
    for (const patch of [{ checkedAt: "2026-12-06T07:00:00Z" }, { checkedAt: "2026-12-08T09:00:00Z" }, { samePack: false }, { comparisonPrice: "189" }, { comparisonArea: "" }]) {
      const r = buildOffer({ ...valid, ...patch }, now, "en-IN");
      expect(r.savings).toBeNull(); expect(r.message).not.toContain("Other app");
    }
  });
  it("rejects loss-making, expired and out-of-stock offers", () => {
    for (const patch of [{ cost: "191" }, { stock: "0" }, { until: "2026-12-07T12:00:00Z" }]) expect(buildOffer({ ...valid, ...patch }, now, "hi-IN").error).toBeTruthy();
  });
});
