import { describe, expect, it } from "vitest";
import { areaFromAddress, mergeHere, metresBetween, osmShops, shopsHere } from "../src/here.js";

const at = { lat: 28.3670, lng: 79.4304 };

describe("shops here (GPS)", () => {
  it("measures metres between two points", () => {
    expect(Math.round(metresBetween(at, { lat: 28.3679, lng: 79.4304 }))).toBe(100);
  });
  it("names the area from an address", () => {
    expect(areaFromAddress({ suburb: "Civil Lines", city: "Bareilly", state: "Uttar Pradesh" })).toBe("Civil Lines, Bareilly");
    expect(areaFromAddress({ village: "Bhojipura" })).toBe("Bhojipura");
    expect(areaFromAddress(undefined)).toBeUndefined();
  });
  it("reads named OSM shops, using a way's centre, and skips unnamed ones", () => {
    const shops = osmShops([
      { lat: 28.3671, lon: 79.4304, tags: { name: "Gupta Kirana", shop: "convenience" } },
      { center: { lat: 28.3675, lon: 79.4304 }, tags: { name: "Mishra Mithai", shop: "confectionery", "addr:street": "Station Road" } },
      { lat: 28.3672, lon: 79.4304, tags: { shop: "bakery" } },
    ], at);
    expect(shops.map((s) => s.title)).toEqual(["Gupta Kirana", "Mishra Mithai"]);
    expect(shops[1]).toMatchObject({ category: "confectionery", address: "Station Road", source: "OpenStreetMap" });
  });
  it("prefers the Google row for a shop on both lists, nearest first", () => {
    const g = [{ title: "Mishra Mithai", lat: 0, lng: 0, distanceM: 40, source: "Google Maps" as const, mapsUrl: "https://maps.google.com/?cid=1" }];
    const o = [
      { title: "mishra  mithai", lat: 0, lng: 0, distanceM: 38, source: "OpenStreetMap" as const },
      { title: "Gupta Kirana", lat: 0, lng: 0, distanceM: 12, source: "OpenStreetMap" as const },
    ];
    expect(mergeHere(g, o).map((s) => `${s.title}/${s.source}`)).toEqual(["Gupta Kirana/OpenStreetMap", "Mishra Mithai/Google Maps"]);
  });
  it("keeps only Google places within 500 m, and never calls OSM offline", async () => {
    let fetched = 0;
    const r = await shopsHere({
      ...at,
      fetchImpl: (async () => { fetched++; throw new Error("offline"); }) as typeof fetch,
      tools: {
        mapsSearch: async () => ({ costMicro: 0, places: [
          { title: "Near", lat: 28.3672, lng: 79.4305, placeId: "p1" },
          { title: "Far", lat: 28.40, lng: 79.43 },
          { title: "No point" },
        ] }),
      } as never,
    });
    expect(fetched).toBe(0);
    expect(r.shops.map((s) => s.title)).toEqual(["Near"]);
    expect(r.shops[0]!.mapsUrl).toContain("query_place_id=p1");
  });
});
