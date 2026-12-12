/**
 * Real pictures and real products for a shop, through Tavily search: storefront photos people posted (JustDial, Instagram,
 * YouTube, Zomato), what the shop sells (product lists and menu prices from listing pages), and more pages that name it.
 * Nothing here is generated. Personal details (owner names, emails, phone numbers) are dropped: only the shop's public
 * face is kept. Optional: without TAVILY_API_KEY nothing is fetched. Never throws.
 */

import { GENERIC_NAME_WORDS } from "./web-enrich.js";

export const TAVILY_API = "https://api.tavily.com/search";

export interface ShopPhoto { url: string; caption?: string; source: string; page?: string }
export interface MenuItem { item: string; price?: string; source: string }
export interface TavilyFind {
  photos: ShopPhoto[];
  /** The service did not answer: this is "not read", not "nothing found". Kept off the report. */
  failed?: boolean;
  menu: MenuItem[];
  /** What the shop sells, as listed on a page about it ("Gulab Jamun, Malai Laddoo, ..."). */
  products: string[];
  pages: Array<{ url: string; title: string; snippet?: string }>;
}

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const PRIVATE = /owner name|owned by|@gmail|@yahoo|email|e-mail|\b\d{10}\b|\+91|phone:/i;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** Words that must appear for a result to be about this shop. */
const keyOf = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).find((w) => w.length > 3 && !GENERIC_NAME_WORDS.has(w))
  ?? name.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** "Sambar vada (4 pieces). ₹95.24 ; Plain uttapam. ₹104.76" -> items with prices. Pure, so tested. */
export function menuFrom(text: string, source: string): MenuItem[] {
  const out: MenuItem[] = [];
  for (const m of text.matchAll(/([A-Z][A-Za-z][A-Za-z0-9 ()&'-]{2,40}?)\.?\s*₹\s?(\d[\d,]*(?:\.\d+)?)/g)) {
    const item = m[1]!.replace(/\s*\(.*?\)\s*/g, " ").trim();
    if (item.split(" ").length > 6) continue;
    out.push({ item, price: `₹${Math.round(Number(m[2]!.replace(/,/g, "")))}`, source });
  }
  return out;
}

/** "Products: Cakes, Pastries, Gulab Jamun, ..." -> the list. Pure, so tested. */
export function productsFrom(text: string): string[] {
  const m = text.match(/products?\s*(?:and services)?\s*:\s*([^\n.]{5,400})/i) ?? text.match(/specialises? in ([^.]{5,300})/i) ?? text.match(/specializes in ([^.]{5,300})/i);
  if (!m) return [];
  return m[1]!.split(/,|\band\b/).map((s) => s.trim()).filter((s) => s.length > 2 && s.length < 40 && !/^(business areas?|other)/i.test(s)).slice(0, 16);
}

/** Shape a Tavily response into photos, menu, products and pages about this shop. Pure, so tested. */
export function readTavily(json: unknown, shopName: string): TavilyFind {
  const j = json as { results?: Array<{ url?: string; title?: string; content?: string }>; images?: Array<string | { url?: string; title?: string; description?: string }> };
  const key = keyOf(shopName);
  const about = (s: string) => s.toLowerCase().includes(key);
  const photos: ShopPhoto[] = [];
  for (const im of j.images ?? []) {
    const url = typeof im === "string" ? im : im.url;
    if (!url || !/^https:\/\//.test(url)) continue;
    const caption = typeof im === "string" ? undefined : (im.description ?? undefined);
    const title = typeof im === "string" ? "" : (im.title ?? "");
    if (!about(`${caption ?? ""} ${title} ${url}`)) continue;
    photos.push({ url, ...(caption ? { caption: clip(caption, 180) } : {}), source: host(url).replace(/^(content|lookaside|i)\./, "") });
    if (photos.length >= 6) break;
  }
  const menu: MenuItem[] = [];
  const products = new Set<string>();
  const pages: TavilyFind["pages"] = [];
  for (const r of j.results ?? []) {
    if (!r.url || !r.title) continue;
    const text = r.content ?? "";
    if (!about(`${r.title} ${text} ${r.url}`)) continue;
    for (const p of productsFrom(text)) products.add(p);
    for (const m of menuFrom(text, host(r.url))) if (menu.length < 10 && !menu.some((x) => x.item === m.item)) menu.push(m);
    if (PRIVATE.test(text)) continue; // a page that lists people's contact details is not shown, even as a link
    pages.push({ url: r.url, title: clip(r.title, 110), ...(text ? { snippet: clip(text.replace(/\s+/g, " "), 200) } : {}) });
  }
  return { photos, menu, products: [...products], pages: pages.slice(0, 8) };
}

export async function tavilyShop(o: { key?: string; shopName: string; area?: string; fetchImpl?: typeof fetch; signal?: AbortSignal; timeoutMs?: number }): Promise<TavilyFind | undefined> {
  if (!o.key) return undefined;
  const f = o.fetchImpl ?? fetch;
  const signal = o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(o.timeoutMs ?? 12_000)]) : AbortSignal.timeout(o.timeoutMs ?? 12_000);
  try {
    const res = await f(TAVILY_API, {
      method: "POST",
      headers: { authorization: `Bearer ${o.key}`, "content-type": "application/json" },
      body: JSON.stringify({ query: `${o.shopName}${o.area ? ` ${o.area}` : ""}`, max_results: 8, include_images: true, include_image_descriptions: true, country: "india", search_depth: "basic" }),
      signal,
    });
    if (!res.ok) return { photos: [], menu: [], products: [], pages: [], failed: true };
    const found = readTavily(await res.json(), o.shopName);
    return found.photos.length || found.menu.length || found.products.length || found.pages.length ? found : undefined;
  } catch {
    return { photos: [], menu: [], products: [], pages: [], failed: true };
  }
}
