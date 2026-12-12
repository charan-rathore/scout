import type { TaskKind } from "@scout/contracts";
import { findRows } from "./normalize.js";

/**
 * Long text is clipped well above what a card shows, because topic matching reads the full text before the card is clipped
 * (an earlier 1,500-character clip silently lost two matches). A recorded provider body keeps only the fields Scout's normalisers read. Raw bodies also carry author usernames and full names,
 * profile pictures and thumbnails that the product never shows, and a public repo should not hold them. Trimming on capture means the
 * committed fixture produces the same evidence as the raw body (tested) with nothing else in it.
 */
const KEEP: Record<TaskKind, { wrap: string; keys: string[]; clip?: Record<string, number> }> = {
  comparable_ads: {
    wrap: "items",
    keys: [], // ads are handled by trimAd, which resolves the response-shape aliases
    clip: { text: 4000 },
  },
  consumer_discussions: {
    wrap: "posts",
    keys: ["permalink", "subreddit", "selftext", "title", "url", "score", "ups", "num_comments", "created_at_iso", "created_utc"],
    clip: { selftext: 12000 },
  },
  price_check: {
    wrap: "rows",
    keys: ["asin", "title", "url", "price", "rating", "reviews", "brand", "brandOrigin"],
  },
  search_trends: {
    wrap: "related_queries",
    keys: ["query", "value", "extracted_value"], // trimmed by trimTrends; the link is rebuilt from the query
  },
};
const FINDER_KEYS: Record<TaskKind, string[]> = {
  comparable_ads: ["pageName", "page_name", "ad_archive_id", "sourceUrl"],
  consumer_discussions: ["permalink", "subreddit", "selftext"],
  price_check: ["asin", "price"],
  search_trends: ["query", "extracted_value"],
};

const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const clipStr = (v: unknown, max: number) => (typeof v === "string" && v.length > max ? v.slice(0, max) : v);

/**
 * `normaliseAds` accepts several response shapes (flat rows, or Meta's `snapshot` with `page_name` and `body.text`, with
 * `id` / `ad_archive_id` / `adArchiveID`). Resolve them here with the same precedence, so what we keep is the value the normaliser
 * would have used, not whichever alias happened to be present.
 */
function trimAd(r: Record<string, unknown>): Record<string, unknown> {
  const snap = asRecord(r.snapshot);
  const text = r.text ?? asRecord(snap.body).text ?? r.ad_creative_bodies;
  const out: Record<string, unknown> = {
    // always present, so the row is still recognised as an ad row even when the advertiser name is missing
    pageName: r.pageName ?? r.page_name ?? snap.page_name ?? "",
    id: r.id ?? r.ad_archive_id ?? r.adArchiveID,
    sourceUrl: r.sourceUrl,
    title: r.title,
    text: clipStr(text, KEEP.comparable_ads.clip!.text!),
    platforms: r.platforms,
    startDate: r.startDate ?? r.start_date,
    brandOrigin: r.brandOrigin,
  };
  for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === null) delete out[k];
  return out;
}

/** Related queries come in two lists; keep both, and only what `normaliseTrends` reads (links are rebuilt from the query). */
function trimTrends(body: unknown): unknown {
  const rq = asRecord(asRecord(body).related_queries);
  const rows = (v: unknown) =>
    (Array.isArray(v) ? v : []).map((r) => {
      const x = asRecord(r);
      const out: Record<string, unknown> = {};
      for (const k of KEEP.search_trends.keys) if (x[k] !== undefined && x[k] !== null) out[k] = x[k];
      return out;
    });
  return { related_queries: { rising: rows(rq.rising), top: rows(rq.top) } };
}

export function trimForFixture(kind: TaskKind, body: unknown): unknown {
  if (kind === "comparable_ads") return { items: findRows(body, FINDER_KEYS.comparable_ads).map(trimAd) };
  if (kind === "search_trends") return trimTrends(body);
  const keep = KEEP[kind];
  const rows = findRows(body, FINDER_KEYS[kind]).map((row) => {
    const out: Record<string, unknown> = {};
    for (const k of keep.keys) {
      let v = row[k];
      if (v === undefined || v === null) continue;
      const max = keep.clip?.[k];
      if (max && typeof v === "string" && v.length > max) v = v.slice(0, max);
      out[k] = v;
    }
    return out;
  });
  return { [keep.wrap]: rows };
}
