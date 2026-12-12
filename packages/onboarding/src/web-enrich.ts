/**
 * What the open web says about a shop, through Firecrawl (search and scrape). Google Maps gives the listing; the web adds
 * what the listing leaves out: food and delivery pages (Zomato, Swiggy, JustDial, Magicpin), news and blog mentions,
 * Instagram, and the shop's own site (what it sells and how it describes itself). Every line keeps its URL.
 * Optional: without FIRECRAWL_API_KEY, nothing is fetched and the report says so. Never throws.
 */

export const FIRECRAWL_API = "https://api.firecrawl.dev";

export interface WebMention {
  title: string;
  url: string;
  snippet?: string;
  /** "zomato.com", "instagram.com"... */
  site: string;
  kind: "listing" | "social" | "news" | "own" | "other";
  /** A number the page states about the shop, read from the snippet: "6,312 followers", "90% recommend (251 reviews)". */
  stat?: string;
}
export interface WebPresence {
  mentions: WebMention[];
  /** The search service did not answer: this is "not read", not "nothing found". Kept off the report. */
  failed?: boolean;
  /** The shop's own website, read once. */
  site?: { url: string; title?: string; description?: string; excerpt?: string };
  /** Where the shop appears, by kind of site, for the chart. */
  onListings: string[];
  onSocial: string[];
  source: string;
}

const LISTING = /(zomato|swiggy|justdial|magicpin|dineout|eazydiner|tripadvisor|sulekha|indiamart|tradeindia|zepto|blinkit|bigbasket|dunzo|urbanpiper)\./i;
const SOCIAL = /(instagram|facebook|youtube|x|twitter|linkedin|threads|pinterest|wa\.me|whatsapp)\./i;
const NEWS = /(thehindu|timesofindia|indiatimes|hindustantimes|ndtv|indianexpress|deccanherald|news18|livemint|economictimes|thebetterindia|lbb|curlytales|so\.city|whatshot)\./i;
const SKIP = /(google\.|maps\.app\.goo\.gl|goo\.gl)/i;

export const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };

export function kindOfSite(url: string, ownDomain?: string): WebMention["kind"] {
  const h = hostOf(url);
  if (ownDomain && (h === ownDomain || h.endsWith(`.${ownDomain}`))) return "own";
  if (LISTING.test(`${h}.`)) return "listing";
  if (SOCIAL.test(`${h}.`) || /^(x|twitter)\.com$/.test(h)) return "social";
  if (NEWS.test(`${h}.`)) return "news";
  return "other";
}

/** Results from Firecrawl's search, v2 (`data.web`) or v1 (`data` as a list). Pure, so tested. */
export function readSearch(json: unknown): Array<{ url: string; title?: string; description?: string }> {
  const d = (json as { data?: unknown })?.data;
  const list = Array.isArray(d) ? d : Array.isArray((d as { web?: unknown })?.web) ? (d as { web: unknown[] }).web : [];
  return list.flatMap((r) => {
    const x = r as { url?: unknown; title?: unknown; description?: unknown; metadata?: { title?: unknown; description?: unknown } };
    const url = typeof x.url === "string" ? x.url : undefined;
    if (!url) return [];
    const title = typeof x.title === "string" ? x.title : typeof x.metadata?.title === "string" ? x.metadata.title : undefined;
    const description = typeof x.description === "string" ? x.description : typeof x.metadata?.description === "string" ? x.metadata.description : undefined;
    return [{ url, ...(title ? { title } : {}), ...(description ? { description } : {}) }];
  });
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** A count a result's snippet states about the shop ("6,312 followers", "90% recommend (251 reviews)"). Pure, tested. */
export function statOf(text = ""): string | undefined {
  const m = text.match(/([\d,.]+\s?[kKmM]?)\s+(followers|subscribers)/) ?? text.match(/(\d{1,3}%\s+recommend(?:\s*\([\d,]+\s+reviews\))?)/i) ?? text.match(/([\d,]+)\s+(ratings|reviews)\b/i) ?? text.match(/(\d+)\s+(outlets|branches)/i);
  return m ? m[0].replace(/\s+/g, " ").trim() : undefined;
}

/**
 * Words that say nothing about which shop a page is about. A shop called "New Krishna Store" must be matched on
 * "krishna", not on "new": otherwise every page with "new" in it becomes a page about this shop.
 */
export const GENERIC_NAME_WORDS = new Set([
  "the", "and", "new", "old", "shri", "sri", "sree", "shree", "jai", "om", "best", "super", "big", "small", "little",
  "city", "royal", "modern", "classic", "grand", "star", "popular", "famous", "hotel", "cafe", "restaurant", "general",
  "kirana", "bakery", "sweets", "sweet", "store", "shop", "mart", "point", "center", "centre", "house", "home", "foods",
  "food", "family", "daily", "fresh", "quality", "standard", "national", "international", "india", "indian",
]);

/** Group raw results into mentions of this shop. Keeps only results that name it. Pure, so tested. */
export function toPresence(results: ReturnType<typeof readSearch>, shopName: string, ownDomain?: string): Omit<WebPresence, "site" | "source"> {
  const words = shopName.toLowerCase().replace(/[^a-z0-9ऀ-ॿ ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !GENERIC_NAME_WORDS.has(w));
  const key = words[0] ?? shopName.toLowerCase().replace(/[^a-z0-9ऀ-ॿ ]/g, " ").replace(/\s+/g, " ").trim();
  const seen = new Set<string>();
  const mentions: WebMention[] = [];
  for (const r of results) {
    if (SKIP.test(r.url)) continue;
    const site = hostOf(r.url);
    if (!site || seen.has(r.url)) continue;
    const text = `${r.title ?? ""} ${r.description ?? ""} ${r.url}`.toLowerCase();
    if (!text.includes(key)) continue; // a result that never names the shop is about something else
    seen.add(r.url);
    const stat = statOf(r.description);
    mentions.push({ title: clip(r.title ?? site, 110), url: r.url, ...(r.description ? { snippet: clip(r.description, 220) } : {}), site, kind: kindOfSite(r.url, ownDomain), ...(stat ? { stat } : {}) });
    if (mentions.length >= 8) break;
  }
  const by = (k: WebMention["kind"]) => [...new Set(mentions.filter((m) => m.kind === k).map((m) => m.site))];
  return { mentions, onListings: by("listing"), onSocial: by("social") };
}

async function post(path: string, key: string, body: unknown, f: typeof fetch, signal: AbortSignal) {
  const res = await f(`${FIRECRAWL_API}${path}`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body), signal });
  if (!res.ok) throw new Error(`firecrawl ${path} ${res.status}`);
  return res.json() as Promise<unknown>;
}

/** Search the web for the shop and read its own site, in parallel, within `timeoutMs`. Undefined when nothing came back. */
export async function webPresence(o: {
  key?: string; shopName: string; area?: string; website?: string; fetchImpl?: typeof fetch; signal?: AbortSignal; timeoutMs?: number;
}): Promise<WebPresence | undefined> {
  if (!o.key) return undefined;
  const f = o.fetchImpl ?? fetch;
  const signal = o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(o.timeoutMs ?? 15_000)]) : AbortSignal.timeout(o.timeoutMs ?? 15_000);
  const ownDomain = o.website ? hostOf(o.website) : undefined;
  const query = `"${o.shopName}"${o.area ? ` ${o.area}` : ""}`;
  const [searchR, siteR] = await Promise.allSettled([
    post("/v2/search", o.key, { query, limit: 10, country: "IN" }, f, signal),
    o.website ? post("/v2/scrape", o.key, { url: o.website, formats: ["markdown"], onlyMainContent: true, timeout: 12_000 }, f, signal) : Promise.resolve(undefined),
  ]);
  const searchFailed = searchR.status === "rejected";
  const results = searchR.status === "fulfilled" ? readSearch(searchR.value) : [];
  const presence = toPresence(results, o.shopName, ownDomain);
  let site: WebPresence["site"];
  if (siteR.status === "fulfilled" && siteR.value && o.website) {
    const d = (siteR.value as { data?: { markdown?: string; metadata?: { title?: string; description?: string } } }).data;
    const excerpt = d?.markdown?.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#*_>`|-]+/g, " ").replace(/\s+/g, " ").trim();
    site = {
      url: o.website,
      ...(d?.metadata?.title ? { title: clip(d.metadata.title, 120) } : {}),
      ...(d?.metadata?.description ? { description: clip(d.metadata.description, 240) } : {}),
      ...(excerpt ? { excerpt: clip(excerpt, 360) } : {}),
    };
  }
  if (!presence.mentions.length && !site) return searchFailed ? { ...presence, source: "Firecrawl", failed: true } : undefined;
  return { ...presence, ...(site ? { site } : {}), source: "Firecrawl" };
}
