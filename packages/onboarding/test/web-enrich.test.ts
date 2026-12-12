import { describe, expect, it } from "vitest";
import { kindOfSite, readSearch, statOf, toPresence, webPresence } from "../src/web-enrich.js";

// The real Firecrawl v2 search response for "Ajanta Sweets" Shyam Ganj, Bareilly (11 Dec 2026), trimmed.
const AJANTA = { success: true, data: { web: [
  { url: "https://ajantasweets.com/", title: "Ajanta Sweets N' Bakes: Best Sweet Shop in Bareilly", description: "Bareilly's favourite, built on 40+ years of purity and consistency." },
  { url: "https://www.justdial.com/Bareilly/Ajanta-Sweets-Namkeen-Near-Police-Chowki-Shyam-Ganj/9999PMULDELSTD98546_BZDET", title: "Ajanta Sweets & Namkeen in Shyam Ganj,Bareilly - Order Food Online", description: "Ajanta Sweets & Namkeen in Shyam Ganj, Bareilly is located Near Police Chowki." },
  { url: "https://www.swiggy.com/city/bareilly/ajanta-rampur-garden-shyamganj-rest555827", title: "Order from Ajanta online in Bareilly", description: "ShyamGanj Bareilly, Civil Lines, Bareilly UP 243006." },
  { url: "https://www.instagram.com/ajantasweetsbly/?hl=en", title: "Ajanta Sweets n' Bakes (@ajantasweetsbly)", description: "Ajanta Sweets n' Bakes. 1,215 posts. 6,312 followers. 969 following." },
  { url: "https://www.zomato.com/bareilly/ajanta-sweets-and-bakes-rampur-garden/order", title: "Ajanta Sweets And Bakes, Rampur Garden order online", description: "Aloo Tikki Burger. ₹76.19" },
  { url: "https://www.facebook.com/ajantasweetsbly/", title: "Ajanta Sweets | Bareilly", description: "Ajanta Sweets ; 90% recommend (251 reviews) ; $$ ; Closed now" },
  { url: "https://www.google.com/maps/place/Ajanta", title: "Ajanta Sweets - Google Maps" },
  { url: "https://example.com/unrelated", title: "Best laddoo recipes", description: "No shop here." },
] } };

describe("what the web says about a shop (Firecrawl)", () => {
  it("reads v2 and v1 search shapes", () => {
    expect(readSearch(AJANTA)).toHaveLength(8);
    expect(readSearch({ data: [{ url: "https://a.in", title: "A" }] })).toEqual([{ url: "https://a.in", title: "A" }]);
    expect(readSearch({ nope: 1 })).toEqual([]);
  });
  it("keeps pages that name the shop, sorts them by kind and pulls out stated counts", () => {
    const p = toPresence(readSearch(AJANTA), "Ajanta Sweets", "ajantasweets.com");
    expect(p.mentions.map((m) => m.site)).toEqual(["ajantasweets.com", "justdial.com", "swiggy.com", "instagram.com", "zomato.com", "facebook.com"]);
    expect(p.mentions[0]!.kind).toBe("own");
    expect(p.onListings).toEqual(["justdial.com", "swiggy.com", "zomato.com"]);
    expect(p.onSocial).toEqual(["instagram.com", "facebook.com"]);
    expect(p.mentions.find((m) => m.site === "instagram.com")!.stat).toBe("6,312 followers");
    expect(p.mentions.find((m) => m.site === "facebook.com")!.stat).toBe("90% recommend (251 reviews)");
  });
  it("classifies sites and counts", () => {
    expect(kindOfSite("https://www.thehindu.com/x")).toBe("news");
    expect(kindOfSite("https://x.com/shop")).toBe("social");
    expect(statOf("22 outlets in U.P")).toBe("22 outlets");
  });
  it("calls Firecrawl with the key, and without one fetches nothing", async () => {
    expect(await webPresence({ shopName: "Ajanta Sweets" })).toBeUndefined();
    const calls: string[] = [];
    const f = (async (url: string, init: RequestInit) => {
      calls.push(`${url} ${(init.headers as Record<string, string>).authorization}`);
      return new Response(JSON.stringify(url.endsWith("/v2/search") ? AJANTA : { success: true, data: { markdown: "# Ajanta\\nFresh mithai since 1980. ![x](y.png)", metadata: { title: "Ajanta Sweets N' Bakes", description: "40+ years" } } }));
    }) as typeof fetch;
    const w = await webPresence({ key: "fc-test", shopName: "Ajanta Sweets", area: "Shyam Ganj, Bareilly", website: "https://ajantasweets.com/", fetchImpl: f });
    expect(calls).toEqual(["https://api.firecrawl.dev/v2/search Bearer fc-test", "https://api.firecrawl.dev/v2/scrape Bearer fc-test"]);
    expect(w?.site?.title).toBe("Ajanta Sweets N' Bakes");
    expect(w?.site?.excerpt).toContain("Fresh mithai since 1980.");
    expect(w?.site?.excerpt).not.toContain("![");
    expect(w?.mentions.length).toBe(6);
  });
  it("never throws when Firecrawl fails, and says the web was not read rather than that nothing was found", async () => {
    const f = (async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
    expect(await webPresence({ key: "k", shopName: "Ajanta Sweets", fetchImpl: f })).toMatchObject({ mentions: [], failed: true });
  });
});
