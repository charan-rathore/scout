import { describe, expect, it } from "vitest";
import { nearMe, parseNear } from "../src/near";

describe("the visitor's neighbourhood", () => {
  it("keeps four roads and names shops with a Hindi kind", () => {
    const near = parseNear([
      { type: "way", tags: { highway: "primary", name: "27th Main Road" } },
      { type: "way", tags: { highway: "secondary", name: "HSR Layout Sector 1 Outer Service Road West" } },
      { type: "way", tags: { highway: "tertiary", name: "17th Cross Road" } },
      { type: "way", tags: { highway: "tertiary", name: "17th Cross Road" } },
      { type: "node", tags: { shop: "bakery", name: "Iyengar Bakery" } },
      { type: "node", tags: { amenity: "pharmacy", name: "Apollo Pharmacy HSR Layout Sector 2" } },
      { type: "node", tags: { shop: "hardware", name: "Sri Ganesh Hardwares" } },
      { type: "node", tags: { shop: "clothes", name: "ಕನ್ನಡ ಅಂಗಡಿ" } },
    ], "Bengaluru");
    expect(near.city).toBe("Bengaluru");
    expect(near.roads).toEqual(["27th Main Road", "17th Cross Road"]);
    expect(near.shops).toEqual([
      { name: "Iyengar Bakery", kind: "bakery", hi: "बेकरी" },
      { name: "Apollo Pharmacy…", kind: "medical", hi: "दवाई" },
      { name: "Sri Ganesh Hard…", kind: "dukaan", hi: "दुकान" },
    ]);
  });

  it("falls back quietly when OpenStreetMap is down", async () => {
    const down = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await nearMe({ lat: 12.91, lng: 77.64, city: "Bengaluru", fetchImpl: down })).toEqual({ city: "Bengaluru", roads: [], shops: [] });
  });
});
