import type {
  ShopFact, ShopMemory, ShopsHere, MemoryBook, MemoryDidInput,
  ApiError, BusinessPage, BusinessProfile, Capture, FeedPage, FeedPost, OwnPage, PageEditInput, PublishReelInput, InvestigationView, MarketKind, MarketSuggestion, OutreachCall, OutreachCallInput, OutreachLanguage, Pitch,
  ProfileEditInput, ProspectSearch, ProspectSearchInput, ScoutEvent, Storyboard, StoryboardInput, StreetProgress, StreetReport, WeeklyMove,
} from "@scout/contracts";
import { currentWorkspace } from "./accounts";

const BASE = (import.meta.env.VITE_SCOUT_API as string | undefined) ?? "";
/** An absolute URL for an API path, for links that leave the app (a reel shared on WhatsApp). */
export const apiUrl = (path: string) => new URL(`${BASE}${path}`, window.location.href).href;

/**
 * Each browser gets its own private project id. The API scopes every investigation to the `x-scout-project` header, so a shared
 * default would let every visitor of a hosted instance see each other's work. (There is no login yet; the id is the only
 * boundary, and it is random and never listed.) If storage is blocked the id lives for the page's lifetime.
 */
let memoryProject: string | undefined;
export function project(): string {
  const active = currentWorkspace();
  if (active) return active.projectId;
  const make = () => `u-${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  try {
    let p = localStorage.getItem("scout.project");
    if (!p) {
      p = make();
      localStorage.setItem("scout.project", p);
    }
    return p;
  } catch {
    return (memoryProject ??= make());
  }
}

export class ScoutApiError extends Error {
  constructor(
    public status: number,
    public code: ApiError["error"]["code"],
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { "x-scout-project": project(), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ScoutApiError(0, "provider_unavailable", "Can't reach the Scout API. Start it with `pnpm dev:api`, then try again.");
  }
  const json: unknown = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (json as ApiError).error ?? { code: "internal", message: `HTTP ${res.status}` };
    throw new ScoutApiError(res.status, err.code, err.message, err.details);
  }
  return json as T;
}

/** Read an NDJSON stream line by line. Pure over a ReadableStream, so tested. */
export async function readNdjson(body: ReadableStream<Uint8Array>, onLine: (value: unknown) => void) {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    buf += dec.decode(value ?? new Uint8Array(), { stream: !done });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const raw = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      // Server-sent events ("data: {...}", blank separators, ":" comments) or plain NDJSON lines.
      if (!raw || raw.startsWith(":")) continue;
      const line = raw.startsWith("data:") ? raw.slice(5).trim() : raw;
      if (line) onLine(JSON.parse(line));
    }
    if (done) break;
  }
  const rest = buf.trim().replace(/^data:\s*/, "");
  if (rest && !rest.startsWith(":")) onLine(JSON.parse(rest));
}

/**
 * The weekly move with live progress: `onStep` fires as each real step starts and ends; resolves with the answer.
 * Falls back to the plain endpoint when the stream route is missing (an older API).
 */
export async function weeklyMoveLive(query: string, onStep: (e: Extract<StreetProgress, { type: "step" }>) => void, signal?: AbortSignal): Promise<{ report: StreetReport; move: WeeklyMove }> {
  const inner = new AbortController();
  const abort = () => inner.abort(signal?.reason);
  if (signal?.aborted) abort();
  else signal?.addEventListener("abort", abort, { once: true });
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const request = async () => {
    const res = await fetch(`${BASE}/v1/weekly-move/stream`, { method: "POST", headers: { "x-scout-project": project(), "content-type": "application/json" }, body: JSON.stringify({ query }), signal: inner.signal });
    // Only retry if the server explicitly says this route is not available or not authorized.
    if (res.status === 404 || res.status === 401 || res.status === 403) return call<{ report: StreetReport; move: WeeklyMove }>("POST", "/v1/weekly-move", { query }, inner.signal);
    if (!res.ok || !res.body) {
      const err = ((await res.json().catch(() => ({}))) as ApiError).error ?? { code: "internal" as const, message: `HTTP ${res.status}` };
      throw new ScoutApiError(res.status, err.code, err.message);
    }
    let out: { report: StreetReport; move: WeeklyMove } | undefined;
    let failure: ScoutApiError | undefined;
    await readNdjson(res.body, (raw) => {
      if (inner.signal.aborted) return;
      const e = raw as StreetProgress;
      if (e.type === "step") onStep(e);
      else if (e.type === "result") out = { report: e.report, move: e.move as WeeklyMove };
      else failure = new ScoutApiError(e.code === "budget_exceeded" ? 429 : 502, e.code as ApiError["error"]["code"], e.message);
    });
    if (failure) throw failure;
    if (!out) throw new ScoutApiError(502, "provider_unavailable", "The answer stopped halfway. Try again.");
    return out;
  };
  // One deadline for the whole lookup, including response headers and a stall after the first
  // progress event. It never starts a second, potentially billable, lookup because a request went quiet.
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      reject(new ScoutApiError(504, "provider_unavailable", "The lookup took too long. Try again."));
      inner.abort();
    }, 90_000);
  });
  try {
    return await Promise.race([request(), deadline]);
  } catch (e) {
    if (timedOut) throw new ScoutApiError(504, "provider_unavailable", "The lookup took too long. Try again.");
    if (e instanceof ScoutApiError || inner.signal.aborted) throw e;
    throw new ScoutApiError(0, "provider_unavailable", "Can't reach Scout right now. Check your internet and try again.");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

export const key = () => `k_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;

export type AiTier = "direct" | "gateway" | "off";
export interface AiCapabilities {
  transcribe: AiTier;
  speak: AiTier;
  understand: AiTier;
  /** For the badge: "Sarvam", "Scout cloud" or "Offline (browser speech and rules)". */
  label: string;
  /** A live Talk to Scout call can be started (VOICE-RT). Older servers don't say, which means off. */
  realtime?: "on" | "off";
}
export const AI_OFF: AiCapabilities = { transcribe: "off", speak: "off", understand: "off", label: "Offline (browser speech and rules)" };

/** Server-side speech (Sarvam, directly or through the Scout cloud). Every call can fail; callers fall back to the browser. */
export const aiApi = {
  capabilities: (): Promise<AiCapabilities> => call<AiCapabilities>("GET", "/v1/ai/capabilities").catch(() => AI_OFF),

  async transcribe(audio: Blob, lang: string, signal?: AbortSignal, script?: "roman"): Promise<{ text: string; language?: string; provider: string; tier: string }> {
    let res: Response;
    try {
      res = await fetch(`${BASE}/v1/ai/transcribe?lang=${encodeURIComponent(lang)}${script ? `&script=${script}` : ""}`, { method: "POST", headers: { "x-scout-project": project(), "content-type": audio.type || "audio/webm" }, body: audio, signal });
    } catch {
      throw new ScoutApiError(0, "provider_unavailable", "Can't reach the Scout API.");
    }
    const json = (await res.json().catch(() => ({}))) as { error?: ApiError["error"] } & { text?: string; language?: string; provider?: string; tier?: string };
    if (!res.ok) throw new ScoutApiError(res.status, json.error?.code ?? "internal", json.error?.message ?? `HTTP ${res.status}`, json.error?.details);
    return { text: json.text ?? "", language: json.language, provider: json.provider ?? "", tier: json.tier ?? "" };
  },

  async speak(text: string, lang: string): Promise<Blob> {
    const res = await fetch(`${BASE}/v1/ai/speak`, {
      method: "POST",
      headers: { "x-scout-project": project(), "content-type": "application/json" },
      body: JSON.stringify({ text, lang }),
    });
    if (!res.ok) throw new ScoutApiError(res.status, "provider_unavailable", `speech unavailable (${res.status})`);
    return res.blob();
  },

  /** A short-lived key for one live Talk to Scout call, briefed with the shop profile and the research on screen. */
  realtime: (body: { lang: "hi-IN" | "en-IN"; research?: { title: string } }) =>
    call<{ clientSecret: string; expiresAt: number; model: string }>("POST", "/v1/ai/realtime", body),

  /** The setup screens' voice guide: a new owner has no workspace, so these are authorized by the account. */
  guideStatus: () => call<{ realtime: "on" | "off" }>("GET", "/v1/account/guide"),
  guide: (body: { screen: "role" | "setup" | "steps"; lang: "hi-IN" | "en-IN"; accountType?: "business" | "freelancer" | "agency" }) =>
    call<{ clientSecret: string; expiresAt: number; model: string }>("POST", "/v1/account/guide", body),
};

export interface Health {
  ok: boolean;
  mode: "live" | "replay";
  creativeReplay?: boolean;
  provider: string;
  store: string;
  googleDocs: boolean;
  limits: { maxCalls: number; maxCostMicroUsd: number; taskTimeoutMs: number };
  /** "Scout, call me" is switched on (Bolna agent and key set). */
  moveCall?: "on" | "off";
}

export interface ExportResult {
  format: "markdown" | "obsidian" | "google_docs";
  url?: string;
  fallbackFrom?: string;
  reason?: string;
  files: Array<{ path: string; content: string }>;
}

export type GeneratedReel = {
  id: string;
  projectId: string;
  workspace: string;
  title: string;
  completedAt: string;
  durationSeconds: number | null;
  hasPoster: boolean;
  replay: boolean;
};

export type GeneratedReelsPage = { reels: GeneratedReel[]; before?: string };

const GENERATED_REELS_PATH = "/v1/account/reels";

export function generatedReelFile(reel: GeneratedReel, name: "reel.mp4" | "poster.jpg" | "download.mp4"): string {
  return apiUrl(`${GENERATED_REELS_PATH}/${encodeURIComponent(reel.projectId)}/${encodeURIComponent(reel.id)}/${name}`);
}

export interface RenderJobView {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  step: string | null;
  progress: number;
  durationSeconds: number | null;
  error: string | null;
}
export interface RenderState {
  available: boolean;
  /** Present when each shot is animated by AI, with a rough price in micro-USD (1,000,000 = $1). */
  motion: { estimateMicroUsd: number } | null;
  approvedAt: string | null;
  job: RenderJobView | null;
}
export interface RenderLinks {
  /** Direct, short-lived links when the server keeps reels in cloud storage; null when the page must fetch the file through the API. */
  links: { reel: string; download: string; poster: string } | null;
  durationSeconds: number | null;
}

export interface InterviewInfo {
  available: boolean;
  mode: "live" | "replay" | null;
  remaining: number | null;
  active?: InterviewCall;
  recovered?: InterviewCall;
}
export interface WebsiteContacts { emails: string[]; phones: string[]; sourceUrl: string }
export interface InterviewCall {
  id: string;
  channel: "phone" | "web";
  status: "calling" | "processing" | "done" | "failed";
  applied: string[];
  error: string | null;
}

const renderPath = (id: string, board: string) => `/v1/investigations/${encodeURIComponent(id)}/storyboards/${encodeURIComponent(board)}`;

/** One of the three photos setup asks the owner for. */
export type PhotoSlot = "shopfront" | "product" | "inside";
export type PhotoSource = PhotoSlot | "upload" | "website" | "maps" | "search";
export interface BusinessPhotoState {
  photos: Array<{ id: string; source: PhotoSource; reference: boolean }>;
  /** There is somewhere online to look for photos of this business. */
  canImport: boolean;
  /** The most kept from each source, including the owner's own. */
  limit: number;
}

export const api = {
  /** Shop memory (signed-in workspace only): what Scout keeps, where each fact came from. */
  memory: () => call<ShopMemory>("GET", "/v1/memory"),
  rememberSaid: (text: string) => call<{ added: ShopFact[] }>("POST", "/v1/memory/said", { text }),
  forgetFact: (id: string) => call<void>("DELETE", `/v1/memory/${encodeURIComponent(id)}`),
  forgetAll: () => call<{ removed: number }>("DELETE", "/v1/memory"),
  /** The whole user memory as linked markdown pages (MEM-01). */
  memoryBook: () => call<MemoryBook>("GET", "/v1/memory/pages"),
  forgetMemoryPage: (slug: string) => call<{ removed: number }>("DELETE", `/v1/memory/pages/${encodeURIComponent(slug)}`),
  /** A share or a download only the browser sees. Fire and forget: remembering never gets in the way. */
  memoryDid: (did: MemoryDidInput) => void call("POST", "/v1/memory/did", did).catch(() => undefined),
  /** Post a finished reel to the shop's own Instagram (Composio). A 409 carries `details.connectLink` to link it first. */
  postInstagramReel: (videoUrl: string, caption: string) => call<{ mediaId?: string }>("POST", "/v1/share/instagram/reel", { videoUrl, caption }),
  instagramResults: (mediaId: string) => call<{ metrics: Record<string, number>; say: string }>("GET", `/v1/share/instagram/results/${encodeURIComponent(mediaId)}`),
  /** Road and shop names around the visitor's city (IP location, no prompt), for the street drawn behind the page. */
  nearMe: (signal?: AbortSignal) => call<{ city: string | null; roads: string[]; shops: Array<{ name: string; kind: string; hi: string }> }>("GET", "/v1/near-me", undefined, signal),
  /** The shops standing at the phone's GPS point, nearest first (Google Maps and OpenStreetMap). */
  shopsHere: (lat: number, lng: number, accuracyM?: number, signal?: AbortSignal) => call<ShopsHere>("POST", "/v1/shops-here", { lat, lng, ...(accuracyM ? { accuracyM: Math.round(accuracyM) } : {}) }, signal),
  generatedReels: (before?: string, signal?: AbortSignal) =>
    call<GeneratedReelsPage>("GET", before ? `${GENERATED_REELS_PATH}?before=${encodeURIComponent(before)}` : GENERATED_REELS_PATH, undefined, signal),
  renderState: (id: string, board: string, signal?: AbortSignal) => call<RenderState>("GET", `${renderPath(id, board)}/render`, undefined, signal),
  approveStoryboard: (id: string, board: string) => call<RenderState>("POST", `${renderPath(id, board)}/approve`),
  startRender: (id: string, board: string) => call<{ job: RenderJobView }>("POST", `${renderPath(id, board)}/render`),
  renderJob: (id: string, board: string, job: string, signal?: AbortSignal) => call<{ job: RenderJobView }>("GET", `${renderPath(id, board)}/render/${job}`, undefined, signal),
  renderLinks: (id: string, board: string, job: string, signal?: AbortSignal) => call<RenderLinks>("GET", `${renderPath(id, board)}/render/${job}/links`, undefined, signal),
  /** A 7-day link to a finished reel that opens without signing in, for the WhatsApp hand-off (WA-01). `path` is relative to the API. */
  shareRender: (id: string, board: string, job: string) => call<{ path: string; expiresAt: string }>("POST", `${renderPath(id, board)}/render/${job}/share`),
  /** The Scout feed (FEED-03). Reading needs no sign-in; the rest is the owner's, in their own workspace. */
  feed: (cursor?: string, signal?: AbortSignal) => call<FeedPage>("GET", `/v1/feed${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, undefined, signal),
  business: (handle: string, signal?: AbortSignal) => call<BusinessPage>("GET", `/v1/businesses/${encodeURIComponent(handle)}`, undefined, signal),
  ownPage: (signal?: AbortSignal) => call<OwnPage>("GET", "/v1/business/page", undefined, signal),
  editPage: (edit: PageEditInput) => call<OwnPage>("PUT", "/v1/business/page", edit),
  publishReel: (input: PublishReelInput) => call<FeedPost>("POST", "/v1/business/posts", input),
  takeDown: (postId: string) => call<null>("DELETE", `/v1/business/posts/${encodeURIComponent(postId)}`),
  async renderFile(id: string, board: string, job: string, name: "reel.mp4" | "poster.jpg", signal?: AbortSignal): Promise<Blob> {
    const response = await fetch(`${BASE}${renderPath(id, board)}/render/${job}/file/${name}`, { headers: { "x-scout-project": project() }, signal });
    if (!response.ok) throw new Error("Could not load the video.");
    return response.blob();
  },
  interviewInfo: (signal?: AbortSignal) => call<InterviewInfo>("GET", "/v1/onboarding/call", undefined, signal),
  startPhoneInterview: (phone: string) => call<{ id: string }>("POST", "/v1/onboarding/call/phone", { phone, consent: true }),
  startWebInterview: () => call<{ id: string }>("POST", "/v1/onboarding/call/web", { consent: true }),
  /** Mints the single-use browser call session. Bolna's SDK takes the JSON back as it is. */
  webInterviewSession: (id: string) => call<never>("POST", `/v1/onboarding/call/${id}/session`),
  interviewCall: (id: string, signal?: AbortSignal) => call<InterviewCall>("GET", `/v1/onboarding/call/${id}`, undefined, signal),
  health: (signal?: AbortSignal) => call<Health>("GET", "/v1/health", undefined, signal),
  /** Scout rings the owner and talks this week's move through. */
  callMe: (body: { phone: string; shop: string; area?: string; promote: string; why?: string; hook?: string; avoid?: string; street?: string }) =>
    call<{ status: string; executionId: string; to: string }>("POST", "/v1/move/call", body),
  shopLookup: (query: string, signal?: AbortSignal) => call<{ mode: StreetReport["mode"]; shop: StreetReport["shop"] }>("POST", "/v1/shop-lookup", { query }, signal),
  /** Signed out: the street report and this week's move for a shop, by Maps link or name and area. */
  weeklyMove: (query: string, signal?: AbortSignal, ownerSays?: string) => call<{ report: StreetReport; move: WeeklyMove }>("POST", "/v1/weekly-move", { query, ...(ownerSays ? { ownerSays } : {}) }, signal),
  profile: (signal?: AbortSignal) => optional<BusinessProfile>("/v1/business/profile", signal),
  websiteContacts: (signal?: AbortSignal) => call<WebsiteContacts | null>("GET", "/v1/business/contacts", undefined, signal),
  createProfile: (link: string, mapsLink?: string) => call<BusinessProfile>("POST", "/v1/business/profile", mapsLink ? { link, mapsLink } : { link }),
  enrichProfile: (profileId: string, link: string) => call<BusinessProfile>("POST", `/v1/business/profile/${encodeURIComponent(profileId)}/maps`, { link }),
  editProfile: (edit: ProfileEditInput) => call<BusinessProfile>("PUT", "/v1/business/profile", edit),
  photos: (signal?: AbortSignal) => call<BusinessPhotoState>("GET", "/v1/business/photos", undefined, signal),
  /** `more` says further photos follow, so the references are chosen once, after the last. */
  addPhoto: (data: string, more: boolean, kind?: PhotoSlot) => call<BusinessPhotoState>("POST", "/v1/business/photos", { data, more, kind }),
  importPhotos: () => call<BusinessPhotoState>("POST", "/v1/business/photos/import"),
  /** The owner's pick of the photos that guide their reels (up to three). */
  choosePhotos: (ids: string[]) => call<BusinessPhotoState>("POST", "/v1/business/photos/references", { ids }),
  removePhoto: (id: string) => call<BusinessPhotoState>("DELETE", `/v1/business/photos/${encodeURIComponent(id)}`),
  async photoImage(id: string, signal?: AbortSignal): Promise<Blob> {
    const response = await fetch(`${BASE}/v1/business/photos/${encodeURIComponent(id)}`, {
      headers: { "x-scout-project": project() }, signal,
    });
    if (!response.ok) throw new Error("Could not load that photo.");
    return response.blob();
  },
  market: (signal?: AbortSignal) => call<{ suggestion: MarketSuggestion; market: MarketKind | null }>("GET", "/v1/business/market", undefined, signal),
  draftPitch: (language: OutreachLanguage, signal?: AbortSignal) => call<Pitch>("GET", `/v1/outreach/pitch?language=${language}`, undefined, signal),
  findProspects: (input: ProspectSearchInput) => call<ProspectSearch>("POST", "/v1/outreach/prospects", input),
  /** Whether this server can really ring a team phone right now (never which numbers). */
  testCallStatus: (signal?: AbortSignal) =>
    call<{ ready: boolean; quietHours: boolean; callsLeftToday: number }>("GET", "/v1/outreach/test-call", undefined, signal),
  startCall: (input: OutreachCallInput) => call<OutreachCall>("POST", "/v1/outreach/calls", input),
  callStatus: (id: string, prospectId: string, signal?: AbortSignal) =>
    call<OutreachCall>("GET", `/v1/outreach/calls/${encodeURIComponent(id)}?prospect=${encodeURIComponent(prospectId)}`, undefined, signal),
  storyboard: (id: string, revision?: number, signal?: AbortSignal) =>
    optional<Storyboard>(storyboardPath(id), signal, revision === undefined ? {} : { revision: String(revision) }),
  createStoryboard: (id: string, input: StoryboardInput) => call<Storyboard>("POST", storyboardPath(id), input),
  chooseHook: (id: string, board: string, option: number) => call<Storyboard>("POST", `/v1/investigations/${encodeURIComponent(id)}/storyboards/${encodeURIComponent(board)}/hook`, { option }),
  storyboardImages: (id: string, board: string, signal?: AbortSignal) =>
    call<{ available: boolean; ready: number[] }>("GET", imagesPath(id, board), undefined, signal),
  generateImage: (id: string, board: string, shot: number) =>
    call<{ shot: number }>("POST", `${imagesPath(id, board)}/${shot}`),
  async storyboardImage(id: string, board: string, shot: number, signal?: AbortSignal): Promise<Blob> {
    const response = await fetch(`${BASE}${imagesPath(id, board)}/${shot}`, {
      headers: { "x-scout-project": project() }, signal,
    });
    if (!response.ok) throw new Error("Could not load the saved still for this shot.");
    return response.blob();
  },
  list: () => call<{ investigations: Array<{ id: string; title: string; activeRevision: number; updatedAt: string }> }>("GET", "/v1/investigations"),
  capture: (c: { url?: string; title?: string; selectedText?: string; playbackSeconds?: number; interval?: [number, number]; source: "web" | "sample" }) =>
    call<Capture>("POST", "/v1/captures", c),
  /** `lang`: the language the owner spoke, when it isn't what `text` is written in (a live call's request is the model's words). */
  create: (text: string, captureId?: string, maxCalls?: number, lang?: "hi-IN" | "en-IN") =>
    call<InvestigationView>("POST", "/v1/investigations", { text, captureId, idempotencyKey: key(), budget: maxCalls ? { maxCalls } : undefined, lang }),
  get: (id: string, revision?: number, signal?: AbortSignal) =>
    call<InvestigationView>("GET", `/v1/investigations/${encodeURIComponent(id)}${revision ? `?revision=${revision}` : ""}`, undefined, signal),
  revise: (id: string, text: string, baseRevision: number, captureId?: string, maxCalls?: number, lang?: "hi-IN" | "en-IN") =>
    call<InvestigationView | { export: ExportResult }>("POST", `/v1/investigations/${id}/revise`, {
      text,
      baseRevision,
      captureId,
      idempotencyKey: key(),
      budget: maxCalls ? { maxCalls } : undefined,
      lang,
    }),
  restore: (id: string, baseRevision: number, targetRevision: number) =>
    call<InvestigationView>("POST", `/v1/investigations/${id}/restore`, { baseRevision, targetRevision, idempotencyKey: key() }),
  exportBrief: (id: string, revision: number, format: ExportResult["format"]) =>
    call<{ export: ExportResult }>("POST", `/v1/investigations/${id}/export`, { revision, format }),
  cancel: (runId: string) => call<unknown>("POST", `/v1/runs/${runId}/cancel`),
};

const storyboardPath = (id: string) => `/v1/investigations/${encodeURIComponent(id)}/storyboard`;
const imagesPath = (id: string, board: string) =>
  `/v1/investigations/${encodeURIComponent(id)}/storyboards/${encodeURIComponent(board)}/images`;

async function optional<T>(path: string, signal?: AbortSignal, query: Record<string, string> = {}): Promise<T | null> {
  const params = new URLSearchParams({ ...query, optional: "1" });
  try {
    return await call<T | null>("GET", `${path}?${params}`, undefined, signal);
  } catch (error) {
    if (error instanceof ScoutApiError && error.status === 404) return null;
    throw error;
  }
}

/**
 * Server-sent events over fetch (so we can send the project header).
 * Events are hints: the caller refetches authoritative state on each one and on reconnect.
 */
export function subscribe(id: string, onEvent: (e: ScoutEvent) => void): () => void {
  const ac = new AbortController();
  (async () => {
    try {
      const res = await fetch(`${BASE}/v1/investigations/${id}/events`, { headers: { "x-scout-project": project() }, signal: ac.signal });
      if (!res.body) return;
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const data = chunk.split("\n").find((l) => l.startsWith("data: "));
          if (data) onEvent(JSON.parse(data.slice(6)) as ScoutEvent);
        }
      }
    } catch {
      /* closed or offline: polling in the caller covers it */
    }
  })();
  return () => ac.abort();
}
