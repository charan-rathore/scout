import { createHash } from "node:crypto";
import type {
  BusinessProfile,
  CallTurn,
  OutreachCall,
  OutreachLanguage,
  OutreachOutcome,
  Pitch,
  Prospect,
  ProspectSearch,
  ProspectSearchInput,
  SalesAnswers,
} from "@scout/contracts";
import { nameMatches } from "./profile.js";
import type { OnboardingTools, PlaceRow } from "./tools.js";
import { norm } from "./verify.js";

/*
 * B2B outreach: a business that sells to other businesses finds nearby ones that could buy from it, approves a shortlist and a
 * pitch, and Scout's voice agent calls them. Everything here is fixed rules: no model picks who is called or what is promised.
 */

/** "cafés and bakeries, restaurants" -> ["cafés", "bakeries", "restaurants"] (at most 3 searches). */
export function splitCustomers(customers: string): string[] {
  const parts = customers
    .split(/,|;|\/|&|\+|\band\b|\baur\b|\bor\b/i)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length >= 2);
  return [...new Map(parts.map((p) => [norm(p), p])).values()].slice(0, 3);
}

/** Straight-line distance in km (haversine). */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export interface Origin {
  label: string;
  lat: number;
  lng: number;
}

const AREA_STOP = new Set("in near the and of up india city town area".split(" "));

/** Words that name the place, minus fillers like "UP" and "in". */
function areaWords(area: string): string[] {
  return [...new Set(norm(area).split(" ").filter((w) => w.length >= 3 && !AREA_STOP.has(w)))];
}

function mentionsPlace(place: Pick<PlaceRow, "address" | "city">, words: string[]): boolean {
  if (!words.length) return false;
  const hay = norm(`${place.address ?? ""} ${place.city ?? ""}`);
  return words.some((w) => hay.includes(w));
}

function medianPoint(points: Array<{ lat: number; lng: number }>): { lat: number; lng: number } | undefined {
  if (!points.length) return;
  const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)]!;
  return { lat: mid(points.map((p) => p.lat)), lng: mid(points.map((p) => p.lng)) };
}

/**
 * The pin the radius is measured from. A same-named shop in another city is not used: when it sits more than 25 km from
 * the listings that name the area the owner typed, those listings are the centre.
 */
function measuringFrom(origin: Origin | undefined, area: string, places: PlaceRow[]): Origin | undefined {
  if (!origin) return;
  const local = places.filter((p) => p.lat !== undefined && p.lng !== undefined && mentionsPlace(p, areaWords(area)));
  const center = medianPoint(local.map((p) => ({ lat: p.lat!, lng: p.lng! })));
  if (!center || distanceKm(origin, center) <= 25) return origin;
  return { label: area, lat: center.lat, lng: center.lng };
}

/** Where the owner's business is, from its own Google listing. One Maps search; undefined when it cannot be pinned down. */
export async function locateBusiness(
  tools: OnboardingTools,
  profile: Pick<BusinessProfile, "name" | "location">,
  spend?: (r: { costMicro: number }) => void,
): Promise<Origin | undefined> {
  const where = profile.location?.address ?? profile.location?.city;
  const found = await tools.mapsSearch(where ? `${profile.name}, ${where}` : profile.name);
  spend?.(found);
  const named = found.places.filter((p) => nameMatches(profile.name, p.title) && p.lat !== undefined && p.lng !== undefined);
  const words = where ? areaWords(where) : [];
  // A known city must not pin a same-named shop somewhere else. With no city, the first name match is all we have.
  const inPlace = words.length ? named.filter((p) => mentionsPlace(p, words)) : named;
  const exact = inPlace.filter((p) => norm(p.title) === norm(profile.name));
  const hit = exact[0] ?? inPlace[0];
  return hit ? { label: hit.title, lat: hit.lat!, lng: hit.lng! } : undefined;
}

export interface FindProspectsOptions {
  input: ProspectSearchInput;
  tools: OnboardingTools;
  /** The owner's business: left out of the results, and where distance is measured from. */
  self?: { name: string; origin?: Origin };
  /** Cost already spent finding `self.origin`, included in the result's cost. */
  spent?: { microUsd: number; calls: number };
  now?: () => Date;
}

/** Is this listing the owner's own business? Exact name, or a close match when both names have at least two words. */
function isSelf(selfName: string, title: string): boolean {
  const a = norm(selfName);
  const b = norm(title);
  return a === b || (a.split(" ").length >= 2 && b.split(" ").length >= 2 && nameMatches(selfName, title));
}

const idOf = (p: PlaceRow) => p.placeId ?? p.cid ?? `n_${createHash("sha1").update(norm(`${p.title}|${p.address ?? ""}`)).digest("hex").slice(0, 16)}`;
const mapsUrlOf = (p: PlaceRow) => (p.placeId ? `https://www.google.com/maps/place/?q=place_id:${p.placeId}` : undefined);

export async function findProspects(o: FindProspectsOptions): Promise<ProspectSearch> {
  const { input, tools } = o;
  const words = splitCustomers(input.customers);
  if (!words.length) throw new Error("Say what kind of businesses to find, for example cafés and bakeries.");
  const searches = words.map((w) => `${w} in ${input.area}`);
  const cost = { microUsd: o.spent?.microUsd ?? 0, calls: o.spent?.calls ?? 0 };

  const results = await Promise.allSettled(searches.map((q) => tools.mapsSearch(q)));
  const failures = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failures.length === results.length) throw failures[0]!.reason;

  const seen = new Set<string>();
  const skipped = { tooFar: 0, duplicate: 0, self: 0 };
  // Interleave the searches so "cafés and bakeries" gives both, not twenty cafés first.
  const columns = results.map((r, i) => (r.status === "fulfilled" ? r.value.places.map((place) => ({ place, matched: words[i]! })) : []));
  const origin = measuringFrom(o.self?.origin, input.area, columns.flatMap((col) => col.map((c) => c.place)));
  for (const r of results) if (r.status === "fulfilled") (cost.microUsd += r.value.costMicro), (cost.calls += 1);
  const longest = Math.max(0, ...columns.map((c) => c.length));
  const rows: Prospect[] = [];
  for (let i = 0; i < longest; i++) {
    for (const col of columns) {
      const hit = col[i];
      if (!hit) continue;
      const { place, matched } = hit;
      if (o.self && isSelf(o.self.name, place.title)) {
        skipped.self++;
        continue;
      }
      const id = idOf(place);
      const key2 = place.phone ? `tel:${place.phone}` : `name:${norm(place.title)}`;
      if (seen.has(id) || seen.has(key2)) {
        skipped.duplicate++;
        continue;
      }
      seen.add(id).add(key2);
      const km = origin && place.lat !== undefined && place.lng !== undefined ? distanceKm(origin, { lat: place.lat, lng: place.lng }) : undefined;
      if (km !== undefined && km > input.radiusKm) {
        skipped.tooFar++;
        continue;
      }
      rows.push({
        id,
        name: place.title.slice(0, 160),
        ...(place.category ? { category: place.category.slice(0, 80) } : {}),
        ...(place.address ? { address: place.address.slice(0, 240) } : {}),
        ...(place.phone ? { phone: place.phone } : {}),
        ...(place.rating ? { rating: place.rating } : {}),
        ...(km !== undefined ? { distanceKm: Math.round(km * 10) / 10 } : {}),
        ...(place.website ? { website: place.website } : {}),
        ...(mapsUrlOf(place) ? { mapsUrl: mapsUrlOf(place) } : {}),
        matched: matched.slice(0, 80),
      });
    }
  }
  // Callable first, then nearest; Google's order breaks ties.
  const order = rows.map((p, i) => ({ p, i }));
  order.sort((a, b) => Number(!a.p.phone) - Number(!b.p.phone) || (a.p.distanceKm ?? 0) - (b.p.distanceKm ?? 0) || a.i - b.i);

  return {
    customers: input.customers,
    area: input.area,
    radiusKm: input.radiusKm,
    searches,
    ...(origin ? { origin } : {}),
    prospects: order.slice(0, input.limit).map(({ p }) => p),
    skipped,
    mode: tools.mode,
    cost,
    retrievedAt: (o.now ?? (() => new Date()))().toISOString(),
  };
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** A first draft of the pitch from the confirmed profile. The owner edits it; nothing is said that they did not approve. */
export function draftPitch(
  profile: Pick<BusinessProfile, "name" | "category" | "offerings" | "location" | "salesAnswers">,
  language: OutreachLanguage = "hi-IN",
): Pitch {
  // Budgeted against Pitch: about and offer up to 200 characters, the caller's name up to 120.
  const what = clip((profile.offerings.slice(0, 2).join(" and ") || profile.category || "our products").toLowerCase(), 110);
  const where = profile.location?.city ? clip(profile.location.city, 60) : undefined;
  return {
    callerBusiness: clip(profile.name, 120),
    about: clip(`We supply ${what}${where ? ` in ${where}` : ""}.`, 200),
    offer: clip(`A free sample of our ${what}, and our wholesale prices.`, 200),
    nextStep: "Our team will call you back on this number to fix a time.",
    language,
    ...(profile.salesAnswers ? { answers: profile.salesAnswers } : {}),
  };
}

/** A call variable: one line of plain text. Braces go, so nothing the owner typed can look like a Bolna {{variable}}. */
const spoken = (s: string) => s.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();

/**
 * What the B2B caller may say about the business it calls for, from the profile. No price range: the profile's is usually a
 * retail range from the website or Maps, so prices come only from the answers the owner approved (`answersBrief`).
 */
export function businessBrief(p: Pick<BusinessProfile, "name" | "category" | "offerings" | "location" | "audience" | "languages" | "rating">): string {
  const where = [p.location?.address, p.location?.city && !p.location?.address?.includes(p.location.city) ? p.location.city : undefined].filter(Boolean).join(", ");
  const lines = [
    p.category && `Kind of business: ${p.category}.`,
    p.offerings.length > 0 && `Sells: ${p.offerings.slice(0, 10).join(", ")}.`,
    where && `Based at: ${where}.`,
    p.audience && `Usual customers: ${p.audience}.`,
    p.languages.length > 0 && `Speaks: ${p.languages.join(", ")}.`,
    p.rating && p.rating.count > 0 && `Google rating: ${p.rating.value} from ${p.rating.count} reviews.`,
  ].filter((l): l is string => !!l);
  return clip(spoken(lines.join(" ")) || `${spoken(p.name)}.`, 900);
}

/** The answers the owner approved, as the caller reads them. Empty means: every question about terms goes to the team. */
export function answersBrief(a?: SalesAnswers): string {
  const prices = a?.prices ? spoken(a.prices) : "";
  const terms = a?.terms ? spoken(a.terms) : "";
  const faqs = (a?.faqs ?? [])
    .map((f) => [spoken(f.question), spoken(f.answer)] as const)
    .filter(([q, ans]) => q && ans)
    .map(([q, ans]) => `If asked "${q}": ${ans}.`);
  const lines = [
    prices && `Prices: ${prices}.`,
    terms && `Delivery, minimum order and payment: ${terms}.`,
    ...faqs,
  ].filter((l): l is string => !!l);
  return lines.length ? lines.join(" ").replace(/\.\./g, ".") : "None approved.";
}

/** The opening the agent says, in order. Every call says it is an AI and who it calls for, before anything else. */
export function openingLines(pitch: Pitch, prospect: Pick<Prospect, "name">): string[] {
  if (pitch.language === "en-IN") {
    return [
      `Hello! Am I speaking with ${prospect.name}?`,
      `I'm Scout, an AI assistant calling on behalf of ${pitch.callerBusiness}.${pitch.about ? ` ${pitch.about}` : ""}`,
      `They would like to offer you this: ${pitch.offer} Would you be interested?`,
    ];
  }
  return [
    `Namaste! Kya meri baat ${prospect.name} se ho rahi hai?`,
    `Main Scout hoon, ek AI assistant. Main ${pitch.callerBusiness} ki taraf se call kar rahi hoon.${pitch.about ? ` ${pitch.about}` : ""}`,
    `Woh aapko yeh offer dena chahte hain: ${pitch.offer} Kya aap interested honge?`,
  ];
}

const REPLIES: Record<OutreachLanguage, Record<Exclude<OutreachOutcome, "no_answer">, { business: string[]; scout: string }>> = {
  "hi-IN": {
    interested: { business: ["Haan, boliye.", "Haan, bhej dijiye. Dekhte hain."], scout: "Bahut badhiya! {next} Aapka samay dene ke liye dhanyavaad!" },
    callback: { business: ["Haan, boliye.", "Abhi thoda busy hoon, baad mein baat karte hain."], scout: "Bilkul, koi baat nahi. {caller} ki team aapko baad mein call karegi. Dhanyavaad!" },
    not_interested: { business: ["Haan, boliye.", "Nahi, abhi zarurat nahi hai."], scout: "Koi baat nahi. Aapka samay dene ke liye dhanyavaad. Aapka din achha ho!" },
    wrong_number: { business: ["Nahi, yeh galat number hai."], scout: "Maaf kijiye, galti se call ho gaya. Dhanyavaad!" },
    do_not_call: { business: ["Haan, boliye.", "Mujhe aise calls mat kijiye."], scout: "Maaf kijiye. Hum aapko dobara call nahi karenge. Dhanyavaad!" },
  },
  "en-IN": {
    interested: { business: ["Yes, speaking.", "Sure, send it over. We'll take a look."], scout: "Wonderful! {next} Thank you for your time!" },
    callback: { business: ["Yes, speaking.", "I'm busy right now, call me later."], scout: "Of course. The {caller} team will call you later. Thank you!" },
    not_interested: { business: ["Yes, speaking.", "No, we don't need this right now."], scout: "No problem. Thank you for your time, and have a good day!" },
    wrong_number: { business: ["No, this is the wrong number."], scout: "Sorry to disturb you. Thank you!" },
    do_not_call: { business: ["Yes, speaking.", "Please don't call me for this."], scout: "Sorry about that. We won't call you again. Thank you!" },
  },
};

const SUMMARY: Record<OutreachOutcome, string> = {
  interested: "Interested: wants the offer. Your team should follow up.",
  callback: "Asked to be called back later.",
  not_interested: "Not interested right now.",
  no_answer: "No answer.",
  wrong_number: "Wrong number.",
  do_not_call: "Asked not to be called. Scout will not call this number again.",
};
export const outcomeSummary = (o: OutreachOutcome) => SUMMARY[o];

/** A simulated call's outcome, fixed per prospect so a rehearsal plays the same way twice. */
export function simulatedOutcome(prospectId: string): OutreachOutcome {
  const n = parseInt(createHash("sha1").update(prospectId).digest("hex").slice(0, 8), 16) % 100;
  return n < 40 ? "interested" : n < 60 ? "callback" : n < 82 ? "not_interested" : n < 95 ? "no_answer" : "do_not_call";
}

/** Plays a call out without dialling. Always labelled `simulated`. */
export function simulateCall(o: { id: string; prospect: Prospect; pitch: Pitch; now?: () => Date }): OutreachCall {
  const at = (o.now ?? (() => new Date()))().toISOString();
  const base = { id: o.id, prospectId: o.prospect.id, mode: "simulated" as const, at };
  if (!o.prospect.phone) return { ...base, status: "failed", transcript: [], error: "This business has no published phone number." };
  const outcome = simulatedOutcome(o.prospect.id);
  const lines = openingLines(o.pitch, o.prospect);
  const transcript: CallTurn[] = [];
  if (outcome === "no_answer") return { ...base, status: "done", outcome, transcript, summary: SUMMARY.no_answer };
  const r = REPLIES[o.pitch.language][outcome];
  const fill = (s: string) => s.replace("{next}", o.pitch.nextStep).replace("{caller}", o.pitch.callerBusiness);
  transcript.push({ speaker: "scout", text: lines[0]! });
  transcript.push({ speaker: "business", text: r.business[0]! });
  // An interested business asks about terms first, and Scout answers only with what the owner approved.
  const terms = [o.pitch.answers?.prices, o.pitch.answers?.terms].filter(Boolean).map((t) => clip(spoken(t!), 260));
  if (outcome !== "wrong_number") {
    transcript.push({ speaker: "scout", text: `${lines[1]} ${lines[2]}` });
    if (outcome === "interested" && terms.length) {
      const hi = o.pitch.language === "hi-IN";
      transcript.push({ speaker: "business", text: hi ? "Rate kya hai, aur minimum kitna lena padega?" : "What's the rate, and is there a minimum order?" });
      transcript.push({ speaker: "scout", text: `${hi ? "Ji," : "Sure."} ${terms.join(" ")}` });
    }
    transcript.push({ speaker: "business", text: r.business[1]! });
  }
  transcript.push({ speaker: "scout", text: fill(r.scout) });
  return { ...base, status: "done", outcome, transcript, summary: SUMMARY[outcome] };
}

/** Bolna's transcript ("assistant: ...\nuser: ...") as turns. */
export function transcriptTurns(transcript: string): CallTurn[] {
  return transcript
    .split(/\n+/)
    .map((line) => /^\s*(assistant|user|agent|bot|human)\s*:\s*(.*)$/i.exec(line))
    .filter((m): m is RegExpExecArray => !!m && !!m[2]!.trim())
    .map((m) => ({ speaker: /^(assistant|agent|bot)$/i.test(m[1]!) ? ("scout" as const) : ("business" as const), text: m[2]!.trim().slice(0, 600) }))
    .slice(0, 60);
}

/**
 * A real call's outcome from what the other person said, by fixed rules (most protective first). An opt-out anywhere wins.
 * Hindi in Devanagari and Roman script, and English.
 */
export function outcomeFromTurns(turns: readonly CallTurn[]): OutreachOutcome {
  const said = turns.filter((t) => t.speaker === "business").map((t) => t.text.toLowerCase()).join(" \n ");
  if (!said.trim()) return "no_answer";
  // "Dobara call" alone may be a request to call again ("haan, dobara call kijiye"); only a negation makes it an opt-out.
  if (/(call mat|phone mat|dobara (call |phone )?(mat|na|nahi|nahin)\b|don'?t call|do not call|stop calling|never call|remove (my|this) number|(कॉल|फ़ोन|फोन) मत|दोबारा (कॉल |फ़ोन |फोन )?मत|मत कीजिए|मत करो)/.test(said)) return "do_not_call";
  if (/(wrong number|galat number|गलत नंबर|रॉन्ग नंबर)/.test(said)) return "wrong_number";
  if (/(not interested|nahi chahiye|zarurat nahi|zaroorat nahi|no thanks|no,? thank|नहीं चाहिए|ज़रूरत नहीं|जरूरत नहीं|इंटरेस्टेड नहीं)/.test(said)) return "not_interested";
  if (/(baad mein|later|busy|kal (call|baat)|dobara (call|phone)|call (me )?(again|back)|बाद में|बिज़ी|बिजी|कल बात|दोबारा (कॉल|फ़ोन|फोन))/.test(said)) return "callback";
  if (/(interested|bhej|send|sure|zaroor|haan ji bhej|ok(ay)? send|भेज|ज़रूर|जरूर|इंटरेस्टेड)/.test(said)) return "interested";
  return "callback";
}
