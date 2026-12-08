import type { PlaceRow } from "./tools.js";
import { norm } from "./verify.js";
import { distanceKm } from "./outreach.js";

/** India-only evidence policy, not a customer catchment or universal taxonomy. */
export const INDIA_PEER_POLICY = { minRatedPeers: 3, fallbackDistanceKm: 2 } as const;
type Listed = { p: PlaceRow; rank: number; ids: string[] };
// Fold Latin accents (café/cafe) without stripping Indic vowel marks.
const label = (s?: string) => norm((s ?? "").normalize("NFD").replace(/(\p{Script=Latin})\p{M}+/gu, "$1"));
export const pinOf = (address?: string) => /(?:^|[\s,])([1-9]\d{5})(?:\s*,?\s*India)?\s*$/i.exec(address ?? "")?.[1];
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
  const seenAddress = new Set<string>();
  const addressKey = (p: PlaceRow) => p.address && label(p.title) ? label(p.title) + "|" + label(p.address) : undefined;
  const ownAddress = addressKey(shop);
  if (ownAddress) seenAddress.add(ownAddress);
  const candidates = rows.filter(row => {
    const { p } = row;
    if (!category || !scope || !row.ids.length || matchesListing(row, shop) || label(p.category) !== category) return false;
    const otherCity = label(p.city);
    if (city && otherCity && city !== otherCity) return false;
    if (pin) {
      if (pinOf(p.address) !== pin) return false;
    } else {
      const other = coords(p);
      if (!origin || !other || !city || otherCity !== city || !(distanceKm(origin, other) <= INDIA_PEER_POLICY.fallbackDistanceKm)) return false;
    }
    const key = addressKey(p);
    if (key && seenAddress.has(key)) return false;
    if (key) seenAddress.add(key);
    return true;
  });
  return { scope, eligible: candidates.length, peers: candidates.slice(0, Math.max(0, limit)) };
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
