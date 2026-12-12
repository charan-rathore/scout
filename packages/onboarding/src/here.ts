/**
 * "Main abhi dukaan pe hoon": the owner shares the phone's GPS and Scout lists the shops at that spot, nearest first, so
 * finding the shop is one tap instead of a Google Maps link. Three sources, read at once:
 *   - OpenStreetMap's reverse geocoder names the area ("Civil Lines, Bareilly") from the point;
 *   - OpenStreetMap shops mapped within 150 m, many of them missing from Google Maps;
 *   - Google Maps (through the research tools) for shops in that area, kept only when they are within 500 m.
 * An IP address cannot do this: in India it places a phone at the operator's city hub, often tens of kilometres away.
 * Never throws for a source that fails; an empty list means "not found here", and the page then asks for the name.
 */
import type { OnboardingTools, PlaceRow } from "./tools.js";
import { OVERPASS } from "./nearby.js";

export interface HereShop {
  title: string;
  category?: string;
  address?: string;
  rating?: number;
  lat: number;
  lng: number;
  distanceM: number;
  source: "Google Maps" | "OpenStreetMap";
  mapsUrl?: string;
}
export interface ShopsHere { lat: number; lng: number; area?: string; shops: HereShop[]; sources: string[] }

/** Great-circle distance in metres. */
export function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6_371_000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const UA = { "user-agent": "Scout/1.0 (github.com/charan-rathore/scout)", "accept-language": "en-IN,en" };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, " ").trim();

/** "Civil Lines, Bareilly" from a Nominatim address. Pure, so tested. */
export function areaFromAddress(a: Record<string, string | undefined> | undefined): string | undefined {
  if (!a) return undefined;
  const local = a.neighbourhood ?? a.suburb ?? a.quarter ?? a.road ?? a.hamlet;
  const town = a.city ?? a.town ?? a.village ?? a.city_district ?? a.county ?? a.state_district;
  const parts = [local, town].filter((x): x is string => !!x && x.length < 60);
  return parts.length ? [...new Set(parts)].join(", ") : undefined;
}

/** Named OSM shops from Overpass elements (nodes carry lat/lon, ways and areas a centre). Pure, so tested. */
export function osmShops(elements: ReadonlyArray<{ lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }>, at: { lat: number; lng: number }): HereShop[] {
  return elements.flatMap((e) => {
    const t = e.tags ?? {};
    const title = t["name:en"] ?? t.name;
    const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
    if (!title || lat === undefined || lng === undefined) return [];
    const category = (t.shop ?? t.amenity ?? "").replace(/_/g, " ") || undefined;
    const street = [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ");
    return [{ title, ...(category ? { category } : {}), ...(street ? { address: street } : {}), lat, lng, distanceM: Math.round(metresBetween(at, { lat, lng })), source: "OpenStreetMap" as const }];
  });
}

/** Merge both lists: a shop on both keeps its Google Maps row (it has the link the report needs). Nearest first. */
export function mergeHere(google: HereShop[], osm: HereShop[], limit = 8): HereShop[] {
  const seen = new Set(google.map((g) => norm(g.title)));
  return [...google, ...osm.filter((o) => !seen.has(norm(o.title)))].sort((a, b) => a.distanceM - b.distanceM).slice(0, limit);
}

async function reverse(lat: number, lng: number, f: typeof fetch, signal: AbortSignal) {
  try {
    const u = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&addressdetails=1&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}`;
    const res = await f(u, { headers: UA, signal });
    if (!res.ok) return undefined;
    const j = (await res.json().catch(() => null)) as { address?: Record<string, string> } | null;
    return areaFromAddress(j?.address);
  } catch {
    return undefined;
  }
}

async function overpassNamed(lat: number, lng: number, r: number, f: typeof fetch, signal: AbortSignal) {
  const a = `(around:${r},${lat.toFixed(6)},${lng.toFixed(6)})`;
  const q = `[out:json][timeout:6];(nwr["shop"]["name"]${a};nwr["amenity"~"^(restaurant|fast_food|cafe|pharmacy)$"]["name"]${a};);out center tags 80;`;
  for (const url of OVERPASS) {
    try {
      const res = await f(url, { method: "POST", headers: { ...UA, "content-type": "application/x-www-form-urlencoded" }, body: `data=${encodeURIComponent(q)}`, signal });
      if (!res.ok) continue;
      const j = (await res.json().catch(() => null)) as { elements?: Parameters<typeof osmShops>[0] } | null;
      if (j && Array.isArray(j.elements)) return osmShops(j.elements, { lat, lng });
    } catch { /* next server */ }
  }
  return [];
}

const mapsUrlOf = (p: PlaceRow) =>
  p.placeId ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.title)}&query_place_id=${encodeURIComponent(p.placeId)}` : p.cid ? `https://maps.google.com/?cid=${p.cid}` : undefined;

export async function shopsHere(o: { lat: number; lng: number; tools?: Pick<OnboardingTools, "mapsSearch">; open?: boolean; fetchImpl?: typeof fetch; signal?: AbortSignal; maxM?: number }): Promise<ShopsHere> {
  const f = o.fetchImpl ?? fetch;
  const maxM = o.maxM ?? 500;
  const signal = o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(9000)]) : AbortSignal.timeout(9000);
  const at = { lat: o.lat, lng: o.lng };
  const sources: string[] = [];
  // OpenStreetMap is only read live (`open`); replay and tests stay offline
  const areaP = o.open ? reverse(o.lat, o.lng, f, signal) : Promise.resolve(undefined);
  const osmP = o.open ? overpassNamed(o.lat, o.lng, 150, f, signal) : Promise.resolve([] as HereShop[]);
  const area = await areaP;
  const googleP = o.tools
    ? o.tools
        .mapsSearch(area ? `shops in ${area}` : `shops near ${o.lat.toFixed(5)},${o.lng.toFixed(5)}`, signal)
        .then((r) =>
          r.places.flatMap((p): HereShop[] => {
            if (typeof p.lat !== "number" || typeof p.lng !== "number") return [];
            const d = Math.round(metresBetween(at, { lat: p.lat, lng: p.lng }));
            if (d > maxM) return [];
            const url = mapsUrlOf(p);
            return [{ title: p.title, ...(p.category ? { category: p.category } : {}), ...(p.address ? { address: p.address } : {}), ...(p.rating ? { rating: p.rating.value } : {}), lat: p.lat, lng: p.lng, distanceM: d, source: "Google Maps", ...(url ? { mapsUrl: url } : {}) }];
          }),
        )
        .catch(() => [] as HereShop[])
    : Promise.resolve([] as HereShop[]);
  const [google, osm] = await Promise.all([googleP, osmP]);
  if (area) sources.push("OpenStreetMap address");
  if (google.length) sources.push("Google Maps");
  if (osm.length) sources.push("OpenStreetMap shops");
  return { lat: o.lat, lng: o.lng, ...(area ? { area } : {}), shops: mergeHere(google, osm), sources };
}
