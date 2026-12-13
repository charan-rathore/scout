import type { StreetPhrase } from "@scout/contracts";
import type { Review } from "./tools.js";
import { norm } from "./verify.js";

/**
 * Customers' words sorted by a model into what they love and what they complain about. The model only groups: which
 * reviews say the same thing, and whether they say it happily. The counts, the star average and the quote come from the
 * reviews themselves, checked here, so a theme the reviews do not back never reaches the owner.
 */

export interface ReviewTheme {
  label: string;
  tone: "praise" | "complaint";
  /** Positions (from 1) of the reviews that say it. */
  reviews: number[];
  /** Words copied from one of those reviews. */
  quote: string;
}

export type ReviewSorter = (reviews: readonly Review[], signal?: AbortSignal) => Promise<ReviewTheme[]>;

/** A theme needs this many different reviews: one customer's words are an anecdote. */
export const MIN_REVIEWS_PER_THEME = 2;
const MAX_PRAISE = 4;
const MAX_COMPLAINTS = 3;
const MAX_LABEL = 40;
const MAX_QUOTE = 160;
/** A label that names no particular thing tells the owner nothing, even when the model offers it. */
const EMPTY_LABEL = /^(?:(?:good|great|nice|best|bad) )?(?:food|shop|place|store|restaurant|sweet shop|overall experience|experience)$/;

const clip = (s: string) => (s.length > MAX_QUOTE ? `${s.slice(0, MAX_QUOTE - 1).trimEnd()}…` : s);
const squash = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Praise first, then complaints, each with the most reviews first. */
export function themePhrases(themes: readonly ReviewTheme[], reviews: readonly Review[], shopName?: string): StreetPhrase[] {
  const seen = new Set<string>();
  const out: StreetPhrase[] = [];
  for (const theme of themes) {
    const phrase = squash(theme.label);
    const ids = [...new Set(theme.reviews)].filter((n) => Number.isInteger(n) && n >= 1 && n <= reviews.length);
    const key = `${theme.tone}:${norm(phrase)}`;
    if (!norm(phrase) || phrase.length > MAX_LABEL || EMPTY_LABEL.test(phrase) || (shopName && norm(phrase) === norm(shopName))) continue;
    if (ids.length < MIN_REVIEWS_PER_THEME || seen.has(key)) continue;
    seen.add(key);
    const cited = ids.map((n) => reviews[n - 1]!);
    const rated = cited.map((r) => r.rating).filter((x): x is number => typeof x === "number");
    const quote = theme.quote.trim();
    // A quote that is not in a cited review word for word is replaced by a whole one, never shown as written.
    const exact = quote && cited.some((r) => squash(r.text).includes(squash(quote)));
    const stars = (r: Review) => r.rating ?? 3;
    const fallback = [...cited].sort((a, b) => (theme.tone === "praise" ? stars(b) - stars(a) : stars(a) - stars(b)) || a.text.length - b.text.length)[0]!.text;
    out.push({
      phrase,
      reviews: ids.length,
      ...(rated.length ? { meanRating: Math.round((rated.reduce((s, x) => s + x, 0) / rated.length) * 10) / 10 } : {}),
      tone: theme.tone,
      example: clip(exact ? quote : fallback),
    });
  }
  const sorted = (tone: ReviewTheme["tone"], limit: number) => out.filter((p) => p.tone === tone).sort((a, b) => b.reviews - a.reviews).slice(0, limit);
  return [...sorted("praise", MAX_PRAISE), ...sorted("complaint", MAX_COMPLAINTS)];
}
