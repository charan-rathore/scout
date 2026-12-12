import { randomUUID } from "node:crypto";
import { BusinessProfile, type CustomerVoiceTheme, type ProfileSource, type ProfileSourceKind } from "@scout/contracts";
import { LinkError, parseLink, resolveMapsShortLink, type ProfileLink } from "./links.js";
import type { OnboardingTools, PlaceRow, Review } from "./tools.js";
import { sanitiseProposal, type Proposed } from "./proposal.js";
import { suggestMarket } from "./market.js";
import { norm, quoteIndex } from "./verify.js";

/** What the model is shown. Only retrieved text: nothing the user typed, nothing from elsewhere. */
export interface ExtractionInput {
  websiteText?: string;
  place?: Pick<PlaceRow, "title" | "category" | "additionalCategories" | "address" | "city">;
  /** Reviews that have text, numbered so a quote can point at its source. */
  reviews: Array<{ index: number; rating?: number; text: string }>;
}
/** A model that reads retrieved text and proposes the soft fields. The caller verifies everything it says. */
export interface ProfileModel {
  readonly name: string;
  extract(input: ExtractionInput): Promise<unknown>;
}


export interface BuildProfileOptions {
  projectId: string;
  link: string;
  /**
   * The owner's Google Maps listing, given beside a website link. It pins the exact listing (and its reviews) instead of guessing
   * one by name and domain, which misses shops whose listing does not name their site. Ignored when `link` is itself a Maps link.
   */
  mapsLink?: string;
  tools: OnboardingTools;
  model?: ProfileModel;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  maxReviews?: number;
  /** Told when the model could not be used (it failed, or sent fields that had to be dropped). Never fatal: the listing's facts still make a profile. */
  onWarn?: (message: string) => void;
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);
/** Two-label public suffixes. A bare one is never a business, so it is never a match. Not a full list: see `sameSite` for why that is safe. */
const PUBLIC_TWO_LABEL = new Set(
  `co.in org.in net.in gov.in ac.in edu.in res.in firm.in gen.in ind.in co.uk org.uk ac.uk gov.uk me.uk com.au net.au org.au co.nz co.za com.sg com.my com.br com.pk com.bd com.np co.jp com.cn com.hk`.split(" "),
);
const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");

/**
 * Are these two hosts the same business's site? Only if they are identical (ignoring `www.`) or one is a true subdomain of the other
 * (`shop.brand.co.in` of `brand.co.in`). This deliberately does not compare "registrable domains" by taking the last two labels, which
 * makes `alpha.co.in` equal `unrelated.co.in` (both `co.in`). It can reject a legitimate sibling subdomain (`shop.` vs `blog.`), which
 * only means the Maps listing is not joined; it cannot join an unrelated business. A bare public suffix is never accepted.
 */
export function sameSite(a: string, b: string): boolean {
  const x = bareHost(a);
  const y = bareHost(b);
  if (!x || !y || !x.includes(".") || !y.includes(".")) return false;
  if (PUBLIC_TWO_LABEL.has(x) || PUBLIC_TWO_LABEL.has(y)) return false;
  if (x === y) return true;
  const [long, short] = x.length > y.length ? [x, y] : [y, x];
  return long.endsWith(`.${short}`);
}

/** Does a listing's title plausibly name the business a link names? Every (or at least 60% of the) word of the shorter side must appear in the longer. */
export function nameMatches(linkName: string, title: string): boolean {
  const a = norm(latinOf(linkName)).split(" ").filter(Boolean).map(soundAlike);
  const b = norm(latinOf(title)).split(" ").filter(Boolean).map(soundAlike);
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (!short.length) return false;
  return short.filter((t) => long.some((u) => sameWord(t, u))).length / short.length >= 0.6;
}

/** Spellings that sound the same in Indian names: व is v or w, long vowels are "ee"/"i", "oo"/"u", doubled letters. */
const soundAlike = (w: string) => w.replace(/w/g, "v").replace(/ee/g, "i").replace(/oo/g, "u").replace(/ph/g, "f").replace(/z/g, "j").replace(/(.)\1+/g, "$1");

/**
 * Two words are the same name when equal, when one is the other plus a plural or suffix ("sweet" / "sweets"), or when
 * they differ by a typo: one edit in a word of 4+ letters, two in a word of 8+ ("bareily" / "bareilly", and Devanagari
 * transliterated roughly: "sviits" / "sweets"). Short words must match exactly, so "the" never matches "tea".
 */
export function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const n = Math.min(a.length, b.length);
  if (n < 4) return false;
  if (a.startsWith(b) || b.startsWith(a)) return Math.abs(a.length - b.length) <= 2;
  return editDistance(a, b) <= (n >= 8 ? 2 : 1);
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}

/**
 * A rough Devanagari-to-Latin spelling, only for matching a spoken or typed Hindi shop name against a Google listing
 * written in English letters ("अजंता स्वीट्स" → "ajanta svits"). Not a transliteration standard; it never reaches a screen.
 */
const CONS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n", ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n", प: "p", फ: "f", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", व: "v", श: "sh",
  ष: "sh", स: "s", ह: "h", क़: "q", ख़: "kh", ग़: "g", ज़: "z", ड़: "r", ढ़: "rh", फ़: "f",
};
const VOWELS: Record<string, string> = { अ: "a", आ: "a", इ: "i", ई: "i", उ: "u", ऊ: "u", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऋ: "ri", ऑ: "o" };
const SIGNS: Record<string, string> = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ृ": "ri", "ॉ": "o" };
export function latinOf(text: string): string {
  if (!/[\u0900-\u097F]/.test(text)) return text;
  const chars = [...text.normalize("NFC")];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]!, next = chars[i + 1];
    if (CONS[c]) {
      out += CONS[c];
      // an inherent "a" unless a vowel sign or a virama follows, or the word ends here
      const end = !next || /[\s,.]/.test(next);
      if (next && SIGNS[next]) continue;
      if (next === "्" || end) continue;
      out += "a";
    } else if (SIGNS[c]) out += SIGNS[c];
    else if (VOWELS[c]) out += VOWELS[c];
    else if (c === "ं" || c === "ँ") out += "n";
    else if (c === "्" || c === "ः") continue;
    else out += c;
  }
  return out;
}
const hostOf = (u: string) => {
  try {
    return new URL(u).hostname;
  } catch {
    return "";
  }
};

/** A name and one sentence from a page's Markdown, for when no model is available. */
function fromMarkdown(md: string, fallbackHost: string): { name: string; summary?: string } {
  const heading = md.match(/^#{1,3}\s+(.+)$/m)?.[1]?.replace(/[*_`[\]]/g, "").trim();
  const para = md
    .split(/\n{2,}/)
    .map((p) => p.replace(/[#*_`>[\]]|\(https?:[^)]*\)/g, "").trim())
    .find((p) => p.length > 60 && !/^(skip to content|menu|home)\b/i.test(p));
  return { name: heading && heading.length <= 80 ? heading : fallbackHost, summary: para ? clip(para, 400) : undefined };
}

/** Quotes the model offered, kept only where the words are really in a retrieved review. */
export function verifyVoice(proposed: Proposed["customerVoice"], reviews: readonly Review[]): CustomerVoiceTheme[] {
  const out: CustomerVoiceTheme[] = [];
  for (const t of proposed ?? []) {
    const quotes: CustomerVoiceTheme["quotes"] = [];
    for (const q of t.quotes) {
      const at = quoteIndex(q.text, reviews.map((r) => r.text));
      if (at < 0) continue;
      const r = reviews[at]!;
      quotes.push({ text: clip(q.text.trim(), 400), ...(r.rating !== undefined ? { rating: r.rating } : {}), source: `Google review${r.date ? `, ${r.date}` : ""}${r.rating !== undefined ? `, ${r.rating}★` : ""}` });
      if (quotes.length === 4) break;
    }
    if (quotes.length) out.push({ theme: t.theme.trim(), sentiment: t.sentiment, quotes });
  }
  return out;
}

export interface WebsiteContacts {
  emails: string[];
  phones: string[];
  sourceUrl: string;
}

export type StoredBusinessProfile = BusinessProfile & { websiteContacts?: WebsiteContacts };

/** Only take contact links actually published by the site. Never infer a contact from the business name. */
function readWebsiteContacts(markdown: string, sourceUrl: string): WebsiteContacts | undefined {
  const emails = new Set<string>();
  const phones = new Set<string>();
  for (const [, scheme, value] of markdown.slice(0, 250_000).matchAll(/\((mailto|tel):([^)?#\r\n]{1,120})(?:[?#][^\r\n)]*)?\)/gi)) {
    let decoded: string;
    try { decoded = decodeURIComponent(value!).trim(); } catch { continue; }
    if (scheme!.toLowerCase() === "mailto" && /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(decoded)) emails.add(decoded.toLowerCase());
    if (scheme!.toLowerCase() === "tel") {
      const phone = decoded.replace(/[\s.()-]/g, "");
      if (/^\+?\d{7,15}$/.test(phone)) phones.add(phone);
    }
  }
  if (!emails.size && !phones.size) return undefined;
  return { sourceUrl, emails: [...emails].slice(0, 5), phones: [...phones].slice(0, 5) };
}

/**
 * The one listing a Maps link names: by place id or cid when it has one, otherwise by a matching name. Never "the first result".
 * A link that identifies a place (place id or cid) must get exactly that place: never fall back to "the first result", which can be
 * another branch or a similarly named business. A link that only has a name must match by name.
 */
export async function findListing(
  tools: Pick<OnboardingTools, "mapsSearch">,
  m: Extract<ProfileLink, { kind: "maps" }>,
  signal?: AbortSignal,
): Promise<{ place: PlaceRow; found: { places: PlaceRow[]; callId?: string; costMicro: number } }> {
  if (!m.name && !m.placeId && !m.cid) throw new LinkError("Could not read the place's name from that Google Maps link. Open the listing in Google Maps, tap Share, and paste that link.");
  const found = await tools.mapsSearch(m.name ?? m.placeId ?? m.cid!, signal);
  const byId = found.places.find((p) => (m.placeId && p.placeId === m.placeId) || (m.cid && p.cid === m.cid));
  const hasId = Boolean(m.placeId || m.cid);
  // Chains have many branches with the same name: when the link says where the place is, take the nearest one.
  const named = !hasId && m.name ? found.places.filter((p) => nameMatches(m.name!, p.title)) : [];
  const far = (p: PlaceRow) => (m.at && typeof p.lat === "number" && typeof p.lng === "number" ? (p.lat - m.at.lat) ** 2 + ((p.lng - m.at.lng) * Math.cos((m.at.lat * Math.PI) / 180)) ** 2 : Infinity);
  const byName = m.at ? [...named].sort((a, b) => far(a) - far(b))[0] : named[0];
  const hit = byId ?? byName;
  if (!hit) {
    throw new LinkError(
      !found.places.length
        ? "Google Maps returned no business for that link."
        : hasId
          ? "Google Maps did not return the business that link points to. Paste the business's website instead."
          : "The listings Google Maps returned do not match the name in that link. Paste the business's website instead.",
    );
  }
  return { place: hit, found };
}

export async function buildProfile(o: BuildProfileOptions): Promise<StoredBusinessProfile> {
  const now = o.now ?? (() => new Date());
  const at = () => now().toISOString();
  const sources: ProfileSource[] = [];
  const track = (kind: ProfileSourceKind, url: string | undefined, r: { callId?: string }) =>
    sources.push({ kind, ...(url ? { url } : {}), provider: o.tools.name, ...(r.callId ? { callId: r.callId } : {}), mode: o.tools.mode, retrievedAt: at() });

  let link: ProfileLink = parseLink(o.link);
  if (link.kind === "maps" && link.short) link = parseLink(await resolveMapsShortLink(link.url, o.fetchImpl));
  if (link.kind === "maps" && link.short) throw new LinkError("Could not read that Google Maps link.");

  let place: PlaceRow | undefined;
  let websiteText: string | undefined;
  let websiteUrl: string | undefined = link.kind === "website" ? link.url : undefined;
  let reviews: Review[] = [];

  type MapsLink = Extract<ProfileLink, { kind: "maps" }>;
  const readMaps = async (raw: string): Promise<MapsLink> => {
    let m = parseLink(raw);
    if (m.kind === "maps" && m.short) m = parseLink(await resolveMapsShortLink(m.url, o.fetchImpl));
    if (m.kind !== "maps") throw new LinkError("The Google Maps field needs a Google Maps link (maps.app.goo.gl or google.com/maps).");
    if (m.short) throw new LinkError("Could not read that Google Maps link.");
    return m;
  };
  const findPlace = async (m: MapsLink): Promise<PlaceRow> => {
    const { place: hit, found } = await findListing(o.tools, m);
    track("maps", m.url, found);
    return hit;
  };
  const pinned = link.kind === "website" && o.mapsLink?.trim() ? await readMaps(o.mapsLink) : undefined;

  if (link.kind === "maps") {
    place = await findPlace(link);
    websiteUrl = place.website;
  } else {
    const page = await o.tools.webExtract(link.url);
    track("website", page.finalUrl ?? link.url, page);
    websiteText = page.markdown;
  }

  // A Maps link the owner gave beside the website is the listing: no guessing.
  if (pinned) place = await findPlace(pinned);
  // From a website alone, look for its Maps listing too, but accept one only if its own site is the same site (see sameSite).
  if (link.kind === "website" && !pinned) {
    try {
      const guess = fromMarkdown(websiteText ?? "", hostOf(link.url));
      const found = await o.tools.mapsSearch(guess.name);
      const match = found.places.find((p) => p.domain && sameSite(p.domain, hostOf(link.url)));
      if (match) {
        place = match;
        track("maps", undefined, found);
      }
    } catch {
      /* the website alone is enough */
    }
  }

  // The listing's own site and its reviews are independent: fetch them together. A failure of either still leaves a profile.
  const mapsUrl = link.kind === "maps" ? link.url : pinned?.url;
  const ref = place ? (place.placeId ?? place.cid ?? mapsUrl) : undefined;
  const [pageResult, reviewResult] = await Promise.allSettled([
    link.kind === "maps" && websiteUrl ? o.tools.webExtract(websiteUrl) : Promise.resolve(undefined),
    ref ? o.tools.mapsReviews(ref, o.maxReviews ?? 30) : Promise.resolve(undefined),
  ]);
  if (pageResult.status === "fulfilled" && pageResult.value && websiteUrl) {
    track("website", pageResult.value.finalUrl ?? websiteUrl, pageResult.value);
    websiteText = pageResult.value.markdown;
  }
  if (reviewResult.status === "fulfilled" && reviewResult.value) {
    reviews = reviewResult.value.reviews;
    track("maps", undefined, reviewResult.value);
  }

  let proposed: Proposed = {};
  if (o.model && (websiteText || place)) {
    try {
      const raw = await o.model.extract({
        ...(websiteText ? { websiteText: clip(websiteText, 12_000) } : {}),
        ...(place ? { place: { title: place.title, category: place.category, additionalCategories: place.additionalCategories, address: place.address, city: place.city } } : {}),
        reviews: reviews.slice(0, 40).map((r, index) => ({ index, ...(r.rating !== undefined ? { rating: r.rating } : {}), text: clip(r.text, 300) })),
      });
      const read = sanitiseProposal(raw);
      proposed = read.value;
      if (read.dropped.length) o.onWarn?.(`profile model: dropped unusable field(s): ${read.dropped.join(", ")}`);
      if (!Object.keys(read.value).length) o.onWarn?.("profile model: no usable field in the answer");
    } catch (e) {
      o.onWarn?.(`profile model failed: ${(e as Error).message}`); // the facts from the listing and the page still stand
    }
  }

  const fallback = websiteText ? fromMarkdown(websiteText, hostOf(websiteUrl ?? "")) : undefined;
  const fieldSources: Record<string, ProfileSourceKind> = {};
  const soft = (): ProfileSourceKind => (websiteText ? "website" : "maps");
  const name = place?.title ?? proposed.name ?? fallback?.name ?? "Your business";
  fieldSources.name = place ? "maps" : proposed.name ? soft() : "website";
  const category = place?.category ?? proposed.category;
  if (category) fieldSources.category = place?.category ? "maps" : soft();
  const summary = proposed.summary ?? fallback?.summary;
  if (summary) fieldSources.summary = soft();
  const voice = verifyVoice(proposed.customerVoice, reviews);
  if (voice.length) fieldSources.customerVoice = "maps";
  for (const k of ["offerings", "audience", "tone", "languages", "competitors"] as const) if (proposed[k]?.length) fieldSources[k] = soft();
  if (proposed.priceRange && (proposed.priceRange.min !== undefined || proposed.priceRange.max !== undefined)) fieldSources.priceRange = soft();
  if (place?.address || place?.city) fieldSources.location = "maps";
  if (place?.rating) fieldSources.rating = "maps";
  if (websiteUrl) fieldSources.website = place?.website ? "maps" : "website";

  const stamp = at();
  const profile = BusinessProfile.parse({
    id: `bp_${randomUUID().slice(0, 12)}`,
    projectId: o.projectId,
    name,
    category,
    summary,
    offerings: proposed.offerings ?? [],
    priceRange: proposed.priceRange && (proposed.priceRange.min !== undefined || proposed.priceRange.max !== undefined) ? { ...proposed.priceRange, currency: "INR" } : undefined,
    location: place?.address || place?.city ? { address: place.address, city: place.city } : undefined,
    rating: place?.rating ? { ...place.rating, source: "google_maps" } : undefined, // from the listing, never from the model
    audience: proposed.audience,
    tone: proposed.tone,
    languages: proposed.languages ?? [],
    competitors: proposed.competitors ?? [],
    customerVoice: voice,
    website: websiteUrl,
    mapsUrl: place?.placeId ? `https://www.google.com/maps/place/?q=place_id:${place.placeId}` : mapsUrl,
    sources,
    fieldSources,
    confirmed: false,
    marketSuggestion: suggestMarket({
      category,
      additionalCategories: place?.additionalCategories,
      summary,
      offerings: proposed.offerings,
      audience: proposed.audience,
      websiteText,
      proposed: proposed.market,
    }),
    createdAt: stamp,
    updatedAt: stamp,
  });
  const websiteSource = sources.find(({ kind }) => kind === "website")?.url;
  const websiteContacts = o.tools.mode === "live" && websiteText && websiteSource
    ? readWebsiteContacts(websiteText, websiteSource)
    : undefined;
  return websiteContacts ? { ...profile, websiteContacts } : profile;
}
