import { describe, expect, it } from "vitest";
import { distinctListings, localPeers, peerBenchmark, pinOf, standing } from "../src/local-peers.js";
import type { PlaceRow } from "../src/tools.js";
const shop: PlaceRow = { title: "Owner", placeId: "owner", cid: "1", category: "Café", city: "Bengaluru", address: "HSR, Karnataka 560102, India", lat: 12.91, lng: 77.64, rating: { value: 4.4, count: 10 } };
const row = (id: string, patch: Partial<PlaceRow> = {}): PlaceRow => ({ ...shop, title: id, placeId: id, cid: undefined, rating: { value: 4, count: 20 }, ...patch });
const select = (origin: PlaceRow, rows: PlaceRow[], limit = 10) => localPeers(origin, distinctListings(rows), limit);
describe("local peer cohort", () => {
  it("accepts trailing Indian PIN only, not street numbers or invalid codes", () => {
    expect(pinOf(shop.address)).toBe("560102");
    expect(pinOf("HSR, 560102 India")).toBe("560102");
    expect(pinOf("560102 Main Road, Bengaluru")).toBeUndefined();
    expect(pinOf("HSR 000001")).toBeUndefined();
    expect(pinOf("HSR 1560102")).toBeUndefined();
  });
  it("filters category, PIN, conflicting city, unknown identity, self and duplicate aliases; preserves provider rank", () => {
    const rows = [row("other", { category: "Restaurant" }), row("outside", { address: "Other, 560103" }), row("alias", { cid: "1" }), row("p", { category: "Cafe", cid: "2" }), row("dup", { cid: "2" }), row("unknown", { placeId: undefined }), row("conflict", { city: "Delhi" }), row("q", { address: "Other road, 560102" }), row("p-copy", { title: "p" })];
    const result = select(shop, rows);
    expect(result.scope).toBe("PIN 560102");
    expect(result.peers.map(p => [p.p.title, p.rank])).toEqual([["p",4],["q",8]]);
    expect(select(shop, rows, 1)).toMatchObject({ eligible: 2, peers: [{ rank: 4 }] });
  });
  it("merges transitive aliases and never counts an owner alias as a peer", () => {
    const rows = [row("a", { cid: "2" }), row("b", { cid: "3" }), row("a", { cid: "3" }), row("owner", { cid: "2" }), row("c")];
    expect(distinctListings(rows).map(r => r.rank)).toEqual([1,5]);
    expect(select(shop, rows).peers.map(r => r.p.title)).toEqual(["c"]);
    expect(select({ ...shop, placeId: undefined, cid: undefined }, rows).peers).toEqual([]);
  });
  it("uses city and straight-line distance only when PIN absent; refuses missing or invalid coordinates", () => {
    const origin = { ...shop, address: "HSR" };
    const rows = [row("near", { lat: 12.915 }), row("far", { lat: 13.0 }), row("missing", { lat: undefined }), row("invalid", { lng: Infinity }), row("wrong-city", { city: "Delhi" }), row("unknown-city", { city: undefined })];
    expect(select(origin, rows).peers.map(p => p.p.title)).toEqual(["near"]);
    expect(select({ ...origin, lat: undefined }, rows).peers).toEqual([]);
    expect(select({ ...origin, city: undefined }, rows).peers).toEqual([]);
    expect(select({ ...shop, category: undefined }, rows).peers).toEqual([]);
  });
  it("does not conflate Indic category labels when normalizing accents", () => {
    expect(select({ ...shop, category: "मिठाई" }, [row("different", { category: "मठाई" }), row("same", { category: "मिठाई" })]).peers.map(r => r.p.title)).toEqual(["same"]);
  });
  it("requires a minimum measured sample; distinguishes zero and unknown; uses median, not outlier", () => {
    expect(peerBenchmark([row("a"), row("b")]).reviewMedian).toBeUndefined();
    const stats = peerBenchmark([row("a", { rating: { count: 0, value: 0 } }), row("b", { rating: { count: 20, value: 4 } }), row("c", { rating: { count: 30, value: 4.5 } }), row("d", { rating: { count: 10000, value: 5 } }), row("missing", { rating: undefined })]);
    expect(stats).toEqual({ countCoverage: 4, ratingCoverage: 3, reviewMedian: 25, ratingMedian: 4.5 });
    expect(peerBenchmark([row("a"), row("b"), row("c")]).reviewMedian).toBe(20);
  });
  it("accepts a spaced PIN (411 001) as the same PIN", () => {
    expect(pinOf("Camp, Pune 411 001, India")).toBe("411001");
    expect(pinOf("Camp, Pune 411001")).toBe("411001");
    expect(pinOf("Camp 41 1001 Road")).toBeUndefined();
  });
  it("widens to related category labels only when the exact label gives fewer than 3 peers, and says so", () => {
    const sweets = { ...shop, category: "Sweet shop" };
    const labels = ["Sweet shop", "Sweets shop", "Mithai shop", "Confectionery", "Sweet shop", "Dessert shop", "Restaurant"];
    const rows = labels.map((c, i) => row("s" + i, { category: c, address: "x" + i + ", Bengaluru 560102" }));
    const r = select(sweets, rows);
    expect(r.categoryMatch).toBe("related");
    expect(r.peers.map(p => p.p.category)).toEqual(["Sweet shop", "Sweets shop", "Mithai shop", "Confectionery", "Sweet shop"]);
    // enough exact peers: stay exact, do not mix in related labels
    const exact = select(sweets, [...rows, row("e1", { category: "Sweet shop", address: "e1, 560102" }), row("e2", { category: "Sweet shop", address: "e2, 560102" })]);
    expect(exact.categoryMatch).toBe("exact");
    expect(exact.peers.every(p => p.p.category === "Sweet shop")).toBe(true);
    // unrelated types never count as related
    expect(select({ ...sweets, category: "Sweet shop" }, [row("r1", { category: "Restaurant" }), row("r2", { category: "Pharmacy" })]).peers).toEqual([]);
  });
  it("uses additional categories to relate listings, and dedupes related peers by name and address", () => {
    const k = { ...shop, category: "Kirana store" };
    const rows = [row("g1", { category: "Grocery store", address: "a, 560102" }), row("g2", { category: "Provision store", address: "b, 560102" }), row("g3", { category: "Shop", additionalCategories: ["General store"], address: "c, 560102" }), row("g3", { category: "Grocery store", placeId: "g3b", address: "c, 560102" })];
    const r = select(k, rows);
    expect(r.categoryMatch).toBe("related");
    expect(r.peers.map(p => p.p.title)).toEqual(["g1", "g2", "g3"]);
  });
});

describe("standing among peers", () => {
  it("counts only strictly beaten peers and the reviews needed to reach the median", () => {
    expect(standing(25, [10, 20, 30, 40, 50])).toEqual({ beats: 2, of: 5, toMedian: 5 });
    expect(standing(30, [10, 30, 30, 40, 50])).toEqual({ beats: 1, of: 5, toMedian: 0 });
    expect(standing(100, [10, 20, 30])).toEqual({ beats: 3, of: 3, toMedian: 0 });
  });
  it("refuses a verdict on too few or invalid peers instead of treating them as zero", () => {
    expect(standing(25, [10, 20])).toBeUndefined();
    expect(standing(25, [10, 20, -1, NaN])).toBeUndefined();
    expect(standing(-1, [1, 2, 3])).toBeUndefined();
  });
});
