import { randomUUID } from "node:crypto";
import { StreetReport, type StreetFinding, type StreetPhrase, type StreetPlace } from "@scout/contracts";
import { LinkError, parseLink, resolveMapsShortLink } from "./links.js";
import { findListing, nameMatches } from "./profile.js";
import type { AdRow, OnboardingTools, PlaceRow, Review } from "./tools.js";
import { norm } from "./verify.js";

/**
 * The Gali Report: one shop against its street, for an owner who has never been shown it. Fixed rules compute every number and
 * every sentence from what the tools returned; no model is asked for a fact. That keeps it cheap (about $0.01 to $0.08 a shop),
 * fast, and safe to show to someone who has not signed in.
 */

export interface StreetReportOptions {
  /** A Google Maps link, or the shop's name and area as text. */
  query: string;
  tools: OnboardingTools;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  now?: () => Date;
  /** Rivals listed (default 10). */
  maxRivals?: number;
  /** Rivals, nearest first, checked for live Meta ads; each check is one paid call (default 5). */
  adsChecks?: number;
  maxReviews?: number;
}

const placeKey = (p: Pick<PlaceRow, "placeId" | "cid" | "title">) => p.placeId ?? p.cid ?? norm(p.title);
const samePlace = (a: PlaceRow, b: PlaceRow) =>
  Boolean((a.placeId && a.placeId === b.placeId) || (a.cid && a.cid === b.cid) || (!a.placeId && !a.cid && norm(a.title) === norm(b.title)));
const mapsUrlOf = (p: PlaceRow) =>
  p.placeId ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.title)}&query_place_id=${encodeURIComponent(p.placeId)}` : p.cid ? `https://maps.google.com/?cid=${p.cid}` : undefined;
const adsLibraryUrl = (name: string) =>
  `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=IN&q=${encodeURIComponent(name)}&search_type=keyword_unordered`;
const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const fmtInt = (n: number) => n.toLocaleString("en-IN");
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/**
 * The area to search, from a listing's address: the last two parts before the state and PIN, e.g.
 * "12, 12th Main Rd, Indiranagar, Bengaluru, Karnataka 560038" -> "Indiranagar, Bengaluru". Falls back to the city.
 */
export function areaOf(place: Pick<PlaceRow, "address" | "city">): string | undefined {
  const parts = (place.address ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .filter((p) => !/\b\d{6}\b/.test(p) && !/^india$/i.test(p) && !/^\d+[a-z]?$/i.test(p));
  const tail = parts.slice(-2).filter((p) => !/^(no\.?|shop|plot|#)\s*\d/i.test(p));
  if (tail.length) return tail.join(", ");
  return place.city;
}

/** The Google Maps search that shows the shop's street: its category in its area. */
export function streetSearch(place: PlaceRow): string {
  const what = place.category ?? "Shops";
  const where = areaOf(place);
  return where ? `${what} in ${where}` : what;
}

/* ------------------------------------------------------------ customers' words */

const STOP = new Set(
  `a an the and or but if so to of in on at by for with from as is are was were be been being it its this that these those i me my we our you your he she they them
   their his her there here very really just also too much more most many some any all no not only than then when what which who how why can could will would should
   shall may might must do does did done have has had get got go went come came one two three time times day days visit visited place shop store
   good nice great best awesome excellent amazing superb wonderful fantastic perfect lovely love loved like liked ok okay fine well
   hai hain ka ki ke ko se me mein bhi aur ya par pe tha thi the toh to bahut bohot accha acha achha bhot ek kuch nahi nhi na jo yeh ye woh wo
   staff people guys sir mam`
    .split(/\s+/)
    .filter(Boolean),
);
/** A phrase must come from at least this many different reviews: one customer's words are an anecdote. */
const MIN_REVIEWS_FOR_PHRASE = 2;

const tokens = (text: string) => norm(text).split(" ").filter((t) => t.length > 1 && !/^\d+$/.test(t));

/**
 * Phrases the shop's customers keep using, counted once per review. Two-word phrases first (they say what, "filter coffee"),
 * then single words not already inside a chosen pair. A phrase whose reviews average 2.5 stars or less is a complaint.
 */
export function customerPhrases(reviews: readonly Review[], limit = 6): StreetPhrase[] {
  type Tally = { reviews: number[] };
  const pairs = new Map<string, Tally>();
  const words = new Map<string, Tally>();
  reviews.forEach((r, i) => {
    const seenPairs = new Set<string>();
    const seenWords = new Set<string>();
    // Within a sentence, filler words are dropped and the words that carry meaning are paired: "the service was very slow" -> "service slow".
    for (const sentence of r.text.split(/[.!?\n]+/)) {
      const t = tokens(sentence).filter((w) => !STOP.has(w));
      t.forEach((a, k) => {
        if (a.length >= 4) seenWords.add(a);
        const b = t[k + 1];
        if (b) seenPairs.add(`${a} ${b}`);
      });
    }
    for (const p of seenPairs) (pairs.get(p) ?? pairs.set(p, { reviews: [] }).get(p)!).reviews.push(i);
    for (const w of seenWords) (words.get(w) ?? words.set(w, { reviews: [] }).get(w)!).reviews.push(i);
  });

  const rank = (m: Map<string, Tally>, min: number) =>
    [...m.entries()].filter(([, v]) => v.reviews.length >= min).sort((x, y) => y[1].reviews.length - x[1].reviews.length || x[0].localeCompare(y[0]));

  const chosen: Array<[string, Tally]> = [];
  for (const entry of rank(pairs, MIN_REVIEWS_FOR_PHRASE)) {
    if (chosen.length >= limit) break;
    chosen.push(entry);
  }
  const inPairs = new Set(chosen.flatMap(([p]) => p.split(" ")));
  for (const entry of rank(words, MIN_REVIEWS_FOR_PHRASE)) {
    if (chosen.length >= limit) break;
    if (!inPairs.has(entry[0])) chosen.push(entry);
  }

  return chosen
    .map(([phrase, { reviews: idx }]): StreetPhrase => {
      const rated = idx.map((i) => reviews[i]!.rating).filter((x): x is number => typeof x === "number");
      const meanRating = rated.length ? Math.round((rated.reduce((s, x) => s + x, 0) / rated.length) * 10) / 10 : undefined;
      const tone = meanRating === undefined ? "neutral" : meanRating <= 2.5 ? "complaint" : meanRating >= 4 ? "praise" : "neutral";
      // The shortest review that uses it reads best out loud.
      const example = idx.map((i) => reviews[i]!.text).sort((a, b) => a.length - b.length)[0]!;
      return { phrase, reviews: idx.length, ...(meanRating !== undefined ? { meanRating } : {}), tone, example: clip(example, 160) };
    })
    // More reviews first; at a tie a pair beats a single word, because it says what ("filter coffee", not "coffee").
    .sort((a, b) => b.reviews - a.reviews || b.phrase.split(" ").length - a.phrase.split(" ").length || a.phrase.localeCompare(b.phrase));
}

/* ------------------------------------------------------------ locating the shop */

async function locateShop(o: StreetReportOptions, spend: (r: { costMicro: number }) => void): Promise<{ shop: PlaceRow; viaText: boolean }> {
  const q = o.query.trim();
  const looksLikeLink = /^(https?:\/\/|www\.|maps\.app\.goo\.gl|goo\.gl\/maps|(maps\.)?google\.)/i.test(q);
  if (looksLikeLink) {
    let link = parseLink(q);
    if (link.kind === "maps" && link.short) link = parseLink(await resolveMapsShortLink(link.url, o.fetchImpl, 8000, o.signal));
    if (link.kind !== "maps") throw new LinkError("Paste the shop's Google Maps link, or type its name and area.");
    if (link.short) throw new LinkError("Could not read that Google Maps link.");
    const { place, found } = await findListing(o.tools, link, o.signal);
    spend(found);
    return { shop: place, viaText: false };
  }
  const found = await o.tools.mapsSearch(q, o.signal);
  spend(found);
  const name = q.split(",")[0]!.trim();
  const hit = found.places.find((p) => nameMatches(name, p.title));
  if (!hit) {
    throw new LinkError(
      found.places.length
        ? `Google Maps did not return a shop named "${clip(name, 60)}". Add its area, or paste its Google Maps link.`
        : "Google Maps found nothing for that. Add the area and city, or paste the shop's Google Maps link.",
    );
  }
  return { shop: hit, viaText: true };
}

/* ------------------------------------------------------------ the report */

const toStreetPlace = (p: PlaceRow, rank?: number): StreetPlace => ({
  title: p.title,
  ...(p.category ? { category: p.category } : {}),
  ...(p.address ? { address: p.address } : {}),
  ...(p.rating ? { rating: p.rating } : {}),
  ...(rank ? { rank } : {}),
  ...(mapsUrlOf(p) ? { mapsUrl: mapsUrlOf(p) } : {}),
});

/** An advertiser is this business only if its page name matches the listing's name (an ad search by name also finds other pages). */
const adsFor = (title: string, ads: readonly AdRow[]) => ads.filter((a) => nameMatches(title, a.pageName));

/** Identity only: no reviews, rivals, ads or model calls before the owner confirms. */
export async function lookupStreetShop(o: Pick<StreetReportOptions, "query" | "tools" | "fetchImpl" | "signal">) {
  const { shop } = await locateShop(o, () => {});
  return { mode: o.tools.mode, shop: toStreetPlace(shop) };
}

export async function buildStreetReport(o: StreetReportOptions): Promise<StreetReport> {
  const now = o.now ?? (() => new Date());
  const maxRivals = o.maxRivals ?? 10;
  const adsChecks = o.adsChecks ?? 5;
  let microUsd = 0;
  let calls = 0;
  const spend = (r: { costMicro: number }) => {
    microUsd += r.costMicro;
    calls += 1;
  };
  const notes: string[] = [];

  const { shop } = await locateShop(o, spend);
  const search = streetSearch(shop);

  // The street and the shop's reviews do not depend on each other.
  const ref = shop.placeId ?? shop.cid ?? shop.title;
  const [streetR, reviewsR] = await Promise.allSettled([o.tools.mapsSearch(search), o.tools.mapsReviews(ref, o.maxReviews ?? 40)]);
  if (streetR.status === "rejected") throw streetR.reason;
  spend(streetR.value);
  let reviews: Review[] = [];
  if (reviewsR.status === "fulfilled") {
    spend(reviewsR.value);
    reviews = reviewsR.value.reviews;
  } else {
    notes.push("The shop's reviews could not be read this time, so there are no customer phrases.");
  }

  const seen = new Set<string>();
  const street = streetR.value.places.filter((p) => {
    const k = placeKey(p);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const shopIndex = street.findIndex((p) => samePlace(p, shop));
  const shopRank = shopIndex >= 0 ? shopIndex + 1 : undefined;
  const rivalsRaw = street
    .map((p, i) => ({ p, rank: i + 1 }))
    .filter(({ p }) => !samePlace(p, shop))
    .slice(0, maxRivals);

  // Live Meta ads: the shop and its nearest rivals, one search each.
  const adState = new Map<string, { runs: boolean; count: number }>();
  if (o.tools.adsSearch && adsChecks > 0) {
    const toCheck = [shop, ...rivalsRaw.slice(0, adsChecks).map(({ p }) => p)];
    const results = await Promise.allSettled(toCheck.map((p) => o.tools.adsSearch!(p.title)));
    results.forEach((r, i) => {
      if (r.status !== "fulfilled") return;
      spend(r.value);
      const mine = adsFor(toCheck[i]!.title, r.value.ads);
      adState.set(placeKey(toCheck[i]!), { runs: mine.length > 0, count: mine.length });
    });
    const checked = adState.size - (adState.has(placeKey(shop)) ? 1 : 0);
    notes.push(`Meta ads were checked for the shop and its ${checked} nearest rivals, by name, in India's Ad Library.`);
  } else {
    notes.push("Meta ads were not checked in this run.");
  }
  const withAds = (p: PlaceRow, rank?: number): StreetPlace => {
    const a = adState.get(placeKey(p));
    return { ...toStreetPlace(p, rank), ...(a ? { runsMetaAds: a.runs, adCount: a.count, adsUrl: adsLibraryUrl(p.title) } : {}) };
  };
  const shopOut = withAds(shop, shopRank);
  const rivals = rivalsRaw.map(({ p, rank }) => withAds(p, rank));
  notes.push(`"Rank" is the order of one Google Maps search ("${search}") as the provider saw it, not a guarantee of what every customer sees.`);

  const phrases = customerPhrases(reviews);
  const findings: StreetFinding[] = [];
  const shopLink = shopOut.mapsUrl ? [{ label: `${shop.title} on Google Maps`, url: shopOut.mapsUrl }] : [{ label: `${shop.title} on Google Maps` }];
  const searchLink = { label: `Google Maps: ${search}`, url: `https://www.google.com/maps/search/${encodeURIComponent(search)}` };

  // 1. Where the shop shows up.
  if (shopRank) {
    findings.push({
      kind: "rank",
      text: `${shop.title} is #${shopRank} of ${street.length} on Google Maps for "${search}".`,
      spoken: shopRank <= 3
        ? `Google Maps pe "${search}" search karo toh aap ${shopRank} number pe aate ho. Achhi jagah hai, isko bachana hai.`
        : `Google Maps pe "${search}" search karo toh aap ${shopRank} number pe aate ho. Upar ${shopRank - 1} dukaanein hain.`,
      evidence: [searchLink],
    });
  } else {
    findings.push({
      kind: "rank",
      text: `${shop.title} is not in the first ${street.length} Google Maps results for "${search}".`,
      spoken: `Google Maps pe "${search}" search karo toh pehli ${street.length} dukaanon mein aapka naam nahi aata.`,
      evidence: [searchLink],
    });
  }

  // 2. Reviews: the street's leader by count, against the shop.
  const shopCount = shop.rating?.count ?? 0;
  const leader = rivalsRaw.map(({ p }) => p).filter((p) => p.rating).sort((a, b) => b.rating!.count - a.rating!.count)[0];
  if (leader?.rating && leader.rating.count > shopCount) {
    const times = shopCount > 0 ? leader.rating.count / shopCount : undefined;
    findings.push({
      kind: "reviews",
      text: times && times >= 1.5
        ? `${leader.title} has ${fmtInt(leader.rating.count)} Google reviews, ${times.toFixed(1)} times the shop's ${fmtInt(shopCount)}.`
        : `${leader.title} has ${fmtInt(leader.rating.count)} Google reviews; the shop has ${fmtInt(shopCount)}.`,
      spoken: `Sabse zyada reviews ${leader.title} ke paas hain: ${fmtInt(leader.rating.count)}. Aapke ${fmtInt(shopCount)} hain.`,
      evidence: [{ label: `${leader.title} on Google Maps`, ...(mapsUrlOf(leader) ? { url: mapsUrlOf(leader) } : {}) }, ...shopLink],
    });
  } else if (shopCount > 0 && rivalsRaw.length) {
    findings.push({
      kind: "reviews",
      text: `${shop.title} has more Google reviews (${fmtInt(shopCount)}) than any of its ${rivalsRaw.length} nearest rivals.`,
      spoken: `Aas-paas ki ${rivalsRaw.length} dukaanon mein sabse zyada reviews aapke hain: ${fmtInt(shopCount)}.`,
      evidence: [...shopLink, searchLink],
    });
  }

  // 3. Rating against the street's median.
  const rivalRatings = rivalsRaw.map(({ p }) => p.rating?.value).filter((v): v is number => typeof v === "number");
  const med = median(rivalRatings);
  if (shop.rating && med !== undefined && Math.abs(shop.rating.value - med) >= 0.2) {
    const above = shop.rating.value > med;
    findings.push({
      kind: "rating",
      text: `Rated ${shop.rating.value.toFixed(1)}, against a street median of ${med.toFixed(1)} over ${rivalRatings.length} rivals.`,
      spoken: above
        ? `Aapki rating ${shop.rating.value.toFixed(1)} hai, gali ki ${med.toFixed(1)} se upar. Yeh reel mein dikhana chahiye.`
        : `Aapki rating ${shop.rating.value.toFixed(1)} hai, gali ki ${med.toFixed(1)} se neeche. Pehle wajah samajhni padegi.`,
      evidence: [...shopLink, searchLink],
    });
  }

  // 4. Who on the street pays for attention.
  const checkedRivals = rivals.filter((r) => r.runsMetaAds !== undefined);
  if (checkedRivals.length) {
    const advertisers = checkedRivals.filter((r) => r.runsMetaAds);
    const shopAds = shopOut.runsMetaAds;
    findings.push({
      kind: "ads",
      text: advertisers.length
        ? `${advertisers.length} of the ${checkedRivals.length} nearest rivals run Meta ads (${advertisers.map((a) => a.title).join(", ")})${shopAds ? "; so does the shop" : "; the shop runs none"}.`
        : `None of the ${checkedRivals.length} nearest rivals runs Meta ads${shopAds ? ", but the shop does" : ", and neither does the shop"}. Attention here is cheap.`,
      spoken: advertisers.length
        ? `Paas ki ${checkedRivals.length} mein se ${advertisers.length} dukaanein Instagram aur Facebook pe ads chala rahi hain${shopAds ? "." : ". Aap nahi chala rahe."}`
        : `Paas ki ${checkedRivals.length} dukaanon mein se koi bhi Instagram pe ad nahi chala raha. Yahan aage nikalna sasta hai.`,
      evidence: (advertisers.length ? advertisers : checkedRivals).slice(0, 5).map((r) => ({ label: `${r.title} in the Meta Ad Library`, ...(r.adsUrl ? { url: r.adsUrl } : {}) })),
    });
  }

  // 5. The customers' own words: the strongest praise is the hook; the strongest complaint is the thing to fix first.
  const withText = reviews.length;
  const praise = phrases.find((p) => p.tone === "praise") ?? phrases.find((p) => p.tone === "neutral");
  if (praise) {
    findings.push({
      kind: "voice",
      text: `Customers say "${praise.phrase}" in ${praise.reviews} of ${withText} recent reviews. That is the reel's hook, in their words.`,
      spoken: `Aapke ${withText} reviews mein se ${praise.reviews} mein log "${praise.phrase}" bolte hain. Reel isi se shuru karenge.`,
      evidence: [{ label: `Review: "${clip(praise.example, 90)}"`, ...(shopOut.mapsUrl ? { url: shopOut.mapsUrl } : {}) }],
    });
  }
  const complaint = phrases.find((p) => p.tone === "complaint");
  if (complaint) {
    findings.push({
      kind: "complaint",
      text: `"${complaint.phrase}" comes up in ${complaint.reviews} reviews averaging ${complaint.meanRating?.toFixed(1)} stars. Worth fixing before paying for reach.`,
      spoken: `${complaint.reviews} reviews mein "${complaint.phrase}" ki shikayat hai. Ad se pehle isko theek karna behtar hoga.`,
      evidence: [{ label: `Review: "${clip(complaint.example, 90)}"`, ...(shopOut.mapsUrl ? { url: shopOut.mapsUrl } : {}) }],
    });
  }

  const order: StreetFinding["kind"][] = ["voice", "ads", "rank", "reviews", "complaint", "rating"];
  const firstThree = [...findings].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).slice(0, 3);
  const nearby = rivalsRaw.length ? `Aapke aas-paas ${rivalsRaw.length} ${rivalsRaw.length === 1 ? "dukaan" : "dukaanein"} mili. ` : "";
  const spoken = `${nearby}${firstThree.map((f) => f.spoken).join(" ")}`.trim();

  return StreetReport.parse({
    id: `gr_${randomUUID().slice(0, 12)}`,
    mode: o.tools.mode,
    generatedAt: now().toISOString(),
    search,
    shop: shopOut,
    rivals,
    phrases,
    findings,
    spoken,
    reviewsRead: withText,
    cost: { microUsd, calls },
    notes,
  });
}
