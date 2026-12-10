import { describe, expect, it } from "vitest";
import { kindOf, nearbyShops, summariseNearby } from "../src/nearby.js";

describe("shops around, from OpenStreetMap", () => {
  it("names kinds the way an owner does", () => {
    expect(kindOf({ shop: "convenience" })).toBe("kirana");
    expect(kindOf({ shop: "confectionery" })).toBe("mithai");
    expect(kindOf({ amenity: "pharmacy" })).toBe("medical");
    expect(kindOf({ amenity: "bank" })).toBeNull();
  });
  it("counts by kind, most first", () => {
    const n = summariseNearby([{ tags: { shop: "convenience" } }, { tags: { shop: "supermarket" } }, { tags: { shop: "bakery" } }, { tags: { amenity: "bank" } }], 500, 28.36, 79.43);
    expect(n.counts[0]).toEqual({ kind: "kirana", label: "Kirana & general", count: 2 });
    expect(n.total).toBe(3);
  });
  it("tries the next server when one returns a ban page or fails, and never throws", async () => {
    const seen: string[] = [];
    const f = (async (url: string) => {
      seen.push(url);
      if (url === "a") return new Response('{"error":"banned"}');
      if (url === "b") throw new Error("down");
      return new Response(JSON.stringify({ elements: [{ tags: { shop: "dairy" } }] }));
    }) as unknown as typeof fetch;
    expect((await nearbyShops({ lat: 1, lng: 1, fetchImpl: f, endpoints: ["a", "b", "c"] }))?.total).toBe(1);
    expect(seen).toEqual(["a", "b", "c"]);
    expect(await nearbyShops({ lat: 1, lng: 1, fetchImpl: (async () => { throw new Error("x"); }) as unknown as typeof fetch, endpoints: ["a"] })).toBeUndefined();
  });
});
