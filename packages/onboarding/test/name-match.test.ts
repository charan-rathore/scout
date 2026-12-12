import { describe, expect, it } from "vitest";
import { findListing, latinOf, nameMatches, sameWord } from "../src/profile.js";
import { toPresence, readSearch } from "../src/web-enrich.js";
import { readTavily } from "../src/tavily.js";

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

describe("a shop name is matched on the word that identifies it, not on a word every page uses", () => {
  it("does not match every page containing 'new' to 'New Krishna Store'", () => {
    const results = readSearch({
      data: {
        web: [
          { url: "https://recipes.example/new-dosa-recipe", title: "New dosa recipe", description: "A new dosa recipe for breakfast" },
          { url: "https://news.example/city-news", title: "City news", description: "New road opens in Bengaluru" },
          { url: "https://zomato.com/bangalore/new-shop", title: "Brand new place", description: "new" },
        ],
      },
    });
    expect(toPresence(results, "New Krishna Store").mentions).toEqual([]);
  });

  it("still matches a page that names the shop", () => {
    const results = readSearch({
      data: { web: [{ url: "https://justdial.com/krishna-store", title: "Krishna Store, Indiranagar", description: "Kirana" }] },
    });
    expect(toPresence(results, "New Krishna Store").mentions.map((m) => m.url)).toEqual(["https://justdial.com/krishna-store"]);
  });

  it("matches a page about the spice for 'Masala & Co. Café' only when the name's other words are there too", () => {
    const spice = readSearch({ data: { web: [{ url: "https://blog.example/masala-dosa", title: "Masala dosa", description: "Best masala dosa in town" }] } });
    expect(toPresence(spice, "Masala & Co. Café").mentions).toHaveLength(1);
    const generic = readSearch({ data: { web: [{ url: "https://example.com/cafe-list", title: "Best cafes", description: "A cafe in Indiranagar" }] } });
    expect(toPresence(generic, "Masala & Co. Café").mentions).toEqual([]);
  });

  it("does not attach a stranger's 'masala dosa' photo to the shop on a generic word alone", () => {
    const found = readTavily(
      { results: [], images: [{ url: "https://images.example/cafe.jpg", title: "A cafe", description: "A cafe in town" }] },
      "Masala & Co. Café",
    );
    expect(found.photos).toEqual([]);
  });

  it("still attaches a photo whose caption names the shop", () => {
    const found = readTavily(
      { results: [], images: [{ url: "https://images.example/masala.jpg", title: "Masala & Co. Cafe, Indiranagar", description: "Masala & Co. Cafe storefront" }] },
      "Masala & Co. Café",
    );
    expect(found.photos).toHaveLength(1);
  });
});
