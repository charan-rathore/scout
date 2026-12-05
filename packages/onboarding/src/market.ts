import type { MarketKind, MarketSuggestion } from "@scout/contracts";

/**
 * Who does a business sell to: people (B2C), other businesses (B2B), or both? Scout pre-selects an answer and the owner confirms it.
 * Fixed rules read the Google category, the website and the offerings, and say why in plain words. When the profile model proposed
 * an answer it wins (it read the whole page), and the rules' reasons still explain it. Nothing acts on this until the owner confirms.
 */
export interface MarketInput {
  category?: string;
  additionalCategories?: string[];
  summary?: string;
  offerings?: string[];
  audience?: string;
  websiteText?: string;
  /** What the profile model proposed, if anything. */
  proposed?: MarketKind;
}

type Rule = readonly [RegExp, string];

/** Words that say the business sells to other businesses. */
const B2B: readonly Rule[] = [
  [/\bwholesal\w*/i, "wholesale"],
  [/\bdistribut(or|ors|ion)\b/i, "distribution"],
  [/\bsuppl(y|ier|iers)\b/i, "supplying"],
  [/\bmanufactur\w*/i, "manufacturing"],
  [/\bexport(er|ers|s)?\b/i, "exports"],
  [/\bb2b\b/i, "B2B"],
  [/\bbulk (orders?|supply|buying|quantities)\b/i, "bulk orders"],
  [/\bpackaging\b/i, "packaging"],
  [/\bindustrial\b/i, "industrial"],
  [/\bfactory\b/i, "a factory"],
  [/\b(for|to|serving) (restaurants|caf[eé]s|hotels|retailers|businesses|offices|shops|stores|brands|companies)\b/i, "serving other businesses"],
  [/\bcorporate (orders|gifting|clients|catering)\b/i, "corporate orders"],
  [/\bcatering\b/i, "catering"],
  [/\b(trading|traders?)\b/i, "trading"],
];

const GENERIC = "a shop";
const SERVICE = "serving walk-in or delivery customers";

/** Words that say the business sells to people. */
const B2C: readonly Rule[] = [
  [/\bcaf[eé]s?\b|\bcoffee shop\b/i, "a café"],
  [/\brestaurants?\b|\bdhaba\b|\beatery\b/i, "a restaurant"],
  [/\b(bakery|bakehouse|cake shop|patisserie|sweet shop|mithai)\b/i, "a bakery or sweet shop"],
  [/\b(salon|spa|parlou?r|barber)\b/i, "a salon"],
  [/\b(gym|fitness|yoga studio)\b/i, "a gym or studio"],
  [/\b(boutique|clothing store|apparel store|saree)\b/i, "a boutique"],
  [/\b(clinic|dentist|dental|pharmacy|chemist)\b/i, "a clinic or pharmacy"],
  [/\b(store|shop|mart|supermarket|kirana)\b/i, GENERIC],
  [/\b(home delivery|dine[- ]in|walk[- ]in)\b/i, SERVICE],
  [/\b(coaching|tuition|classes|academy)\b/i, "classes for students"],
];

/** `MarketSuggestion` keeps each reason to 200 characters; a long Google listing must not break the profile. */
const REASON_MAX = 200;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function hits(rules: readonly Rule[], text: string): string[] {
  return [...new Set(rules.filter(([re]) => re.test(text)).map(([, label]) => label))];
}

export function suggestMarket(i: MarketInput): MarketSuggestion {
  const categories = [i.category, ...(i.additionalCategories ?? [])].filter((c): c is string => !!c);
  const listing = categories.join(" · ");
  // The owner reads the first three categories; the rules still read them all.
  const shown = categories.slice(0, 3).join(" · ") + (categories.length > 3 ? " …" : "");
  const words = [i.summary, i.audience, ...(i.offerings ?? []), i.websiteText?.slice(0, 8_000)].filter(Boolean).join("\n");

  const listingB2B = hits(B2B, listing);
  const textB2B = hits(B2B, words).filter((l) => !listingB2B.includes(l));
  // "store" and "shop" are generic: a "Packaging supply store" is still a supplier. They count only when nothing says B2B.
  const generic = (labels: string[]) => (listingB2B.length || textB2B.length ? labels.filter((l) => l !== GENERIC) : labels);
  const listingB2C = generic(hits(B2C, listing));
  const textB2C = generic(hits(B2C, words)).filter((l) => !listingB2C.includes(l));

  // Google's category leads. A supplier's own words name its customers ("boxes for cafés"), so the website's consumer words only
  // count when nothing says B2B, except plain signs of serving the public (home delivery, dine-in, walk-in).
  let byRules: MarketKind;
  if (listingB2B.length && listingB2C.length) byRules = "both";
  else if (listingB2B.length) byRules = textB2C.includes(SERVICE) ? "both" : "b2b";
  else if (listingB2C.length) byRules = textB2B.length >= 2 ? "both" : "b2c";
  else if (textB2B.length) byRules = textB2C.includes(SERVICE) ? "both" : "b2b";
  else byRules = "b2c";

  const reasons: string[] = [];
  if (listingB2B.length) reasons.push(`Google lists it as ${shown} (${listingB2B.join(", ")})`);
  else if (listingB2C.length && listing) reasons.push(`Google lists it as ${shown}`);
  if (textB2B.length) reasons.push(`Its own words mention ${textB2B.slice(0, 3).join(", ")}`);
  const consumer = byRules === "b2b" ? [] : textB2C.filter((l) => !textB2B.length || l === SERVICE);
  if (consumer.length && !listingB2C.length) reasons.push(`Its own words describe ${consumer.slice(0, 2).join(" and ")}`);
  if (!listingB2B.length && !listingB2C.length && !textB2B.length && !textB2C.length) {
    reasons.push("No sign of business customers, so Scout assumed it sells to people");
  }

  if (i.proposed) {
    const why = i.proposed === byRules ? reasons : ["Read from its website and Google listing", ...reasons];
    return { kind: i.proposed, reasons: why.slice(0, 4).map((r) => clip(r, REASON_MAX)), by: "model" };
  }
  return { kind: byRules, reasons: reasons.slice(0, 4).map((r) => clip(r, REASON_MAX)), by: "rules" };
}

/** Short labels for the owner. */
export const MARKET_LABEL: Record<MarketKind, string> = {
  b2c: "Sells to people",
  b2b: "Sells to other businesses",
  both: "Both",
};
