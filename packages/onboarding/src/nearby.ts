/**
 * Every shop mapped within 500 m of the shop, from OpenStreetMap (free, public, no key), grouped into the kinds an owner
 * names: kirana, mithai, kapda, medical... Google Maps shows the shop's own category; this shows the whole street.
 * OSM coverage in Indian towns is uneven: a low count means "few mapped", never "few shops", and the card says so.
 * Tries several public Overpass servers in turn (one may be busy or block a network). Never throws.
 */
export const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

export type NearbyKind = "kirana" | "food" | "mithai" | "bakery" | "kapda" | "medical" | "dairy" | "sabzi" | "salon" | "mobile" | "other";
export const NEARBY_LABEL: Record<NearbyKind, string> = {
  kirana: "Kirana & general", food: "Food & chai", mithai: "Mithai", bakery: "Bakery", kapda: "Kapda & tailor", medical: "Medical",
  dairy: "Dairy", sabzi: "Sabzi & fruit", salon: "Salon", mobile: "Mobile & electronics", other: "Other shops",
};
export interface Nearby { radiusM: number; source: "OpenStreetMap"; url: string; total: number; counts: Array<{ kind: NearbyKind; label: string; count: number }> }

export function kindOf(tags: Record<string, string | undefined>): NearbyKind | null {
  const shop = tags.shop;
  const amenity = tags.amenity;
  if (amenity === "pharmacy" || shop === "chemist" || shop === "medical_supply") return "medical";
  if (amenity && ["restaurant", "fast_food", "cafe", "food_court"].includes(amenity)) return "food";
  if (!shop) return null;
  if (["convenience", "supermarket", "general", "grocery", "variety_store", "kiosk", "wholesale"].includes(shop)) return "kirana";
  if (["confectionery", "pastry", "sweets", "chocolate"].includes(shop)) return "mithai";
  if (shop === "bakery") return "bakery";
  if (["clothes", "tailor", "fabric", "boutique", "fashion", "shoes", "textiles", "sewing"].includes(shop)) return "kapda";
  if (shop === "dairy") return "dairy";
  if (["greengrocer", "farm", "fruit", "vegetables"].includes(shop)) return "sabzi";
  if (["hairdresser", "beauty", "cosmetics"].includes(shop)) return "salon";
  if (["mobile_phone", "electronics", "computer", "telecommunication"].includes(shop)) return "mobile";
  return "other";
}

export const overpassQuery = (lat: number, lng: number, r: number) => {
  const a = `(around:${r},${lat.toFixed(6)},${lng.toFixed(6)})`;
  return `[out:json][timeout:8];(nwr["shop"]${a};nwr["amenity"~"^(restaurant|fast_food|cafe|food_court|pharmacy)$"]${a};);out tags 400;`;
};

/** Count Overpass elements by kind. Pure, so tested. */
export function summariseNearby(elements: ReadonlyArray<{ tags?: Record<string, string> }>, radiusM: number, lat: number, lng: number): Nearby {
  const counts = new Map<NearbyKind, number>();
  for (const e of elements) { const k = kindOf(e.tags ?? {}); if (k) counts.set(k, (counts.get(k) ?? 0) + 1); }
  const list = [...counts].map(([kind, count]) => ({ kind, label: NEARBY_LABEL[kind], count })).sort((a, b) => b.count - a.count);
  return { radiusM, source: "OpenStreetMap", url: `https://www.openstreetmap.org/#map=17/${lat.toFixed(5)}/${lng.toFixed(5)}`, total: list.reduce((s, c) => s + c.count, 0), counts: list };
}

export async function nearbyShops(o: { lat: number; lng: number; radiusM?: number; fetchImpl?: typeof fetch; signal?: AbortSignal; endpoints?: string[] }): Promise<Nearby | undefined> {
  const r = o.radiusM ?? 500;
  const f = o.fetchImpl ?? fetch;
  for (const url of o.endpoints ?? OVERPASS) {
    try {
      const signal = o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(6000)]) : AbortSignal.timeout(6000);
      const res = await f(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "Scout/1.0 (github.com/charan-rathore/scout)" }, body: `data=${encodeURIComponent(overpassQuery(o.lat, o.lng, r))}`, signal });
      if (!res.ok) continue;
      const json = (await res.json().catch(() => null)) as { elements?: Array<{ tags?: Record<string, string> }> } | null;
      if (!json || !Array.isArray(json.elements)) continue; // an HTML error page or a "banned" notice: try the next server
      return summariseNearby(json.elements, r, o.lat, o.lng);
    } catch { /* next server */ }
  }
  return undefined;
}
