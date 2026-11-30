import { randomUUID } from "node:crypto";
import { z } from "zod";
import { BusinessProfile, type CustomerVoiceTheme, type ProfileSource, type ProfileSourceKind } from "@scout/contracts";
import { LinkError, parseLink, resolveMapsShortLink, type ProfileLink } from "./links.js";
import type { OnboardingTools, PlaceRow, Review } from "./tools.js";
import { quoteIndex } from "./verify.js";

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

const Proposed = z.object({
  name: z.string().max(120).optional(),
  category: z.string().max(80).optional(),
  summary: z.string().max(600).optional(),
  offerings: z.array(z.string().max(80)).max(10).optional(),
  priceRange: z.object({ min: z.number().nonnegative().optional(), max: z.number().positive().optional() }).optional(),
  audience: z.string().max(240).optional(),
  tone: z.string().max(120).optional(),
  languages: z.array(z.string().max(30)).max(6).optional(),
  competitors: z.array(z.string().max(80)).max(10).optional(),
  customerVoice: z
    .array(z.object({ theme: z.string().max(120), sentiment: z.enum(["positive", "negative", "mixed"]), quotes: z.array(z.object({ text: z.string().max(400), reviewIndex: z.number().int().optional() })).max(6) }))
    .max(8)
    .optional(),
});
type Proposed = z.infer<typeof Proposed>;

export interface BuildProfileOptions {
  projectId: string;
  link: string;
  tools: OnboardingTools;
  model?: ProfileModel;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  maxReviews?: number;
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);
const registrable = (host: string) => host.toLowerCase().replace(/^www\./, "").split(".").slice(-2).join(".");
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

export async function buildProfile(o: BuildProfileOptions): Promise<BusinessProfile> {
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

  if (link.kind === "maps") {
    const q = link.name;
    if (!q && !link.placeId && !link.cid) throw new LinkError("Could not read the place's name from that link. Paste the business's website instead.");
    const found = await o.tools.mapsSearch(q ?? link.placeId ?? link.cid!);
    track("maps", link.url, found);
    place = found.places.find((p) => (link.kind === "maps" && ((link.placeId && p.placeId === link.placeId) || (link.cid && p.cid === link.cid)))) ?? found.places[0];
    if (!place) throw new LinkError("Google Maps returned no business for that link.");
    websiteUrl = place.website;
  } else {
    const page = await o.tools.webExtract(link.url);
    track("website", page.finalUrl ?? link.url, page);
    websiteText = page.markdown;
  }

  // From a website, look for its Maps listing too, but accept one only if its own site is the same registrable domain.
  if (link.kind === "website") {
    try {
      const guess = fromMarkdown(websiteText ?? "", hostOf(link.url));
      const found = await o.tools.mapsSearch(guess.name);
      const match = found.places.find((p) => p.domain && registrable(p.domain) === registrable(hostOf(link.url)));
      if (match) {
        place = match;
        track("maps", undefined, found);
      }
    } catch {
      /* the website alone is enough */
    }
  }

  // The listing's own site and its reviews are independent: fetch them together. A failure of either still leaves a profile.
  const ref = place ? (place.placeId ?? place.cid ?? (link.kind === "maps" ? link.url : undefined)) : undefined;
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
      const parsed = Proposed.safeParse(raw);
      if (parsed.success) proposed = parsed.data;
    } catch {
      /* no model: the facts from the listing and the page still stand */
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
  return BusinessProfile.parse({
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
    mapsUrl: place?.placeId ? `https://www.google.com/maps/place/?q=place_id:${place.placeId}` : link.kind === "maps" ? link.url : undefined,
    sources,
    fieldSources,
    confirmed: false,
    createdAt: stamp,
    updatedAt: stamp,
  });
}
