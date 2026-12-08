import { describe, expect, it } from "vitest";
import { distinctListings, localPeers, peerBenchmark, pinOf } from "../src/local-peers.js";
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
});
