/**
 * REV-01: ask every eligible customer, neutrally, for their own words; hand back the shop's Google review link; the customer
 * posts it themselves. Pure rules, no sending. Policy: docs/research/2026-12-06-kirana-whatsapp-evidence.md section 6 and
 * Google's "Create a link or QR code to request reviews" help (asking by link is allowed; incentives, review gating and
 * posting for someone are not).
 */

/* ------------------------------------------------------------------ the shop's review link */

export type ReviewLinkResult = { ok: true; url: string; source: "owner-link" | "place-id" } | { ok: false; reason: string };
const PLACE_ID = /^[A-Za-z0-9_-]{20,200}$/;
const WRITE_REVIEW = "https://search.google.com/local/writereview?placeid=";

/**
 * A link customers can open straight to "write a review" for THIS shop. Two sources, never a guess:
 * the owner's own "Get more reviews" link from their Business Profile (checked against the shop when it carries a Place ID),
 * or one built from a Place ID that an ID-matched listing returned (`idVerified`).
 */
export function reviewLinkFor(shop: { placeId?: string; idVerified: boolean }, ownerLink?: string): ReviewLinkResult {
  if (ownerLink?.trim()) {
    let u: URL;
    try { u = new URL(ownerLink.trim()); } catch { return { ok: false, reason: "That review link is not a web address." }; }
    if (u.protocol !== "https:" || u.username || u.password) return { ok: false, reason: "The review link must be a plain https link." };
    if (u.hostname === "search.google.com" && u.pathname === "/local/writereview") {
      const id = u.searchParams.get("placeid");
      if (!id || !PLACE_ID.test(id)) return { ok: false, reason: "That Google review link has no valid Place ID." };
      if (shop.placeId && id !== shop.placeId) return { ok: false, reason: "That review link belongs to a different place than this shop." };
      return { ok: true, url: WRITE_REVIEW + encodeURIComponent(id), source: "owner-link" };
    }
    if (u.hostname === "g.page" && /^\/r\/[A-Za-z0-9_-]{6,}\/review\/?$/.test(u.pathname)) return { ok: true, url: u.origin + u.pathname, source: "owner-link" };
    return { ok: false, reason: "Use the review link from your Google Business Profile (Read reviews, then Get more reviews)." };
  }
  if (!shop.idVerified || !shop.placeId) return { ok: false, reason: "The listing was not matched by its Google ID, so Scout will not guess a review link. Paste the link from your Business Profile." };
  if (!PLACE_ID.test(shop.placeId)) return { ok: false, reason: "The listing's Place ID does not look valid." };
  return { ok: true, url: WRITE_REVIEW + encodeURIComponent(shop.placeId), source: "place-id" };
}

/* ------------------------------------------------------------------ neutral invitation */

export type AskLang = "en" | "hi-Latn" | "hi";
const BAD: Array<[string, RegExp]> = [
  ["asks for stars", /(?:\b[1-5]\s*-?\s*stars?\b|\b(?:five|four)\s*-?\s*stars?\b|[⭐★]|\brate us\b|[5५]\s*स्टार|स्टार\s*रेटिंग)/iu],
  ["asks for a good review", /\b(?:positive|good|great|nice|best|achha|accha|acha)\s+(?:review|feedback|rating)s?\b|अच्छा\s*(?:रिव्यू|रेटिंग)/iu],
  ["offers something in return", /\b(?:discount|free|offer|cashback|coupon|reward|gift|prize|voucher|freebie|bonus|% ?off|inaam|inam|muft|chhoot|chhut)\b|(?:मुफ़्त|मुफ्त|छूट|इनाम|तोहफ़ा|तोहफा|कैशबैक)/iu],
  ["pushes the customer", /\b(?:must|have to|zaroor|zarur|compulsory)\b|ज़रूर|जरूर|ज़रूरी|जरूरी/iu],
  ["asks to change or remove a review", /\b(?:delete|remove|edit|change|update|withdraw|take\s+down)\s+(?:your|the|that|this)\s+(?:\w+\s+){0,2}(?:review|rating)\b/iu],
  ["sends unhappy customers somewhere else (review gating)", /\botherwise\b[^.]{0,40}\b(?:tell|contact|call|message|write\s+to|reach)\s+us\b|\b(?:if|when)\s+(?:you(?:'re|\s+are)\s+)?(?:not\s+(?:happy|satisfied)|unhappy|unsatisfied|dissatisfied)\b[^.]{0,60}\b(?:contact|tell|call|message|write\s+to|reach)\s+us\b/iu],
  ["asks only happy customers (review gating)", /\bonly\s+(?:the\s+)?(?:happy|satisfied|pleased|good|positive)\s+(?:customers?|clients?|people|ones)\b|\bonly\s+(?:if|when)\s+(?:you(?:'re|\s+are)\s+)?(?:happy|satisfied|pleased)\b|\bsirf\s+(?:khush|santusht|happy)\b|सिर्फ़?\s*(?:खुश|संतुष्ट)/iu],
];
/** Reasons a message would break the rules (empty = fine). Used on every template and on any owner-edited text. */
export const neutralityIssues = (text: string): string[] => BAD.filter(([, re]) => re.test(text)).map(([why]) => why);

/** One neutral invitation, the same for every customer: no stars, no "good" review, no reward, no pressure, optional. */
export function invitationText(shopName: string, url: string, lang: AskLang): string {
  const name = shopName.replace(/\s+/g, " ").trim();
  if (!name || name.length > 80) throw new Error("A shop name is needed for the invitation.");
  const body: Record<AskLang, string> = {
    en: `Hi! Thanks for shopping at ${name}. If you have a minute, you're welcome to share how it went, the good and the bad, in your own words: ${url}\nNo reply needed.`,
    "hi-Latn": `Namaste! ${name} se kharidne ke liye shukriya. Agar time ho toh apna anubhav apne shabdon mein likh sakte hain, jaisa bhi raha ho: ${url}\nJawab dena zaroori nahi.`,
    hi: `नमस्ते! ${name} से खरीदारी के लिए शुक्रिया। अगर समय हो तो अपना अनुभव अपने शब्दों में लिख सकते हैं, जैसा भी रहा हो: ${url}\nजवाब न दें तो भी चलेगा।`,
  };
  const text = body[lang];
  // The shop's own name must not be able to smuggle in an incentive or a rating ask ("Free Mart", "5 Star Bakery").
  const bare = text.replace(name, "Shop").replace(url, "link");
  const issues = neutralityIssues(bare);
  if (issues.length) throw new Error("Invitation breaks the review rules: " + issues.join(", "));
  return text;
}

/* ------------------------------------------------------------------ who may be asked */

export interface OrderForAsk {
  /** Anonymous order reference, no name or phone. */
  ref: string;
  fulfilledAt: number;
  /** When the customer agreed to hear from the shop on this channel. No consent, no ask. */
  optedInAt?: number;
  optedOut?: boolean;
  /** Set once this order was already asked about. */
  askedAt?: number;
  lang?: AskLang;
}
export type SkipReason = "no-consent" | "opted-out" | "already-asked" | "too-soon" | "too-old" | "invalid";
export const ASK_AFTER_MS = 2 * 60 * 60 * 1000; // let the goods arrive and be tried
export const ASK_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Every customer with consent whose order is fulfilled, recent and not yet asked. There is deliberately no rating, mood or
 * complaint input: asking only the happy ones is review gating. Complaints get the same invitation (and also reach the owner).
 * Nothing is sent here; the owner approves the batch ("haan") and the channel sends opted-in customers only.
 */
export function eligibleForAsk(orders: readonly OrderForAsk[], now: number) {
  const eligible: OrderForAsk[] = [];
  const skipped: Array<{ ref: string; reason: SkipReason }> = [];
  const seen = new Set<string>();
  for (const o of orders) {
    const skip = (reason: SkipReason) => skipped.push({ ref: o.ref, reason });
    if (!o.ref || seen.has(o.ref) || !Number.isFinite(o.fulfilledAt) || !Number.isFinite(now)) { skip("invalid"); continue; }
    seen.add(o.ref);
    if (o.optedOut) skip("opted-out");
    else if (o.optedInAt === undefined || !Number.isFinite(o.optedInAt) || o.optedInAt > o.fulfilledAt + ASK_AFTER_MS) skip("no-consent");
    else if (o.askedAt !== undefined) skip("already-asked");
    else if (now - o.fulfilledAt < ASK_AFTER_MS) skip("too-soon");
    else if (now - o.fulfilledAt > ASK_WINDOW_MS) skip("too-old");
    else eligible.push(o);
  }
  return { eligible, skipped, needsOwnerApproval: eligible.length > 0 };
}

/* ------------------------------------------------------------------ the customer's own words */

export interface CustomerWords {
  /** What the customer said or wrote, kept as given apart from trimmed whitespace. Never rewritten. */
  original: string;
  /** Optional translation (for a review in another language). A suggestion, never the default. */
  translation?: string;
  translationIssues: string[];
  /** Set only by the customer's own choice. */
  confirmed?: "original" | "translation" | "edited";
  edited?: string;
}
const MAX_REVIEW = 4000;
const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const digits = (s: string) => new Set(s.match(/[0-9०-९]+/gu) ?? []);

/** Flags a translation that adds something the customer did not say. Any flag blocks the translation. */
export function translationIssues(original: string, translation: string): string[] {
  const issues: string[] = [];
  const o = norm(original), t = norm(translation);
  if (!t) return ["The translation is empty."];
  if (t.length > MAX_REVIEW) issues.push("The translation is too long for a Google review.");
  const od = digits(o);
  if ([...digits(t)].some(d => !od.has(d))) issues.push("The translation has a number the customer did not say.");
  for (const why of neutralityIssues(t)) if (!neutralityIssues(o).includes(why)) issues.push(`The translation adds something the customer did not say (${why}).`);
  if (o.length >= 8 && (t.length > o.length * 4 || t.length * 4 < o.length)) issues.push("The translation is much longer or shorter than what was said.");
  return issues;
}

export function captureWords(said: string, translation?: string): CustomerWords {
  const original = norm(said);
  if (!original) throw new Error("There is nothing to post: the customer said nothing.");
  if (original.length > MAX_REVIEW) throw new Error("That is longer than a Google review allows (4,000 characters).");
  return { original, ...(translation?.trim() ? { translation: norm(translation) } : {}), translationIssues: translation?.trim() ? translationIssues(original, translation) : [] };
}

/** Only the customer's explicit choice makes text ready to paste. A flagged translation cannot be chosen. */
export function confirmWords(w: CustomerWords, choice: "original" | "translation" | { edited: string }): CustomerWords {
  if (choice === "original") return { ...w, confirmed: "original" };
  if (choice === "translation") {
    if (!w.translation) throw new Error("There is no translation to confirm.");
    if (w.translationIssues.length) throw new Error("This translation changes what the customer said. Use their own words or edit it.");
    return { ...w, confirmed: "translation" };
  }
  const edited = norm(choice.edited);
  if (!edited || edited.length > MAX_REVIEW) throw new Error("The edited review must be between 1 and 4,000 characters.");
  return { ...w, confirmed: "edited", edited };
}

/** The exact text to paste, or undefined until the customer has confirmed one version. */
export function pasteText(w: CustomerWords): string | undefined {
  return w.confirmed === "original" ? w.original : w.confirmed === "translation" ? w.translation : w.confirmed === "edited" ? w.edited : undefined;
}

/** Scout never posts. The customer opens the link and pastes their own text, signed in as themselves. */
export const manualPostingSteps = (url: string): string[] => [
  `Open ${url}`,
  "Choose your own star rating. Scout does not suggest one.",
  "Paste your words (or write your own), then tap Post. You post it yourself; Scout never posts for you.",
];
