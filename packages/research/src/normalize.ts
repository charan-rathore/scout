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

/** The known brand a search phrase names, as written in the table ("the derma co 1% hyaluronic sunscreen" → "the derma co"). */
export function knownBrandIn(text: string): string | undefined {
  const n = text.toLowerCase();
  return [...INDIAN, ...INTERNATIONAL].find((b) => mentionsTopic(n, b));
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

/** `measured` is set only for findings whose number changes between lookups (a search trend's growth and the day it was read). */
export const contentHash = (provider: string, url: string, title: string, measured?: string) =>
  createHash("sha256").update(`${provider}\n${url}\n${title.trim().toLowerCase()}${measured ? `\n${measured}` : ""}`).digest("hex");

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
  /**
   * What was measured, for a finding that is a reading rather than an artefact (a search trend's "+250%" on a given day). It joins the
   * identity, so a later lookup with a new number is a new record instead of being merged into the old one (stores keep the first copy).
   */
  measured?: string;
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
  const hash = contentHash(d.provider, url.toString(), d.title, d.measured);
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

/** Search phrases that are about work, not buying. */
const JOB_WORDS = /\b(jobs?|hiring|vacanc(?:y|ies)|salary|naukri|internships?|careers?|recruitment|walk-?in)\b/i;
/**
 * A viral sentence or a pasted headline, not a product search: someone talking ("when my friend says...") or simply too long.
 * Product names can be long ("the derma co 1% hyaluronic spf 50 sunscreen aqua gel" is nine words), so length alone is a loose cap.
 */
const TALK_WORDS = /\b(i|i'm|me|my|you|your|he|she|his|her|we|they|their|when|bro|meme|says?|said)\b/i;
const isSentence = (q: string) => {
  const words = q.split(" ").length;
  return words > 12 || (words > 4 && TALK_WORDS.test(q));
};

export interface TrendOptions {
  /** The phrase the related queries were asked for; a row that only repeats it says nothing new. */
  seed: string;
  /** Region code the queries were measured in, e.g. "IN" or "IN-UP". */
  geo: string;
  /** Terms the user asked to leave out. */
  exclude?: string[];
  /** The window Google Trends measured, as sent ("today 3-m"). */
  date?: string;
}

const regionName = (geo: string) => {
  const [country = geo] = geo.toUpperCase().split("-");
  try {
    return new Intl.DisplayNames(["en"], { type: "region", fallback: "code" }).of(country) ?? country;
  } catch {
    return country;
  }
};
const windowWords = (date: string) => {
  const m = /today\s+(\d+)-m/i.exec(date);
  return m ? `the last ${m[1]} months` : /today\s+12-m|today\s+1-y/i.test(date) ? "the last 12 months" : "recent weeks";
};

/**
 * Google Trends related queries (SerpApi shape: `related_queries.rising` and `.top`). A rising query is what buyers search for more
 * often than before ("+750%", or "Breakout" for growth Google puts above 5,000%); a top query is what they search for most alongside
 * the seed. Both are observations of Google's own numbers, never facts about a product. Searches about jobs, sentence-length
 * "queries" (memes, headlines), excluded terms and the seed itself are dropped: in a paid test they were most of what a broad seed returned.
 */
export function normaliseTrends(body: unknown, ctx: Ctx, topics: string[], o: TrendOptions): Evidence[] {
  const rq = ((body as { related_queries?: unknown } | null)?.related_queries ?? {}) as { rising?: unknown; top?: unknown };
  const rows = (v: unknown) => (Array.isArray(v) ? v.filter((r): r is Record<string, unknown> => !!r && typeof r === "object") : []);
  const seed = o.seed.toLowerCase().replace(/\s+/g, " ").trim();
  const exclude = (o.exclude ?? []).map((x) => x.toLowerCase().trim()).filter(Boolean);
  const where = regionName(o.geo);
  const when = windowWords(o.date ?? "today 3-m");
  const date = o.date ?? "today 3-m";
  const seen = new Set<string>();
  const keep = (r: Record<string, unknown>) => {
    const q = str(r.query).toLowerCase().replace(/\s+/g, " ").trim();
    if (!q || q === seed || seen.has(q)) return null;
    if (isSentence(q) || JOB_WORDS.test(q)) return null;
    if (exclude.some((x) => mentionsTopic(q, x))) return null;
    seen.add(q);
    return q;
  };
  const card = (q: string, title: string, snippet: string, engagement: number | undefined, value: string) => {
    const brand = knownBrandIn(q);
    const url = `https://trends.google.com/trends/explore?${new URLSearchParams({ q, date, geo: o.geo.toUpperCase() })}`;
    return makeEvidence(
      {
        ...ctx,
        taskKind: "search_trends",
        claimType: "observation",
        title,
        snippet,
        url,
        // the same query read on another day, or with another number, is another observation
        measured: `${value}|${ctx.retrievedAt.slice(0, 10)}`,
        attributes: {
          platform: "Google Trends",
          country: o.geo.toUpperCase(),
          ...(brand ? { brand, brandOrigin: brandOriginOf(brand) } : {}),
          ...(engagement !== undefined && Number.isFinite(engagement) && engagement >= 0 ? { engagement } : {}),
        },
      },
      topics,
    );
  };
  const out: Evidence[] = [];
  for (const r of rows(rq.rising)) {
    const q = keep(r);
    if (!q) continue;
    const value = str(r.value);
    const growth = /breakout/i.test(value) ? "a breakout search (up more than 5,000%)" : value ? `up ${value.replace(/^\+/, "")}` : "rising";
    const e = card(q, `Rising search in ${where}: "${q}"`, `Google Trends, ${where}, ${when}: searches for "${q}" are ${growth}, among searches related to "${seed}".`, Number(r.extracted_value), value || "rising");
    if (e) out.push(e);
    if (out.length >= 6) break;
  }
  let top = 0;
  for (const r of rows(rq.top)) {
    const q = keep(r);
    if (!q || knownBrandIn(q)) continue; // the most-searched brands are already on the ads board; keep the buyers' own words
    const e = card(q, `Often searched in ${where}: "${q}"`, `Google Trends, ${where}, ${when}: "${q}" is one of the most searched phrases related to "${seed}" (${str(r.value) || "?"} on Google's 0 to 100 scale).`, undefined, `top ${str(r.value)}`);
    if (e) out.push(e);
    if (++top >= 4) break;
  }
  return out;
}
