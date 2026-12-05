/**
 * Reading what a model proposed for a business profile.
 *
 * Model output is untrusted and sloppy in small ways: `null` for an unknown field, a number as a string, one over-long value, "neutral" where
 * we asked for "mixed". A strict all-or-nothing schema turns any one of those into "the model contributed nothing" (that is exactly what
 * happened on the live site: a complete 10-field answer was discarded because of one null). So each field is read on its own: valid fields
 * are kept (trimmed, clipped, de-duplicated), invalid ones are dropped and named, and nothing here ever throws.
 */
export interface ProposedVoiceTheme {
  theme: string;
  sentiment: "positive" | "negative" | "mixed";
  quotes: Array<{ text: string; reviewIndex?: number }>;
}
export interface Proposed {
  name?: string;
  category?: string;
  summary?: string;
  offerings?: string[];
  priceRange?: { min?: number; max?: number };
  audience?: string;
  tone?: string;
  languages?: string[];
  competitors?: string[];
  customerVoice?: ProposedVoiceTheme[];
  /** Who the business sells to, if the text makes it clear. */
  market?: "b2c" | "b2b" | "both";
}
export interface Sanitised {
  value: Proposed;
  /** Names of fields the model sent that could not be used. */
  dropped: string[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const present = (v: unknown) => v !== undefined && v !== null && !(typeof v === "string" && !v.trim()) && !(Array.isArray(v) && !v.length);
const text = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const texts = (v: unknown, itemMax: number, maxItems: number): string[] =>
  Array.isArray(v) ? [...new Set(v.map((x) => text(x, itemMax)).filter((x): x is string => !!x))].slice(0, maxItems) : [];
// Accept plain decimals and conventional western or Indian digit grouping.
const amountPattern = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d+)?$/;
/** 70, "70", "₹1,299", "1299.50" -> a number; anything else -> undefined. */
const amount = (v: unknown): number | undefined => {
  const cleaned = typeof v === "string" ? v.trim().replace(/^(?:₹|rs\.?)\s*/i, "") : "";
  const n = typeof v === "number" ? v : amountPattern.test(cleaned) ? Number(cleaned.replace(/,/g, "")) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const SENTIMENT = new Map<string, ProposedVoiceTheme["sentiment"]>([["positive", "positive"], ["negative", "negative"], ["mixed", "mixed"], ["neutral", "mixed"]]);

export function sanitiseProposal(raw: unknown): Sanitised {
  const dropped: string[] = [];
  if (!isRecord(raw)) return { value: {}, dropped: raw === undefined || raw === null ? [] : ["(the whole answer was not an object)"] };
  const value: Proposed = {};
  const take = <K extends keyof Proposed>(key: K, v: Proposed[K] | undefined) => {
    if (v !== undefined && !(Array.isArray(v) && !v.length)) value[key] = v;
    else if (present(raw[key])) dropped.push(key);
  };

  take("name", text(raw.name, 120));
  take("category", text(raw.category, 80));
  take("summary", text(raw.summary, 600));
  take("audience", text(raw.audience, 240));
  take("tone", text(raw.tone, 120));
  take("offerings", texts(raw.offerings, 80, 10));
  take("languages", texts(raw.languages, 30, 6));
  take("competitors", texts(raw.competitors, 80, 10));

  const market = typeof raw.market === "string" ? raw.market.trim().toLowerCase() : undefined;
  take("market", market === "b2c" || market === "b2b" || market === "both" ? market : undefined);

  if (isRecord(raw.priceRange)) {
    let min = amount(raw.priceRange.min);
    const max = amount(raw.priceRange.max);
    if (min !== undefined && max !== undefined && min > max) min = undefined; // contradictory: keep the upper bound only
    const range = { ...(min !== undefined ? { min } : {}), ...(max !== undefined && max > 0 ? { max } : {}) };
    if (Object.keys(range).length) value.priceRange = range;
    else dropped.push("priceRange");
  } else if (present(raw.priceRange)) dropped.push("priceRange");

  if (Array.isArray(raw.customerVoice)) {
    const themes: ProposedVoiceTheme[] = [];
    for (const t of raw.customerVoice.slice(0, 8)) {
      if (!isRecord(t)) continue;
      const theme = text(t.theme, 120);
      const sentiment = SENTIMENT.get(String(t.sentiment ?? "").toLowerCase()) ?? "mixed";
      const quotes = (Array.isArray(t.quotes) ? t.quotes : []).flatMap((q): ProposedVoiceTheme["quotes"] => {
        const body = typeof q === "string" ? q : isRecord(q) ? (q.text ?? q.quote) : undefined;
        const quote = text(body, 400);
        if (!quote) return [];
        const idx = isRecord(q) && typeof q.reviewIndex === "number" && Number.isInteger(q.reviewIndex) ? q.reviewIndex : undefined;
        return [{ text: quote, ...(idx !== undefined ? { reviewIndex: idx } : {}) }];
      });
      if (theme && quotes.length) themes.push({ theme, sentiment, quotes: quotes.slice(0, 6) });
    }
    if (themes.length) value.customerVoice = themes;
    else if (raw.customerVoice.length) dropped.push("customerVoice");
  } else if (present(raw.customerVoice)) dropped.push("customerVoice");

  return { value, dropped };
}
