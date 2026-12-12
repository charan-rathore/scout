import { describe, expect, it } from "vitest";
import { latinOf, nameMatches, sameWord } from "../src/profile.js";

describe("nameMatches, as owners really type", () => {
  it("forgives plurals and one typo", () => {
    expect(nameMatches("ajanta sweet", "Ajanta Sweets")).toBe(true);
    expect(nameMatches("Karachi Bakry", "Karachi Bakery - Banjara Hills")).toBe(true);
    expect(nameMatches("Haldirams", "Haldiram's")).toBe(true);
  });
  it("matches a Hindi name against the English listing", () => {
    expect(latinOf("अजंता")).toBe("ajanta");
    expect(nameMatches("अजंता स्वीट्स", "Ajanta Sweets")).toBe(true);
  });
  it("still refuses a different shop", () => {
    expect(nameMatches("Ajanta Sweets", "Anand Sweets")).toBe(false);
    expect(nameMatches("Sharma Kirana", "Verma General Store")).toBe(false);
    expect(nameMatches("Karachi Bakery", "Kanha Bakers")).toBe(false);
  });
  it("short words must match exactly", () => {
    expect(sameWord("tea", "the")).toBe(false);
    expect(sameWord("sweet", "sweets")).toBe(true);
  });
});

import { findListing } from "../src/profile.js";
describe("findListing picks the branch the link points at", () => {
  it("takes the nearest same-name listing", async () => {
    const places = [
      { title: "Karachi Bakery & Cafe - Himayat Nagar", lat: 17.401, lng: 78.488 },
      { title: "Karachi Bakery - Banjara Hills", lat: 17.4125, lng: 78.4480 },
    ];
    const tools = { mapsSearch: async () => ({ places, costMicro: 0 }) } as never;
    const { place } = await findListing(tools, { kind: "maps", url: "x", short: false, name: "Karachi Bakery", at: { lat: 17.4126, lng: 78.4482 } });
    expect(place.title).toBe("Karachi Bakery - Banjara Hills");
  });
});
