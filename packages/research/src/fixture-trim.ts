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
    keys: ["id", "pageName", "page_name", "sourceUrl", "title", "text", "platforms", "startDate", "start_date", "brandOrigin"],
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
};
const FINDER_KEYS: Record<TaskKind, string[]> = {
  comparable_ads: ["pageName", "page_name", "ad_archive_id", "sourceUrl"],
  consumer_discussions: ["permalink", "subreddit", "selftext"],
  price_check: ["asin", "price"],
};

export function trimForFixture(kind: TaskKind, body: unknown): unknown {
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
