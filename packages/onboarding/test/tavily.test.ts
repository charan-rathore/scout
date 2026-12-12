import { describe, expect, it } from "vitest";
import { menuFrom, productsFrom, readTavily, tavilyShop } from "../src/tavily.js";
import { mergeWeb } from "../src/street.js";

// The real Tavily response for "Ajanta Sweets Shyam Ganj Bareilly" (11 Dec 2026), trimmed.
const AJANTA = {
  images: [
    { url: "https://content.jdmagicbox.com/comp/bareilly/46/ajanta-sweets-and-namkeen-shyamganj-bareilly-bakeries-0.jpg", title: "Ajanta Sweets & Namkeen in Shyam Ganj,Bareilly - Justdial", description: "The storefront of Ajanta Sweets, a dessert shop in Shyam Ganj, Bareilly, is adorned with red neon hearts and hanging lights." },
    { url: "https://i.ytimg.com/vi/1aCggGhJEbM/maxresdefault.jpg", title: "Ajanta Sweets, Bareilly// Main outlet", description: "A man stands proudly in front of Ajanta Sweets & Bakes in Shyam Ganj, Bareilly, holding a plate of dessert." },
    { url: "https://example.com/other.jpg", title: "Some other shop", description: "A bakery in Delhi." },
  ],
  results: [
    { url: "https://wefru.com/contact/x", title: "Contact AJANTA SWEETS", content: "CONTACT Info · SHAYAM GANJ, BAREILLY · ajan****@gmail.com · Owner Name : Amit Ahuja Owned By : AJANTA SWEETS" },
    { url: "https://tavily.com/knowledge/company/RaTZzqR7YvEi", title: "Ajanta Sweets - India", content: "Ajanta Sweets is a company that specializes in sweets, cakes, pastries.\n## Products and services\nProducts: Cakes, Pastries, Gulab Jamun, Malai Laddoo, Badam Berfi, Besan Laddoo" },
    { url: "https://www.zomato.com/bareilly/ajanta-sweets-n-bakes-gulab-nagar/order", title: "Ajanta Sweets N Bakes, Gulab Nagar order online", content: "Ajanta Sweets N Bakes ; Sambar vada (4 pieces). ₹95.24 ; Plain uttapam. ₹104.76 ; Veg uttapam. ₹123.80" },
  ],
};

describe("real photos and products for a shop (Tavily)", () => {
  it("keeps photos of this shop with their captions and drops unrelated ones", () => {
    const t = readTavily(AJANTA, "Ajanta Sweets");
    expect(t.photos.map((p) => p.source)).toEqual(["jdmagicbox.com", "ytimg.com"]);
    expect(t.photos[0]!.caption).toContain("red neon hearts");
  });
  it("reads products and menu prices", () => {
    const t = readTavily(AJANTA, "Ajanta Sweets");
    expect(t.products).toEqual(expect.arrayContaining(["Gulab Jamun", "Malai Laddoo", "Badam Berfi"]));
    expect(t.menu).toEqual(expect.arrayContaining([{ item: "Sambar vada", price: "₹95", source: "zomato.com" }, { item: "Plain uttapam", price: "₹105", source: "zomato.com" }]));
    expect(productsFrom("We sell sweets.")).toEqual([]);
    expect(menuFrom("no prices here", "x")).toEqual([]);
  });
  it("never shows a page that lists people's contact details", () => {
    const t = readTavily(AJANTA, "Ajanta Sweets");
    expect(t.pages.some((p) => p.url.includes("wefru"))).toBe(false);
    expect(JSON.stringify(t)).not.toContain("Amit");
    expect(JSON.stringify(t)).not.toContain("gmail");
  });
  it("sends the key and the shop, and never throws", async () => {
    let body = "";
    const f = (async (_u: string, init: RequestInit) => { body = String(init.body); return new Response(JSON.stringify(AJANTA)); }) as unknown as typeof fetch;
    const t = await tavilyShop({ key: "tvly-test", shopName: "Ajanta Sweets", area: "Shyam Ganj, Bareilly", fetchImpl: f });
    expect(JSON.parse(body)).toMatchObject({ query: "Ajanta Sweets Shyam Ganj, Bareilly", include_images: true });
    expect(t?.photos.length).toBe(2);
    expect(await tavilyShop({ shopName: "x" })).toBeUndefined(); // no key: not read, and nothing to report
    expect(await tavilyShop({ key: "k", shopName: "x", fetchImpl: (async () => new Response("", { status: 500 })) as unknown as typeof fetch })).toMatchObject({ failed: true });
  });
  it("merges with Firecrawl into one block naming both sources", () => {
    const w = mergeWeb({ mentions: [{ title: "Insta", url: "https://instagram.com/a", site: "instagram.com", kind: "social" }], onListings: [], onSocial: ["instagram.com"], source: "Firecrawl" }, readTavily(AJANTA, "Ajanta Sweets"));
    expect(w?.source).toBe("Firecrawl + Tavily");
    expect(w?.photos?.length).toBe(2);
    expect(w?.mentions.map((m) => m.site)).toEqual(["instagram.com", "tavily.com", "zomato.com"]);
  });
});
