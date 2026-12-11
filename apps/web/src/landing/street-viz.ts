import type { StreetPlace, StreetProgress, StreetReport } from "@scout/contracts";

/** Pure helpers for the live progress list and the street charts, so they are tested without a DOM. */

export type StepId = "locate" | "street" | "reviews" | "ads" | "web";
export type StepEvent = Extract<StreetProgress, { type: "step" }>;
export interface StepView {
  id: StepId;
  title: string;
  hindi: string;
  /** What this step tells the owner, in their words: why Scout spends time on it. */
  why: { en: string; hi: string };
  state: "waiting" | "running" | "done" | "skip";
  detail?: string;
  at?: number;
}
export interface Progress {
  steps: StepView[];
  shop?: StreetPlace;
  places: StreetPlace[];
  phrases: string[];
  checking: string[];
  sites: string[];
}

const TITLES: Record<StepId, [string, string]> = {
  locate: ["Finding your shop on Google Maps", "Dukaan dhoondh raha hoon"],
  street: ["Reading your street", "Aas-paas ki dukaanein"],
  reviews: ["Reading what customers write", "Graahak kya bolte hain"],
  ads: ["Checking who runs ads nearby", "Kaun ads chala raha hai"],
  web: ["Reading the web about your shop", "Internet pe aapki dukaan"],
};
/** Why each step exists, said as what the owner gets from it (shown while it waits and runs). */
export const WHY: Record<StepId, { en: string; hi: string }> = {
  locate: { en: "So every number after this is about your shop, not one with a similar name.", hi: "ताकि आगे की हर बात आपकी ही दुकान की हो, मिलते-जुलते नाम वाली की नहीं।" },
  street: { en: "Your customers compare you with these shops. Their ratings set the bar you are judged against.", hi: "ग्राहक आपकी तुलना इन्हीं दुकानों से करते हैं। इनकी रेटिंग ही आपका पैमाना है।" },
  reviews: { en: "Their own words tell you what to show in a reel and what to fix before you spend on ads.", hi: "ग्राहकों के अपने शब्द बताते हैं कि रील में क्या दिखाएँ और ads से पहले क्या ठीक करें।" },
  ads: { en: "If a nearby shop already pays for ads, you need a different angle, not the same ad.", hi: "अगर पास की दुकान पहले से ads चला रही है, तो आपको अलग बात चाहिए, वही ad नहीं।" },
  web: { en: "Listings, photos and your menu online: what a new customer sees before visiting.", hi: "लिस्टिंग, फ़ोटो और ऑनलाइन मेन्यू: नया ग्राहक आने से पहले यही देखता है।" },
};
/** Steps that always run; the web step appears only when the server reads the web (it has a Firecrawl key). */
const ALWAYS: StepId[] = ["locate", "street", "reviews", "ads"];

export const emptyProgress = (): Progress => ({
  steps: ALWAYS.map((id) => ({ id, title: TITLES[id][0], hindi: TITLES[id][1], why: WHY[id], state: "waiting" })),
  places: [],
  phrases: [],
  checking: [],
  sites: [],
});

/** Fold one streamed event into the progress shown on screen. */
export function applyStep(p: Progress, e: StepEvent): Progress {
  const state: StepView["state"] = e.state === "start" ? "running" : e.state;
  const known = p.steps.some((s) => s.id === e.step) ? p.steps : [...p.steps.slice(0, 1), { id: e.step, title: TITLES[e.step][0], hindi: TITLES[e.step][1], why: WHY[e.step], state: "waiting" as const }, ...p.steps.slice(1)];
  const steps = known.map((s) => (s.id === e.step ? { ...s, state, detail: e.detail ?? s.detail, at: e.state === "start" ? s.at : e.at } : s));
  return {
    steps,
    shop: e.shop ?? p.shop,
    places: e.places ?? p.places,
    phrases: e.phrases ?? p.phrases,
    checking: e.checking ?? p.checking,
    sites: e.sites ?? p.sites,
  };
}

export const doneFraction = (p: Progress) => p.steps.filter((s) => s.state === "done" || s.state === "skip").length / p.steps.length;

/** Metres east (dx) and north (dy) of `from`, by an equirectangular projection: exact enough within a few km. */
export function offsetMetres(from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  const R = 6_371_000;
  const rad = Math.PI / 180;
  return { dx: (to.lng - from.lng) * rad * R * Math.cos(((from.lat + to.lat) / 2) * rad), dy: (to.lat - from.lat) * rad * R };
}

export interface Bar {
  title: string;
  count: number;
  rating?: number;
  self: boolean;
  url?: string;
}

/** The shop and its peers by Google review count, largest first; the shop is always kept even past the cap. */
export function reviewBars(report: Pick<StreetReport, "shop" | "rivals">, cap = 8): Bar[] {
  const toBar = (p: StreetPlace, self: boolean): Bar | null =>
    p.rating ? { title: p.title, count: p.rating.count, rating: p.rating.value, self, ...(p.mapsUrl ? { url: p.mapsUrl } : {}) } : null;
  const rivals = report.rivals.map((r) => toBar(r, false)).filter((b): b is Bar => !!b).sort((a, b) => b.count - a.count).slice(0, cap);
  const me = toBar(report.shop, true);
  return (me ? [...rivals, me] : rivals).sort((a, b) => b.count - a.count);
}

export const median = (xs: readonly number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** Bar length on a square-root scale: a 59,000-review landmark must not flatten a 36-review kirana to nothing. */
export const barWidth = (count: number, max: number) => (max > 0 ? Math.max(0.02, Math.sqrt(count) / Math.sqrt(max)) : 0);

/** Compact Indian count: 18,465 → "18.5k", 36 → "36". */
export const shortCount = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, "")}k` : String(n));

/** Words about how a shop is, not things it sells: they never go in "keep in stock". */
const QUALITY = new Set(["taste", "tasty", "quality", "service", "fresh", "freshness", "price", "prices", "staff", "clean", "cleanliness", "ambience",
  "behaviour", "behavior", "packing", "packaging", "delivery", "time", "rate", "rates", "cost", "hygiene", "variety", "location", "parking", "quantity",
  "owner", "experience", "food", "place", "worth", "value", "options", "menu", "order", "wait", "rude", "polite", "friendly", "crowd", "seating"]);

export interface CustomerView {
  love: Array<{ phrase: string; reviews: number; example: string }>;
  fix: Array<{ phrase: string; reviews: number; example: string }>;
  /** Things to keep in stock: named by customers (with counts) or listed by the shop on the web. */
  stock: Array<{ item: string; why: "customers" | "listed" | "menu"; reviews?: number; price?: string }>;
}

/**
 * What customers say, sorted into what an owner can act on: what they love (put it in the reel), what they complain
 * about (fix it first) and what to keep in stock (items customers name, then items the shop lists on the web).
 * Pure, so tested.
 */
export function customerView(report: Pick<StreetReport, "phrases" | "web">): CustomerView {
  const listed = (report.web?.products ?? []).map((p) => p.toLowerCase());
  const menu = report.web?.menu ?? [];
  const isItem = (phrase: string) => {
    const p = phrase.toLowerCase();
    if (listed.some((l) => l.includes(p) || p.includes(l)) || menu.some((m) => m.item.toLowerCase().includes(p))) return true;
    return p.split(" ").every((w) => !QUALITY.has(w)) && p.split(" ").length <= 3;
  };
  const love = report.phrases.filter((p) => p.tone === "praise").map(({ phrase, reviews, example }) => ({ phrase, reviews, example }));
  const fix = report.phrases.filter((p) => p.tone === "complaint").map(({ phrase, reviews, example }) => ({ phrase, reviews, example }));
  const stock: CustomerView["stock"] = report.phrases.filter((p) => p.tone !== "complaint" && isItem(p.phrase)).map((p) => ({ item: p.phrase, why: "customers" as const, reviews: p.reviews }));
  const have = (s: string) => stock.some((x) => x.item.toLowerCase() === s.toLowerCase());
  for (const m of menu) if (stock.length < 8 && !have(m.item)) stock.push({ item: m.item, why: "menu", ...(m.price ? { price: m.price } : {}) });
  for (const p of report.web?.products ?? []) if (stock.length < 8 && !have(p)) stock.push({ item: p, why: "listed" });
  return { love: love.slice(0, 4), fix: fix.slice(0, 3), stock };
}

/** The language the owner is using, kept for the page (Hindi shows Devanagari; Hinglish and English show English). */
export type ShowLang = "hi" | "en";
const LANG_KEY = "scout.showLang";
export const showLang = (): ShowLang => { try { return localStorage.getItem(LANG_KEY) === "hi" ? "hi" : "en"; } catch { return "en"; } };
export const setShowLang = (l: ShowLang) => {
  try { localStorage.setItem(LANG_KEY, l); } catch { /* storage off */ }
  window.dispatchEvent(new CustomEvent("scout:lang", { detail: l }));
};
/** Devanagari in what they said means they speak Hindi; otherwise show English. Pure, so tested. */
export const langOfSpeech = (said: string): ShowLang => (/[ऀ-ॿ]/.test(said) ? "hi" : "en");
