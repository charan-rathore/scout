import type { PlaceRow } from "./tools.js";
import { norm } from "./verify.js";
import { distanceKm } from "./outreach.js";

/** India-only evidence policy, not a customer catchment or universal taxonomy. */
export const INDIA_PEER_POLICY = { minRatedPeers: 3, fallbackDistanceKm: 2 } as const;
/**
 * Google labels one kind of shop many ways ("Sweet shop", "Sweets shop", "Mithai shop", "Confectionery"). Only when the exact
 * primary category gives too few peers do we compare canonical categories. Small, explicit, India-first; not a taxonomy.
 */
const CANON: Array<[RegExp, string]> = [
  [/\b(?:sweets?|mithai|confectioner(?:y|s)|halwai|sweet meats?)\b/, "sweets"],
  [/\b(?:kirana|grocery|groceries|provision|general store|convenience)\b/, "grocery"],
  [/\b(?:cafe|coffee shop|coffee house|tea house|chai)\b/, "cafe"],
  [/\b(?:bakery|bakeries|cake shop|patisserie)\b/, "bakery"],
  [/\b(?:salon|beauty parlou?r|hair salon|barber(?: shop)?|unisex salon)\b/, "salon"],
  [/\b(?:pharmacy|chemist|medical store|drug store)\b/, "pharmacy"],
  [/\b(?:tailor|tailors|boutique|ladies tailor|fashion designer)\b/, "tailor"],
  [/\b(?:restaurant|dhaba|eatery|family restaurant)\b/, "restaurant"],
];
const canon = (c?: string) => { const l = label(c); return l ? CANON.find(([re]) => re.test(l))?.[1] : undefined; };
const canonSet = (p: PlaceRow) => new Set([p.category, ...(p.additionalCategories ?? [])].flatMap(c => canon(c) ?? []));
type Listed = { p: PlaceRow; rank: number; ids: string[] };
// Fold Latin accents (café/cafe) without stripping Indic vowel marks.
const label = (s?: string) => norm((s ?? "").normalize("NFD").replace(/(\p{Script=Latin})\p{M}+/gu, "$1"));
export const pinOf = (address?: string) => /(?:^|[\s,])([1-9]\d{2}\s?\d{3})(?:\s*,?\s*India)?\s*$/i.exec(address ?? "")?.[1]?.replace(/\s/g, "");
const stable = (p: PlaceRow) => [p.placeId ? "place:" + p.placeId : "", p.cid ? "cid:" + p.cid : ""].filter(Boolean);
export const matchesListing = (a: Listed, b: PlaceRow) => a.ids.some(id => stable(b).includes(id));
function coords(p: PlaceRow): { lat: number; lng: number } | undefined {
  return typeof p.lat === "number" && typeof p.lng === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && (p.lat !== 0 || p.lng !== 0) ? { lat: p.lat, lng: p.lng } : undefined;
}
/** Keep first provider position; duplicates may share either stable identifier. */
export function distinctListings(rows: readonly PlaceRow[]): Listed[] {
  // Union duplicate aliases even if a bridging row arrives later than both original rows.
  const parents = rows.map((_, i) => i);
  const root = (i: number): number => {
    while (parents[i] !== i) { parents[i] = parents[parents[i]!]!; i = parents[i]!; }
    return i;
  };
  const owners = new Map<string, number>();
  rows.forEach((p, i) => {
    for (const id of stable(p)) {
      const prior = owners.get(id);
      if (prior === undefined) owners.set(id, i);
      else {
        const a = root(i), b = root(prior);
        parents[Math.max(a,b)] = Math.min(a,b);
      }
    }
  });
  const groups = new Map<number, Listed>();
  rows.forEach((p,i) => {
    const k = root(i);
    const have = groups.get(k);
    if (have) have.ids = [...new Set([...have.ids, ...stable(p)])];
    else groups.set(k, { p, rank: i + 1, ids: stable(p) });
  });
  return [...groups.values()];
}

export function localPeers(shop: PlaceRow, rows: readonly Listed[], limit: number) {
  const pin = pinOf(shop.address);
  const category = label(shop.category);
  const city = label(shop.city);
  const origin = coords(shop);
  const scope = !stable(shop).length ? undefined : pin ? "PIN " + pin : city && origin ? "same city, within 2 km straight-line" : undefined;
  const addressKey = (p: PlaceRow) => p.address && label(p.title) ? label(p.title) + "|" + label(p.address) : undefined;
  const ownAddress = addressKey(shop);
  const shopCanon = canonSet(shop);
  const pick = (sameCategory: (p: PlaceRow) => boolean) => {
    const seen = new Set(ownAddress ? [ownAddress] : []);
    return rows.filter(row => {
      const { p } = row;
      if (!category || !scope || !row.ids.length || matchesListing(row, shop) || !sameCategory(p)) return false;
      const otherCity = label(p.city);
      if (city && otherCity && city !== otherCity) return false;
      if (pin) {
        if (pinOf(p.address) !== pin) return false;
      } else {
        const other = coords(p);
        if (!origin || !other || !city || otherCity !== city || !(distanceKm(origin, other) <= INDIA_PEER_POLICY.fallbackDistanceKm)) return false;
      }
      const key = addressKey(p);
      if (key && seen.has(key)) return false;
      if (key) seen.add(key);
      return true;
    });
  };
  let candidates = pick(p => label(p.category) === category);
  let categoryMatch: "exact" | "related" = "exact";
  if (candidates.length < INDIA_PEER_POLICY.minRatedPeers && shopCanon.size) {
    const related = pick(p => label(p.category) === category || [...canonSet(p)].some(c => shopCanon.has(c)));
    if (related.length > candidates.length) { candidates = related; categoryMatch = "related"; }
  }
  return { scope, categoryMatch, eligible: candidates.length, peers: candidates.slice(0, Math.max(0, limit)) };
}
const median = (xs: number[]) => {
  const s = [...xs].sort((a,b) => a-b);
  const i = Math.floor(s.length / 2);
  return s.length % 2 ? s[i]! : (s[i-1]! + s[i]!) / 2;
};
export function peerBenchmark(peers: readonly Pick<PlaceRow, "rating">[]) {
  const counts = peers.flatMap(p => p.rating && Number.isSafeInteger(p.rating.count) && p.rating.count >= 0 ? [p.rating.count] : []);
  const ratings = peers.flatMap(p => p.rating && Number.isSafeInteger(p.rating.count) && p.rating.count > 0 &&
    Number.isFinite(p.rating.value) && p.rating.value >= 1 && p.rating.value <= 5 ? [p.rating.value] : []);
  return {
    countCoverage: counts.length, ratingCoverage: ratings.length,
    reviewMedian: counts.length >= INDIA_PEER_POLICY.minRatedPeers ? median(counts) : undefined,
    ratingMedian: ratings.length >= INDIA_PEER_POLICY.minRatedPeers ? median(ratings) : undefined,
  };
}

/**
 * Where one shop sits among comparable peers, from valid counts only (missing is never zero). Ties are not counted as beaten.
 * `toMedian` is the extra reviews needed to reach the peer median: a concrete, checkable target, not a promise of rank or sales.
 */
export function standing(own: number, peerCounts: readonly number[]) {
  const valid = peerCounts.filter(n => Number.isSafeInteger(n) && n >= 0);
  if (!Number.isSafeInteger(own) || own < 0 || valid.length < INDIA_PEER_POLICY.minRatedPeers) return undefined;
  const med = median(valid);
  return { beats: valid.filter(n => n < own).length, of: valid.length, toMedian: Math.max(0, Math.ceil(med - own)) };
}
