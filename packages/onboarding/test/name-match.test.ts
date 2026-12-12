import { describe, expect, it } from "vitest";
import { toPresence, readSearch } from "../src/web-enrich.js";
import { readTavily } from "../src/tavily.js";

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
