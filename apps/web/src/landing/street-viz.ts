import type { StreetPlace, StreetProgress, StreetReport } from "@scout/contracts";

/** Pure helpers for the live progress list and the street charts, so they are tested without a DOM. */

export type StepId = "locate" | "street" | "reviews" | "ads" | "web";
export type StepEvent = Extract<StreetProgress, { type: "step" }>;
export interface StepView {
  id: StepId;
  title: string;
  hindi: string;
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
/** Steps that always run; the web step appears only when the server reads the web (it has a Firecrawl key). */
const ALWAYS: StepId[] = ["locate", "street", "reviews", "ads"];

export const emptyProgress = (): Progress => ({
  steps: ALWAYS.map((id) => ({ id, title: TITLES[id][0], hindi: TITLES[id][1], state: "waiting" })),
  places: [],
  phrases: [],
  checking: [],
  sites: [],
});

/** Fold one streamed event into the progress shown on screen. */
export function applyStep(p: Progress, e: StepEvent): Progress {
  const state: StepView["state"] = e.state === "start" ? "running" : e.state;
  const known = p.steps.some((s) => s.id === e.step) ? p.steps : [...p.steps.slice(0, 1), { id: e.step, title: TITLES[e.step][0], hindi: TITLES[e.step][1], state: "waiting" as const }, ...p.steps.slice(1)];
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
