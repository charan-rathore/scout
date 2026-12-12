import { describe, expect, it } from "vitest";
import { sameShop, streetQuery } from "./setup-street";

const address = "Chandni Chowk Rd, Old Delhi, 110006";
const shop = (mapsUrl?: string, at = address) => ({ shop: { title: "Haldiram's", address: at, ...(mapsUrl ? { mapsUrl } : {}) } });

describe("streetQuery", () => {
  it("asks by name and address, or city when that is all there is", () => {
    expect(streetQuery({ name: "Haldiram's", location: { address } })).toBe(`Haldiram's, ${address}`);
    expect(streetQuery({ name: "Haldiram's", location: { city: "Delhi" } })).toBe("Haldiram's, Delhi");
  });

  it("asks nothing for a bare name, which could be any branch", () => {
    expect(streetQuery({ name: "Haldiram's" })).toBeUndefined();
  });
});

describe("sameShop", () => {
  const profile = { name: "Haldiram's", mapsUrl: "https://www.google.com/maps/place/?q=place_id:ChIJaaa", location: { address } };

  it("trusts the place ID across the two link shapes", () => {
    expect(sameShop(shop("https://www.google.com/maps/search/?api=1&query=x&query_place_id=ChIJaaa", "elsewhere"), profile)).toBe(true);
    expect(sameShop(shop("https://www.google.com/maps/search/?api=1&query=x&query_place_id=ChIJbbb"), profile)).toBe(false);
  });

  it("falls back to the address only when a side has no ID", () => {
    expect(sameShop(shop("https://maps.google.com/?cid=1", "Chandni Chowk Rd., Old Delhi 110006"), profile)).toBe(true);
    expect(sameShop(shop(undefined, "Connaught Place, New Delhi"), profile)).toBe(false);
    expect(sameShop(shop(undefined, ""), { name: "Haldiram's", location: {} })).toBe(false);
  });

  it("tells two listings at one address apart by their CIDs", () => {
    const owner = { name: "Haldiram's", mapsUrl: "https://maps.google.com/?cid=1", location: { address } };
    expect(sameShop(shop("https://maps.google.com/?cid=2"), owner)).toBe(false);
    expect(sameShop(shop("https://maps.google.com/?cid=1", "elsewhere"), owner)).toBe(true);
  });

  it("does not take a neighbour in the same building for the shop when no ID can be compared", () => {
    const owner = { name: "Haldiram's Sweets", location: { address } };
    expect(sameShop(shop(), owner)).toBe(true);
    expect(sameShop(shop(), { name: "Giani's", location: { address } })).toBe(false);
  });
});
