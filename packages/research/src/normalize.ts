import { createHash } from "node:crypto";
import { Evidence, type ClaimType, type ExecutionMode, type TaskKind } from "@scout/contracts";

/**
 * Brand origin lookup. Deliberately a small, reviewable table: an unknown brand
 * stays "unknown" (→ needs_check), it is never guessed by a model.
 * Sources for each entry should be added to docs/architecture/decisions.md when it grows.
 */
const INDIAN = [
  "minimalist", "dot & key", "dot and key", "re'equil", "reequil", "foxtale", "deconstruct", "lakmé", "lakme",
  "mamaearth", "the derma co", "plum", "aqualogica", "himalaya", "biotique", "lotus herbals", "sugar cosmetics",
  "mcaffeine", "pilgrim", "dr. sheth's", "dr sheth's", "fixderma", "suncros", "brinton", "conscious chemist",
];
const INTERNATIONAL = [
  "neutrogena", "la roche-posay", "nivea", "bioderma", "cetaphil", "garnier", "l'oréal", "loreal", "olay",
  "the ordinary", "beauty of joseon", "cerave", "isntree", "eucerin", "avène", "avene",
];

type Origin = "indian" | "international" | "unknown";
const ORIGINS = new Set<Origin>(["indian", "international", "unknown"]);
/** A recorded row may carry an explicit origin (synthetic fixtures do); otherwise use the table. */
const originFrom = (row: Record<string, unknown>, brand: string): Origin =>
  typeof row.brandOrigin === "string" && ORIGINS.has(row.brandOrigin as Origin) ? (row.brandOrigin as Origin) : brandOriginOf(brand);

export function brandOriginOf(name?: string): Origin {
  if (!name) return "unknown";
  const n = name.toLowerCase();
  if (INDIAN.some((b) => n.includes(b))) return "indian";
  if (INTERNATIONAL.some((b) => n.includes(b))) return "international";
  return "unknown";
}

/** "₹349", "Rs. 1,299.00", "349" → 349. Only INR-looking values parse; "$9.99" does not. */
export function parseInr(v: unknown): number | undefined {
  if (typeof v === "number") return v > 0 ? v : undefined;
  if (typeof v !== "string") return undefined;
  if (/[$€£]/.test(v)) return undefined;
  const m = v.replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}

export const contentHash = (provider: string, url: string, title: string) =>
  createHash("sha256").update(`${provider}\n${url}\n${title.trim().toLowerCase()}`).digest("hex");

export interface EvidenceDraft {
  taskKind: TaskKind;
  claimType: ClaimType;
  title: string;
  snippet?: string;
  url: string;
  attributes?: Evidence["attributes"];
  provider: string;
  endpoint: string;
  callId?: string;
  mode: ExecutionMode;
  retrievedAt: string;
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/**
 * A topic counts only as a whole word or phrase: "tea" is not in "steam", "oil" is not in "boil", "spf" is not in "spfx".
 * A plain plural (s, es) still matches. Whitespace is collapsed and case ignored; letters and digits in any script (Hindi, Tamil) bound a word.
 */
export function mentionsTopic(text: string, topic: string): boolean {
  const t = topic.toLowerCase().replace(/\s+/g, " ").trim();
  if (!t) return false;
  const hay = text.toLowerCase().replace(/\s+/g, " ");
  for (let i = hay.indexOf(t); i !== -1; i = hay.indexOf(t, i + 1)) {
    const before = hay.slice(0, i).match(/[\p{L}\p{N}\p{M}]$/u);
    const rest = hay.slice(i + t.length).replace(/^(?:e?s)(?![\p{L}\p{N}\p{M}])/u, "");
    const after = rest.match(/^[\p{L}\p{N}\p{M}]/u);
    if (!before && !after) return true;
  }
  return false;
}

export function makeEvidence(d: EvidenceDraft, topics: string[] = []): Evidence | null {
  let url: URL;
  try {
    url = new URL(d.url);
  } catch {
    return null; // no verifiable source, no evidence
  }
  const text = `${d.title} ${d.snippet ?? ""}`.toLowerCase();
  const matched = topics.filter((t) => mentionsTopic(text, t));
  const hash = contentHash(d.provider, url.toString(), d.title);
  return Evidence.parse({
    id: `ev_${hash.slice(0, 20)}`,
    taskKind: d.taskKind,
    claimType: d.claimType,
    title: clip(d.title.trim() || "(untitled)", 300),
    snippet: clip((d.snippet ?? "").replace(/\s+/g, " ").trim(), 1200),
    url: url.toString(),
    attributes: { ...(d.attributes ?? {}), ...(matched.length ? { matchedTopics: matched } : {}) },
    provenance: { provider: d.provider, endpoint: d.endpoint, callId: d.callId, retrievedAt: d.retrievedAt, mode: d.mode },
    contentHash: hash,
  });
}

/** Find the first array of objects anywhere in a provider body (relays wrap bodies differently). */
export function findRows(body: unknown, keys: string[]): Record<string, unknown>[] {
  const seen = new Set<unknown>();
  const walk = (v: unknown, depth: number): Record<string, unknown>[] | null => {
    if (!v || typeof v !== "object" || seen.has(v) || depth > 5) return null;
    seen.add(v);
    if (Array.isArray(v)) {
      const objs = v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x));
      if (objs.length && objs.some((o) => keys.some((k) => k in o))) return objs;
      return null;
    }
    for (const val of Object.values(v as Record<string, unknown>)) {
      const r = walk(val, depth + 1);
      if (r) return r;
    }
    return null;
  };
  return walk(body, 0) ?? [];
}

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const epochIso = (v: unknown) => (typeof v === "number" && v > 1e9 ? new Date(v * 1000).toISOString() : str(v) || undefined);

type Ctx = Omit<EvidenceDraft, "taskKind" | "claimType" | "title" | "url" | "snippet" | "attributes">;

/** Meta Ad Library rows (AnyAPI / ScrapeCreators shapes). An ad existing is an observation, not proof it works. */
export function normaliseAds(body: unknown, ctx: Ctx, topics: string[]): Evidence[] {
  const ads = findRows(body, ["pageName", "page_name", "ad_archive_id", "sourceUrl"])
    .map((r) => {
      const snap = (r.snapshot ?? {}) as Record<string, unknown>;
      const brand = str(r.pageName ?? r.page_name ?? snap.page_name);
      const id = str(r.id ?? r.ad_archive_id ?? r.adArchiveID);
      const url = str(r.sourceUrl) || (id ? `https://www.facebook.com/ads/library/?id=${id}` : "");
      const body = str(r.text ?? (snap.body as Record<string, unknown> | undefined)?.text ?? r.ad_creative_bodies);
      return makeEvidence(
        {
          ...ctx,
          taskKind: "comparable_ads",
          claimType: "observation",
          title: `${brand || "Advertiser"}: ${str(r.title) || body.slice(0, 80) || "ad"}`,
          snippet: body,
          url,
          attributes: {
            brand: brand || undefined,
            brandOrigin: originFrom(r, brand),
            platform: Array.isArray(r.platforms) && r.platforms[0] ? titleCase(String(r.platforms[0])) : "Meta",
            startedAt: epochIso(r.startDate ?? r.start_date),
          },
        },
        topics,
      );
    })
    .filter((e): e is Evidence => !!e);
  return collapseVariants(ads);
}

/**
 * Advertisers run the same creative as many ads (one real capture: 17 of 30 results were Dot & Key repeats). Counting each
 * as a separate ad inflates every pattern and clutters the board, so identical copy from one advertiser becomes one card
 * that says how many variants it stands for. Ads with no copy are never merged (nothing says they are the same).
 */
export function collapseVariants(ads: Evidence[]): Evidence[] {
  const key = (e: Evidence) => {
    const copy = e.snippet.toLowerCase().replace(/\s+/g, " ").trim();
    return copy.length < 20 ? null : `${(e.attributes.brand ?? "").toLowerCase()}|${copy.slice(0, 300)}`;
  };
  const groups = new Map<string, Evidence[]>();
  const order: Array<Evidence | string> = [];
  for (const e of ads) {
    const k = key(e);
    if (k === null) {
      order.push(e);
      continue;
    }
    const g = groups.get(k);
    if (g) g.push(e);
    else {
      groups.set(k, [e]);
      order.push(k);
    }
  }
  return order.map((o) => {
    if (typeof o !== "string") return o;
    const [first, ...rest] = groups.get(o)!;
    return rest.length ? { ...first!, attributes: { ...first!.attributes, variants: rest.length + 1 } } : first!;
  });
}

/** Reddit posts: what consumers said. Anecdotes, never facts about the product. */
export function normaliseDiscussions(body: unknown, ctx: Ctx, topics: string[]): Evidence[] {
  return findRows(body, ["permalink", "subreddit", "selftext"])
    .map((r) => {
      const permalink = str(r.permalink);
      // Real Reddit permalinks start with /r/; anything else keeps its own URL (or is dropped).
      const url = permalink.startsWith("/r/") ? `https://www.reddit.com${permalink}` : str(r.url);
      const score = Number(r.score ?? r.ups ?? 0) + Number(r.num_comments ?? 0);
      return makeEvidence(
        {
          ...ctx,
          taskKind: "consumer_discussions",
          claimType: "anecdote",
          title: str(r.title),
          snippet: str(r.selftext),
          url,
          attributes: {
            platform: r.subreddit ? `r/${str(r.subreddit)}` : "reddit",
            engagement: Number.isFinite(score) ? score : undefined,
            startedAt: str(r.created_at_iso) || epochIso(r.created_utc),
          },
        },
        topics,
      );
    })
    .filter((e): e is Evidence => !!e);
}

/** Marketplace listings: a price we can link to. Only INR prices count. */
export function normalisePrices(body: unknown, ctx: Ctx, topics: string[]): Evidence[] {
  return findRows(body, ["asin", "price"])
    .map((r) => {
      const title = str(r.title);
      const asin = str(r.asin);
      const url = str(r.url) || (asin ? `https://www.amazon.in/dp/${asin}` : "");
      const priceInr = parseInr(r.price);
      const brand = str(r.brand) || title.split(/\s+/).slice(0, 2).join(" ");
      return makeEvidence(
        {
          ...ctx,
          taskKind: "price_check",
          claimType: "observation",
          title,
          snippet: priceInr ? `Listed at ₹${priceInr}${r.rating ? ` · ${r.rating}★ (${r.reviews ?? 0} reviews)` : ""}` : "Price not shown",
          url,
          attributes: { brand, brandOrigin: originFrom(r, brand), priceInr, platform: url.includes("amazon.") ? "Amazon India" : "Listing", country: "IN" },
        },
        topics,
      );
    })
    .filter((e): e is Evidence => !!e);
}
