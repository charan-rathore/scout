import type { ExecutionMode } from "@scout/contracts";
import { norm } from "./verify.js";

/** One Google Maps listing, reduced to what a profile uses. */
export interface PlaceRow {
  title: string;
  category?: string;
  additionalCategories?: string[];
  address?: string;
  city?: string;
  rating?: { value: number; count: number };
  placeId?: string;
  cid?: string;
  /** The business's own site, when the listing has one (never a Google or aggregator URL). */
  website?: string;
  domain?: string;
  /** The business phone published on the listing, E.164 (`+919876543210`). */
  phone?: string;
  lat?: number;
  lng?: number;
}
/** A review with text. The reviewer's name and profile are deliberately dropped: they are not needed and are personal data. */
export interface Review {
  rating?: number;
  text: string;
  date?: string;
}
interface Billed {
  callId?: string;
  costMicro: number;
}
/** One live ad from the Meta Ad Library, reduced to who runs it. The ad's own text is not kept. */
export interface AdRow {
  pageName: string;
  adUrl?: string;
}
/** A picture found online: its address, and a smaller copy to fall back on. */
export interface FoundImage {
  url: string;
  thumbnail?: string;
}
/** The shop whose listing photos are wanted. `placeId` or `cid` pins the exact listing; without them it is matched by name and website. */
export interface PlaceRef {
  name: string;
  city?: string;
  website?: string;
  placeId?: string;
  cid?: string;
}
/** The things onboarding fetches. Treg in production, a recorded sample in replay mode, a fake in tests. */
export interface OnboardingTools {
  readonly name: string;
  readonly mode: ExecutionMode;
  webExtract(url: string): Promise<Billed & { markdown: string; finalUrl?: string }>;
  mapsSearch(q: string, signal?: AbortSignal): Promise<Billed & { places: PlaceRow[] }>;
  mapsReviews(place: string, limit: number): Promise<Billed & { reviews: Review[] }>;
  /** Live Meta ads whose advertiser or text matches `q` in India. Optional: without it the Gali Report skips the ads check. */
  adsSearch?(q: string): Promise<Billed & { ads: AdRow[] }>;
  /** Photos on the shop's Google Maps listing: its cover photo, then those attached to reviews. Reviewer details are dropped. */
  placePhotos?(place: PlaceRef): Promise<Billed & { images: FoundImage[] }>;
  /** Google Images results for `q`. */
  imageSearch?(q: string): Promise<Billed & { images: FoundImage[] }>;
}

export class ToolError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
  }
}

/** Reserve a price before a paid call; settle to the real cost after. Null = refused (daily budget used up or counter unreachable). */
export type Reserve = (estimateMicroUsd: number) => Promise<{ settle(actualMicroUsd: number): Promise<void> } | null>;

/** Worst-case reservations per tool, in micro-USD (observed 2026-11-30: page 250, maps search 2,000, 20 reviews 140, ads search 1,100). */
export const ONBOARDING_ESTIMATE_MICRO_USD = { webExtract: 10_000, mapsSearch: 5_000, mapsReviews: 1_000, adsSearch: 3_000, placeLookup: 500, imageSearch: 2_000 } as const;

/** The Meta Ad Library search Scout's research already uses (verified live 2026-11-30); overridable because the catalog changes. */
export const ADS_SEARCH_ENDPOINT = process.env.TREG_ADS_ENDPOINT || "anyapi.facebook.ads_search";

/** Rows that look like Meta Ad Library ads, wherever the provider nests them (AnyAPI and ScrapeCreators differ). */
export function readAdRows(body: unknown): AdRow[] {
  const out: AdRow[] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 6 || out.length >= 200) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (!v || typeof v !== "object") return;
    const r = v as Record<string, unknown>;
    const snap = (r.snapshot ?? {}) as Record<string, unknown>;
    const page = str(r.pageName) ?? str(r.page_name) ?? str(snap.page_name);
    const id = str(r.ad_archive_id) ?? str(r.adArchiveID) ?? (typeof r.id === "string" || typeof r.id === "number" ? String(r.id) : undefined);
    if (page && (id || str(r.sourceUrl))) {
      out.push({ pageName: page, adUrl: str(r.sourceUrl) ?? (id ? `https://www.facebook.com/ads/library/?id=${id}` : undefined) });
      return;
    }
    for (const child of Object.values(r)) walk(child, depth + 1);
  };
  walk(body, 0);
  return out;
}

const MAPS_PHOTO = /^https:\/\/lh\d\.googleusercontent\.com\/(?!a\/|a-\/)/; // /a/ and /a-/ are reviewers' profile pictures

/** The photos in a place lookup, each asked for at most 1280 px so it downloads quickly. */
export function readPlacePhotos(place: unknown): FoundImage[] {
  const p = (place ?? {}) as Record<string, unknown>;
  const reviews = asArray((p.user_reviews as Record<string, unknown> | undefined)?.most_relevant);
  const urls = [...asArray(p.images), ...reviews.flatMap((r) => asArray(r.images))].flatMap((image) => {
    const url = str(image.thumbnail);
    return url && MAPS_PHOTO.test(url) ? [`${url.replace(/=[^=/]*$/, "")}=w1280-h1280-k-no`] : [];
  });
  return [...new Set(urls)].map((url) => ({ url }));
}

/** Sites many businesses share, where only the page, not the host, says whose it is. */
const SHARED_SITE = /(^|\.)(facebook\.com|instagram\.com|google\.com|zomato\.com|swiggy\.com|justdial\.com|indiamart\.com|magicpin\.in|linktr\.ee|wa\.me)$/;

function siteKey(url: string | undefined): string | undefined {
  try {
    const { hostname, pathname } = new URL(url ?? "");
    const host = hostname.replace(/^www\./, "");
    if (!SHARED_SITE.test(host)) return host;
    const page = pathname.replace(/\/+$/, "").toLowerCase();
    return page ? host + page : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The search result that is this shop: one with exactly its name, or with a longer or shorter form of it and the same
 * website. "New Ajanta Sweets" is not "Ajanta Sweets", and another shop's photos would be worse than none.
 */
function matchListing(rows: Array<Record<string, unknown>>, place: PlaceRef) {
  const name = norm(place.name);
  const site = siteKey(place.website);
  const sameSite = (row: Record<string, unknown>) => site !== undefined && siteKey(str(row.website)) === site;
  const titled = rows.map((row) => ({ row, title: norm(str(row.title) ?? "") })).filter(({ title }) => name && title);
  const exact = titled.filter(({ title }) => title === name);
  const match = exact.find(({ row }) => sameSite(row))
    ?? exact[0]
    ?? titled.find(({ row, title }) => (title.includes(name) || name.includes(title)) && sameSite(row));
  return match?.row;
}

export interface TregToolsOptions {
  token: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  reserve?: Reserve;
  timeoutMs?: number;
}

const GOOGLE_OR_AGGREGATOR = /(^|\.)(google\.[a-z.]+|goo\.gl|facebook\.com|instagram\.com|justdial\.com|zomato\.com|swiggy\.com|tripadvisor\.[a-z.]+)$/i;
const asArray = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** A published business phone as E.164, or undefined. Indian 10-digit numbers get +91; anything else must already carry a country code. */
export function e164(raw: unknown): string | undefined {
  const s = str(raw);
  if (!s) return undefined;
  const digits = s.replace(/[^\d+]/g, "");
  const out = digits.startsWith("+") ? digits : /^0?[6-9]\d{9}$/.test(digits) ? `+91${digits.replace(/^0/, "")}` : /^91[6-9]\d{9}$/.test(digits) ? `+${digits}` : undefined;
  return out && /^\+[1-9]\d{7,14}$/.test(out) ? out : undefined;
}

export function createTregTools(opts: TregToolsOptions): OnboardingTools {
  const base = (opts.baseUrl ?? "https://treg.to").replace(/\/$/, "");
  const f = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 25_000;

  /** POSTs `body`, or GETs with it as the query when `method` says so. */
  async function call(endpoint: string, body: unknown, estimate: number, headers: Record<string, string> = {}, signal?: AbortSignal, method: "GET" | "POST" = "POST") {
    signal?.throwIfAborted();
    const ticket = opts.reserve ? await opts.reserve(estimate) : { settle: async () => {} };
    if (!ticket) throw new ToolError("Today's live research budget for this site is used up. Try again tomorrow, or run Scout with your own Treg key.", 429);
    const query = method === "GET" ? `?${new URLSearchParams(body as Record<string, string>)}` : "";
    const res = await f(`${base}/call/${endpoint}${query}`, {
      method,
      headers: { "X-Treg-Token": opts.token, accept: "application/json", "content-type": "application/json", ...headers },
      ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
    });
    // Unknown price (header missing or not a number) keeps the reservation instead of settling it to zero.
    const costHeader = res.headers.get("x-treg-cost-micro");
    const reported = costHeader === null ? NaN : Number(costHeader);
    const costMicro = Number.isFinite(reported) ? reported : 0;
    const callId = res.headers.get("x-treg-call-id") ?? undefined;
    if (Number.isFinite(reported)) await ticket.settle(costMicro);
    if (!res.ok) throw new ToolError(`Treg ${endpoint} -> ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`, res.status);
    const json = (await res.json()) as Record<string, unknown>;
    return { root: (json.result ?? json) as Record<string, unknown>, costMicro, callId };
  }

  return {
    name: "treg",
    mode: "live",
    async webExtract(url) {
      const { root, costMicro, callId } = await call("treg.web.extract", { url }, ONBOARDING_ESTIMATE_MICRO_USD.webExtract, { "X-Treg-Route-Max-Cost": "0.01" });
      const page = asArray((root.output as Record<string, unknown> | undefined)?.pages)[0] ?? {};
      const markdown = str(page.markdown) ?? str((root.raw as Record<string, unknown> | undefined)?.markdown);
      if (!markdown) throw new ToolError("The page had no readable text.");
      return { markdown, finalUrl: str(page.final_url), costMicro, callId };
    },
    async mapsSearch(q, signal) {
      const { root, costMicro, callId } = await call("treg.google.serp.maps", { q, country: "in", language: "en" }, ONBOARDING_ESTIMATE_MICRO_USD.mapsSearch, { "X-Treg-Route-Max-Cost": "0.005" }, signal);
      const places = asArray((root.output as Record<string, unknown> | undefined)?.places).flatMap((p): PlaceRow[] => {
        const title = str(p.title);
        if (!title) return [];
        const rating = p.rating as { value?: number; votes_count?: number } | null | undefined;
        const info = p.address_info as { city?: string } | null | undefined;
        const domain = str(p.domain)?.replace(/^www\./, "");
        const url = str(p.url);
        return [
          {
            title,
            category: str(p.category),
            additionalCategories: Array.isArray(p.additional_categories) ? p.additional_categories.filter((c): c is string => typeof c === "string") : undefined,
            address: str(p.address),
            city: str(info?.city),
            rating: typeof rating?.value === "number" && Number.isFinite(rating.value) && rating.value >= 0 && rating.value <= 5 && typeof rating.votes_count === "number" && Number.isSafeInteger(rating.votes_count) && rating.votes_count >= 0 ? { value: rating.value, count: rating.votes_count } : undefined,
            placeId: str(p.place_id),
            cid: str(p.cid),
            domain,
            website: url && domain && !GOOGLE_OR_AGGREGATOR.test(domain) ? url : undefined,
            phone: e164(p.phone),
            lat: num(p.latitude),
            lng: num(p.longitude),
          },
        ];
      });
      return { places, costMicro, callId };
    },
    async mapsReviews(place, limit) {
      const { root, costMicro, callId } = await call("crawl4ai.google.maps.reviews", { place, limit, sort: "newest" }, ONBOARDING_ESTIMATE_MICRO_USD.mapsReviews);
      const reviews = asArray(root.rows).flatMap((r): Review[] => {
        const text = str(r.text);
        if (!text) return []; // most reviews are a star rating with no words
        const rating = typeof r.rating === "number" ? r.rating : undefined;
        const date = str(r.date)?.slice(0, 10);
        return [{ text: text.slice(0, 600), ...(rating !== undefined ? { rating } : {}), ...(date ? { date } : {}) }];
      });
      return { reviews, costMicro, callId };
    },
    async adsSearch(q) {
      const { root, costMicro, callId } = await call(ADS_SEARCH_ENDPOINT, { query: q, country: "IN", adType: "all" }, ONBOARDING_ESTIMATE_MICRO_USD.adsSearch);
      return { ads: readAdRows(root), costMicro, callId };
    },
    async placePhotos(place) {
      const lookup = (query: Record<string, string>) =>
        call("litescrape.google.serp.maps", { ...query, gl: "in" }, ONBOARDING_ESTIMATE_MICRO_USD.placeLookup, {}, undefined, "GET");
      let id: Record<string, string> | undefined = place.placeId ? { place_id: place.placeId } : place.cid ? { data_cid: place.cid } : undefined;
      let costMicro = 0;
      if (!id) {
        const search = await lookup({ q: [place.name, place.city].filter(Boolean).join(" "), type: "search" });
        costMicro += search.costMicro;
        // A search with one hit returns it as `place_results`; with several, as `local_results`.
        const rows = [...asArray([search.root.place_results].filter(Boolean)), ...asArray(search.root.local_results)];
        const placeId = str(matchListing(rows, place)?.place_id);
        if (!placeId) return { images: [], costMicro, callId: search.callId };
        id = { place_id: placeId };
      }
      const found = await lookup({ ...id, type: "place" });
      return { images: readPlacePhotos(found.root.place_results), costMicro: costMicro + found.costMicro, callId: found.callId };
    },
    async imageSearch(q) {
      const { root, costMicro, callId } = await call("serper.google.serp.images", { q, gl: "in", hl: "en", num: 10 }, ONBOARDING_ESTIMATE_MICRO_USD.imageSearch);
      const images = asArray(root.images).flatMap((i): FoundImage[] => {
        const url = str(i.imageUrl);
        return url ? [{ url, thumbnail: str(i.thumbnailUrl) }] : [];
      });
      return { images, costMicro, callId };
    },
  };
}

/** A recorded sample, for keyless local runs and tests. Labelled `replay` everywhere it appears. */
export interface OnboardingFixture {
  note: string;
  websiteMarkdown: string;
  place: PlaceRow;
  reviews: Review[];
  /** The street around `place`, in Google's order, `place` included (the Gali Report's replay). */
  street?: PlaceRow[];
  /** Advertiser names with live ads in the sample. */
  advertisers?: string[];
}
export function createReplayTools(fx: OnboardingFixture): OnboardingTools {
  return {
    name: "replay:sample-business",
    mode: "replay",
    async webExtract() {
      return { markdown: fx.websiteMarkdown, costMicro: 0 };
    },
    async mapsSearch(q) {
      // A search for the place itself returns the place; a search for its category and area returns the recorded street.
      const looksLikeStreet = fx.street?.length && / in /i.test(q) && !norm(q).includes(norm(fx.place.title));
      return { places: looksLikeStreet ? fx.street! : [fx.place], costMicro: 0 };
    },
    async mapsReviews(_place, limit) {
      return { reviews: fx.reviews.slice(0, limit), costMicro: 0 };
    },
    async adsSearch(q) {
      const hits = (fx.advertisers ?? []).filter((a) => norm(a).includes(norm(q)) || norm(q).includes(norm(a)));
      return { ads: hits.map((pageName) => ({ pageName })), costMicro: 0 };
    },
  };
}
