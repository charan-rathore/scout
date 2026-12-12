/**
 * The visitor's own neighbourhood, for the street drawn behind the page: real road names and real shop names around
 * the city the visitor is in, so a visitor in Bengaluru sees Bengaluru's roads, not Bareilly's.
 *
 * The point comes from the hosting platform's IP location (city level, no permission prompt, nothing stored), and the
 * names from OpenStreetMap's public Overpass API: free, no key. One query; a miss just leaves the drawn defaults.
 */
export type NearShop = { name: string; kind: string; hi: string };
export type Near = { city: string | null; roads: string[]; shops: NearShop[] };

const KINDS: Array<[RegExp, string, string]> = [
  [/^(supermarket|convenience|general|grocery|variety_store)$/, "kirana", "किराना"],
  [/^(confectionery|sweets|pastry|chocolate)$/, "mithai", "मिठाई"],
  [/^bakery$/, "bakery", "बेकरी"],
  [/^(cafe|tea|coffee)$/, "chai", "चाय"],
  [/^(pharmacy|chemist|medical_supply)$/, "medical", "दवाई"],
  [/^dairy$/, "dairy", "डेयरी"],
  [/^(clothes|tailor|fabric|boutique|sewing)$/, "kapda", "कपड़ा"],
  [/^(restaurant|fast_food|food_court)$/, "khana", "खाना"],
  [/^(greengrocer|vegetables)$/, "sabzi", "सब्ज़ी"],
  [/^(mobile_phone|electronics)$/, "mobile", "मोबाइल"],
];

const short = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1).trimEnd() + "…");
const latin = (s: string) => /[A-Za-z]{3}/.test(s);

/** Overpass elements to a few road names and shop names. Pure, so tested. */
export function parseNear(elements: ReadonlyArray<{ type?: string; tags?: Record<string, string> }>, city: string | null): Near {
  const roads: string[] = [];
  const shops: NearShop[] = [];
  const seen = new Set<string>();
  for (const e of elements) {
    const t = e.tags ?? {};
    const name = (t["name:en"] ?? t.name ?? "").trim();
    if (!name || !latin(name) || seen.has(name.toLowerCase())) continue;
    if (t.highway) {
      if (roads.length < 4 && name.length <= 24) { roads.push(name); seen.add(name.toLowerCase()); }
      continue;
    }
    const raw = (t.shop ?? t.amenity ?? "").toLowerCase();
    const k = KINDS.find(([re]) => re.test(raw));
    if (shops.length < 12) { shops.push({ name: short(name, 16), kind: k?.[1] ?? "dukaan", hi: k?.[2] ?? "दुकान" }); seen.add(name.toLowerCase()); }
  }
  return { city, roads, shops };
}

export async function nearMe(o: { lat: number; lng: number; city: string | null; fetchImpl?: typeof fetch; signal?: AbortSignal }): Promise<Near> {
  const f = o.fetchImpl ?? fetch;
  const at = `${o.lat.toFixed(4)},${o.lng.toFixed(4)}`;
  const q = `[out:json][timeout:8];(` +
    `way(around:1500,${at})[highway~"^(trunk|primary|secondary|tertiary)$"][name];` +
    `node(around:1000,${at})[shop][name];` +
    `node(around:1000,${at})[amenity~"^(cafe|pharmacy|restaurant|fast_food)$"][name];` +
    `);out tags 120;`;
  const signal = o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(9000)]) : AbortSignal.timeout(9000);
  try {
    const r = await f("https://overpass-api.de/api/interpreter", { method: "POST", body: new URLSearchParams({ data: q }), signal });
    if (!r.ok) return { city: o.city, roads: [], shops: [] };
    const j = (await r.json()) as { elements?: Array<{ type?: string; tags?: Record<string, string> }> };
    return parseNear(j.elements ?? [], o.city);
  } catch {
    return { city: o.city, roads: [], shops: [] };
  }
}
