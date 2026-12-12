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
export interface Nearby { radiusM: number; source: "OpenStreetMap"; url: string; total: number; counts: Array<{ kind: NearbyKind; label: string; count: number }>; drivers?: Driver[] }

/**
 * What brings people past the shop: the places a crowd comes from, each with what it means for the owner's day.
 * Mapped places only, read from the same Overpass call; a hint is a pattern, never a promise of footfall.
 */
export type DriverKind = "school" | "college" | "worship" | "hospital" | "transit" | "office" | "market" | "bank";
export interface Driver { kind: DriverKind; label: { en: string; hi: string }; count: number; hint: { en: string; hi: string } }
export const DRIVERS: Record<DriverKind, Omit<Driver, "kind" | "count">> = {
  school: { label: { en: "Schools", hi: "स्कूल" }, hint: { en: "Parents and kids pass at drop-off and around 1 to 3 pm: keep small packs and tiffin items at the front then.", hi: "सुबह छुट्टी और दोपहर 1 से 3 बजे बच्चे-माता-पिता गुज़रते हैं: तब छोटे पैक और टिफ़िन वाली चीज़ें आगे रखिए।" } },
  college: { label: { en: "Colleges", hi: "कॉलेज" }, hint: { en: "Students: price-led, evening crowd, they find shops on Instagram first.", hi: "विद्यार्थी: दाम देखकर लेते हैं, शाम को आते हैं, पहले Instagram पर ढूँढते हैं।" } },
  worship: { label: { en: "Temples, mosques, gurdwaras", hi: "मंदिर, मस्जिद, गुरुद्वारे" }, hint: { en: "Festival and weekly-prayer days bring a rush: prasad, flowers and sweets sell on those mornings.", hi: "त्योहार और हफ़्ते के पूजा वाले दिन भीड़ आती है: उन सुबह प्रसाद, फूल और मिठाई बिकती है।" } },
  hospital: { label: { en: "Hospitals and clinics", hi: "अस्पताल, क्लिनिक" }, hint: { en: "Visitors all day who need fast, ready food, fruit and water near the gate.", hi: "दिन भर मरीज़ों के साथ वाले आते हैं: तैयार खाना, फल और पानी गेट के पास चाहिए।" } },
  transit: { label: { en: "Bus and train stops", hi: "बस, रेल स्टॉप" }, hint: { en: "Commuters at 8 to 10 am and 6 to 8 pm: quick, grab-and-go items win.", hi: "सुबह 8-10 और शाम 6-8 आने-जाने वाले: जल्दी लेकर जाने वाली चीज़ें चलती हैं।" } },
  office: { label: { en: "Offices", hi: "दफ़्तर" }, hint: { en: "Lunch and the 4 pm tea break: combos and bulk orders for a team.", hi: "दोपहर का खाना और 4 बजे की चाय: कॉम्बो और पूरी टीम के ऑर्डर।" } },
  market: { label: { en: "Markets", hi: "बाज़ार" }, hint: { en: "Shoppers already comparing prices: show your price and what's different on the board.", hi: "लोग पहले से दाम मिला रहे हैं: बोर्ड पर अपना दाम और अपनी ख़ासियत लिखिए।" } },
  bank: { label: { en: "Banks and ATMs", hi: "बैंक, ATM" }, hint: { en: "People with cash in hand, busiest at the start of the month.", hi: "हाथ में नकद वाले लोग, महीने की शुरुआत में ज़्यादा।" } },
};

/** The driver an OSM element is, if any. Pure, so tested. */
export function driverOf(tags: Record<string, string | undefined>): DriverKind | null {
  const a = tags.amenity;
  if (a === "school" || a === "kindergarten") return "school";
  if (a === "college" || a === "university") return "college";
  if (a === "place_of_worship") return "worship";
  if (a === "hospital" || a === "clinic" || a === "doctors") return "hospital";
  if (a === "bus_station" || tags.highway === "bus_stop" || tags.railway === "station" || tags.railway === "halt" || tags.public_transport === "station") return "transit";
  if (a === "marketplace") return "market";
  if (a === "bank" || a === "atm") return "bank";
  if (tags.office) return "office";
  return null;
}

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
  // one call for both: the shops, and the places that bring people past them
  return `[out:json][timeout:8];(nwr["shop"]${a};nwr["amenity"~"^(restaurant|fast_food|cafe|food_court|pharmacy|school|kindergarten|college|university|place_of_worship|hospital|clinic|doctors|bus_station|marketplace|bank|atm)$"]${a};node["highway"="bus_stop"]${a};nwr["railway"~"^(station|halt)$"]${a};nwr["office"]${a};);out tags 600;`;
};

/** Count Overpass elements by kind. Pure, so tested. */
export function summariseNearby(elements: ReadonlyArray<{ tags?: Record<string, string> }>, radiusM: number, lat: number, lng: number): Nearby {
  const counts = new Map<NearbyKind, number>();
  const drive = new Map<DriverKind, number>();
  for (const e of elements) {
    const t = e.tags ?? {};
    const d = driverOf(t);
    if (d) { drive.set(d, (drive.get(d) ?? 0) + 1); continue; }
    const k = kindOf(t);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const list = [...counts].map(([kind, count]) => ({ kind, label: NEARBY_LABEL[kind], count })).sort((a, b) => b.count - a.count);
  const drivers = [...drive].map(([kind, count]) => ({ kind, count, ...DRIVERS[kind] })).sort((a, b) => b.count - a.count);
  return { radiusM, source: "OpenStreetMap", url: `https://www.openstreetmap.org/#map=17/${lat.toFixed(5)}/${lng.toFixed(5)}`, total: list.reduce((s, c) => s + c.count, 0), counts: list, ...(drivers.length ? { drivers } : {}) };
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
