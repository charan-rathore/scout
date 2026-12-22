/**
 * @scout/contracts — the single source of truth for every shape that crosses a
 * module, process or network boundary. Change a schema here first, then the
 * code that uses it. Bump CONTRACTS_VERSION on any breaking change and log it in docs/plan.md.
 */
import { z } from "zod";

export const CONTRACTS_VERSION = "0.27.0";

/* ------------------------------------------------------------------ ids */

export const Id = z.string().min(1).max(80);
export type Id = z.infer<typeof Id>;

/* --------------------------------------------------------------- capture */

/** What the user was looking at when they spoke. Frozen once, never mutated. */
export const CaptureInput = z.object({
  projectId: Id,
  url: z.string().url().optional(),
  title: z.string().max(300).optional(),
  /** Visible text the user selected or the extension extracted (truncated server-side). */
  selectedText: z.string().max(4000).optional(),
  mediaAssetId: Id.optional(),
  /** Playback position in seconds when the user activated Scout. */
  playbackSeconds: z.number().min(0).optional(),
  /** User-confirmed interval of interest, seconds. */
  interval: z.tuple([z.number().min(0), z.number().min(0)]).optional(),
  source: z.enum(["extension", "web", "upload", "sample"]).default("web"),
});
export type CaptureInput = z.infer<typeof CaptureInput>;

export const Capture = CaptureInput.extend({
  id: Id,
  createdAt: z.string(),
  contentHash: z.string(),
});
export type Capture = z.infer<typeof Capture>;

/* ----------------------------------------------------------------- scope */

/**
 * Research scope. Every field is an explicit user constraint or a default the
 * compiler stated. Field names matter: task dependencies are declared against them.
 */
export const Scope = z.object({
  objective: z.string().min(1).max(400),
  market: z.string().length(2).default("IN"),
  category: z.string().min(1).max(80),
  /** e.g. ["white cast"] — the customer problem / angle under investigation. */
  topics: z.array(z.string().min(1).max(80)).max(8).default([]),
  brandOrigin: z.enum(["any", "indian"]).default("any"),
  priceMax: z.number().positive().optional(),
  priceMin: z.number().nonnegative().optional(),
  currency: z.literal("INR").default("INR"),
  /** Phrases the user explicitly negated: "not Lakmé", "no influencer ads". */
  exclude: z.array(z.string().min(1).max(80)).max(8).default([]),
  captureId: Id.optional(),
});
export type Scope = z.infer<typeof Scope>;
export type ScopeField = keyof Scope;

/** A partial update; `null` removes an optional constraint. */
export const ScopePatch = z
  .object({
    objective: z.string().min(1).max(400),
    market: z.string().length(2),
    category: z.string().min(1).max(80),
    topics: z.array(z.string().min(1).max(80)).max(8),
    brandOrigin: z.enum(["any", "indian"]),
    priceMax: z.number().positive().nullable(),
    priceMin: z.number().nonnegative().nullable(),
    exclude: z.array(z.string().min(1).max(80)).max(8),
  })
  .partial()
  .strict();
export type ScopePatch = z.infer<typeof ScopePatch>;

/* ----------------------------------------------------------------- tasks */

/** `search_trends` (added in 0.25.0, TREND-01): what buyers are searching for more often right now, from Google Trends rising queries. */
export const TaskKind = z.enum(["comparable_ads", "consumer_discussions", "price_check", "search_trends"]);
export type TaskKind = z.infer<typeof TaskKind>;

/** Human words for task kinds; the UI never shows the enum. */
export const TASK_LABEL: Record<TaskKind, string> = {
  comparable_ads: "Comparable ads",
  consumer_discussions: "Customer research",
  price_check: "Price checks",
  search_trends: "Search trends",
};

/* ------------------------------------------------- intermediate repr (IR) */

export const CreateInvestigationOp = z.object({
  operation: z.literal("create_investigation"),
  scope: Scope,
  requestedTasks: z.array(TaskKind).min(1),
});

export const ReviseOp = z.object({
  operation: z.literal("revise_investigation"),
  baseRevision: z.number().int().positive(),
  scopePatch: ScopePatch,
  /** Task kinds the user explicitly asked to keep ("keep the customer research"). */
  preserve: z.array(TaskKind).default([]),
  /** Task kinds the user explicitly asked to (re)run. */
  requestedTasks: z.array(TaskKind).default([]),
});

export const RestoreOp = z.object({
  operation: z.literal("restore_revision"),
  baseRevision: z.number().int().positive(),
  targetRevision: z.number().int().positive(),
});

export const ExportOp = z.object({
  operation: z.literal("export_investigation"),
  revision: z.number().int().positive(),
  format: z.enum(["markdown", "obsidian", "google_docs"]),
});

export const ClarifyOp = z.object({
  operation: z.literal("clarify"),
  question: z.string().min(1),
  /** Why the compiler could not proceed. */
  reason: z.enum(["ambiguous_reference", "conflicting_constraints", "unsupported", "missing_category"]),
  options: z.array(z.string()).max(4).default([]),
});

/** "Iss hafte kya promote karu?": the ask for this week's move, not an investigation. No arguments: the shop's profile and street decide. */
export const WeeklyMoveOp = z.object({
  operation: z.literal("weekly_move"),
});

export const ResearchOp = z.discriminatedUnion("operation", [
  CreateInvestigationOp,
  ReviseOp,
  RestoreOp,
  ExportOp,
  ClarifyOp,
  WeeklyMoveOp,
]);
export type ResearchOp = z.infer<typeof ResearchOp>;
export type WeeklyMoveOp = z.infer<typeof WeeklyMoveOp>;
export type CreateInvestigationOp = z.infer<typeof CreateInvestigationOp>;
export type ReviseOp = z.infer<typeof ReviseOp>;
export type RestoreOp = z.infer<typeof RestoreOp>;
export type ClarifyOp = z.infer<typeof ClarifyOp>;

/* -------------------------------------------------------------- evidence */

/** How much weight a finding carries. The UI colours these differently; never merge them. */
export const ClaimType = z.enum([
  "observation", // a public artefact that exists (an ad, a listing)
  "anecdote", // a consumer said this (a post, a comment)
  "inferred_pattern", // computed across evidence by Scout
  "hypothesis", // a proposed marketing experiment
]);
export type ClaimType = z.infer<typeof ClaimType>;

export const ExecutionMode = z.enum(["live", "replay"]);
export type ExecutionMode = z.infer<typeof ExecutionMode>;

export const Evidence = z.object({
  id: Id,
  taskKind: TaskKind,
  claimType: ClaimType,
  title: z.string().min(1).max(300),
  snippet: z.string().max(1200).default(""),
  url: z.string().url(),
  /** Attributes the scope checker reads. Unknown stays undefined, never guessed. */
  attributes: z
    .object({
      brand: z.string().optional(),
      brandOrigin: z.enum(["indian", "international", "unknown"]).optional(),
      country: z.string().optional(),
      priceInr: z.number().positive().optional(),
      platform: z.string().optional(),
      startedAt: z.string().optional(),
      engagement: z.number().nonnegative().optional(),
      matchedTopics: z.array(z.string()).optional(),
      /** Ads only: how many near-identical ads from the same advertiser were collapsed into this one (>= 2). */
      variants: z.number().int().min(2).optional(),
    })
    .default({}),
  provenance: z.object({
    provider: z.string(),
    endpoint: z.string(),
    callId: z.string().optional(),
    retrievedAt: z.string(),
    mode: ExecutionMode,
  }),
  /** sha256 over provider+url+title; identical findings across runs dedupe to one record. */
  contentHash: z.string(),
});
export type Evidence = z.infer<typeof Evidence>;

/** Why a piece of evidence is or is not part of a revision. */
export const Applicability = z.enum([
  "active", // gathered by this revision's run
  "reused", // carried from an earlier revision, still in scope
  "preserved", // kept because the user asked, scope changed underneath it
  "excluded", // out of scope for this revision (kept in history)
  "needs_check", // a constraint can't be verified from what we know (e.g. price unknown)
]);
export type Applicability = z.infer<typeof Applicability>;

/* ------------------------------------------------------------- revisions */

export const TaskDecision = z.object({
  kind: TaskKind,
  action: z.enum(["run", "reuse", "preserve", "skip"]),
  cacheKey: z.string(),
  /** Scope fields whose change forced a rerun, for the "why" line in the UI. */
  changedDependencies: z.array(z.string()).default([]),
  reusedFromRevision: z.number().int().positive().optional(),
});
export type TaskDecision = z.infer<typeof TaskDecision>;

/** The exact words that made a revision: the commit message of "GitHub for what you said" (added in 0.7.0). */
export const SpokenChannel = z.enum(["browser", "wispr", "phone", "keyboard", "unknown"]);
export const Said = z.object({
  text: z.string().min(1).max(2000),
  lang: z.string().max(16).optional(),
  channel: SpokenChannel.default("unknown"),
});
export type Said = z.infer<typeof Said>;
export type SaidInput = z.input<typeof Said>;

export const Revision = z.object({
  investigationId: Id,
  number: z.number().int().positive(),
  parentNumber: z.number().int().positive().nullable(),
  scope: Scope,
  operation: ResearchOp,
  plan: z.array(TaskDecision),
  /** Plain-language change summary: "Price capped at ₹500. Customer research retained." */
  summary: z.array(z.string()),
  createdAt: z.string(),
  idempotencyKey: z.string().optional(),
  /** What the person said, verbatim, when this revision was made. Absent for revisions made before 0.7.0 and for button restores. */
  said: Said.optional(),
  /** The weekly move this revision recorded (added in 0.13.0, MOVE-02). Present only on `weekly_move` revisions. */
  move: z.lazy(() => WeeklyMove).optional(),
  /**
   * The street report the move was built from, and the words it was looked up by (added in 0.15.0, STREET-03). A reel or a later move
   * for the same shop reuses it instead of paying for the same research again. Present only on `weekly_move` revisions made since 0.15.0.
   */
  street: z.lazy(() => z.object({ query: z.string().max(500), report: StreetReport })).optional(),
});
export type Revision = z.infer<typeof Revision>;

export const RunStatus = z.enum(["queued", "running", "partial", "completed", "failed", "cancelled"]);
export type RunStatus = z.infer<typeof RunStatus>;

export const RunStats = z.object({
  externalCalls: z.number().int().nonnegative().default(0),
  cacheHits: z.number().int().nonnegative().default(0),
  reusedEvidence: z.number().int().nonnegative().default(0),
  costMicroUsd: z.number().int().nonnegative().default(0),
  failures: z.number().int().nonnegative().default(0),
  durationMs: z.number().int().nonnegative().default(0),
  /** The limits this run was held to, so every run carries its own receipt. */
  maxCalls: z.number().int().positive().optional(),
  maxCostMicroUsd: z.number().int().positive().optional(),
});
export type RunStats = z.infer<typeof RunStats>;

export const Run = z.object({
  id: Id,
  investigationId: Id,
  revisionNumber: z.number().int().positive(),
  status: RunStatus,
  mode: ExecutionMode,
  stats: RunStats,
  errors: z.array(z.object({ task: TaskKind, message: z.string() })).default([]),
  startedAt: z.string(),
  finishedAt: z.string().optional(),
});
export type Run = z.infer<typeof Run>;

export const Investigation = z.object({
  id: Id,
  projectId: Id,
  title: z.string(),
  activeRevision: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Investigation = z.infer<typeof Investigation>;

/* ----------------------------------------------------------- media prints */

export const MediaSegment = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  label: z.enum(["hook", "problem", "product_intro", "demonstration", "social_proof", "offer_cta", "other"]),
  /** Model interpretation, never a verified fact. */
  labelSource: z.enum(["heuristic", "model", "human"]),
  transcript: z.string().default(""),
  onScreenText: z.array(z.string()).default([]),
  frameRefs: z.array(z.string()).default([]),
});
export type MediaSegment = z.infer<typeof MediaSegment>;

export const MediaFingerprint = z.object({
  assetId: Id,
  contentHash: z.string(),
  durationSeconds: z.number().positive(),
  language: z.string().optional(),
  pipeline: z.object({ asr: z.string(), aligner: z.string().optional(), version: z.string() }),
  segments: z.array(MediaSegment),
  synthetic: z.boolean().default(false),
});
export type MediaFingerprint = z.infer<typeof MediaFingerprint>;

/* ------------------------------------------------------------ API shapes */

export const InstructionInput = z.object({
  /** What Wispr Flow (or the keyboard) put in the box. */
  text: z.string().min(1).max(2000),
  captureId: Id.optional(),
  idempotencyKey: z.string().min(8).max(80),
  /** The user's own cap on provider calls for the run this instruction starts. The server cap still applies. */
  budget: z.object({ maxCalls: z.number().int().min(1).max(20) }).optional(),
  /** How the words arrived, kept with the revision (0.7.0). */
  channel: SpokenChannel.optional(),
  /**
   * The language the owner spoke in, when the client knows it better than `text` shows: in a live call `text` is the
   * request the voice model wrote, often in English, from an owner who spoke Hindi (0.26.0). Kept as `said.lang`.
   */
  lang: z.enum(["hi-IN", "en-IN"]).optional(),
});
export type InstructionInput = z.infer<typeof InstructionInput>;

export const ReviseInput = InstructionInput.extend({
  baseRevision: z.number().int().positive(),
});
export type ReviseInput = z.infer<typeof ReviseInput>;

export const RestoreInput = z.object({
  baseRevision: z.number().int().positive(),
  targetRevision: z.number().int().positive(),
  idempotencyKey: z.string().min(8).max(80),
});

export const ExportInput = z.object({
  revision: z.number().int().positive(),
  format: z.enum(["markdown", "obsidian", "google_docs"]),
});

export const EvidenceView = Evidence.extend({ applicability: Applicability, note: z.string().optional() });
export type EvidenceView = z.infer<typeof EvidenceView>;

export const InvestigationView = z.object({
  investigation: Investigation,
  revision: Revision,
  revisions: z.array(
    Revision.pick({ number: true, parentNumber: true, summary: true, createdAt: true, said: true }).extend({
      /** A restore's target: its words, not its parent's (the revision it was restored from), are what it brought back (0.26.0). */
      restoredFrom: z.number().int().positive().optional(),
    }),
  ),
  run: Run.optional(),
  evidence: z.array(EvidenceView),
  insights: z.array(
    z.object({ claimType: z.enum(["inferred_pattern", "hypothesis"]), text: z.string(), basis: z.array(Id) }),
  ),
});
export type InvestigationView = z.infer<typeof InvestigationView>;

/* ------------------------------------------------- business profile (onboarding) */

/** Where a profile field came from. A field with no source was never filled. */
export const ProfileSourceKind = z.enum(["website", "maps", "interview", "manual"]);
export type ProfileSourceKind = z.infer<typeof ProfileSourceKind>;

/** A recurring thing the business's own customers say. Every quote is a verbatim excerpt of a retrieved review (checked, not trusted). */
export const CustomerVoiceTheme = z.object({
  theme: z.string().min(1).max(120),
  sentiment: z.enum(["positive", "negative", "mixed"]),
  quotes: z
    .array(z.object({ text: z.string().min(1).max(400), rating: z.number().min(0).max(5).optional(), source: z.string().max(200) }))
    .min(1)
    .max(4),
});
export type CustomerVoiceTheme = z.infer<typeof CustomerVoiceTheme>;

export const ProfileSource = z.object({
  kind: ProfileSourceKind,
  url: z.string().max(500).optional(),
  provider: z.string().max(80).optional(),
  callId: z.string().max(80).optional(),
  mode: ExecutionMode,
  retrievedAt: z.string(),
});
export type ProfileSource = z.infer<typeof ProfileSource>;

/** Who a business sells to: people (`b2c`), other businesses (`b2b`), or both (added in 0.9.0). */
export const MarketKind = z.enum(["b2c", "b2b", "both"]);
export type MarketKind = z.infer<typeof MarketKind>;

/** Scout's guess at `MarketKind`, pre-selected for the owner to confirm. Never acted on until the owner sets `market`. */
export const MarketSuggestion = z.object({
  kind: MarketKind,
  /** Short reasons in plain words ("Google lists it as a wholesaler"). */
  reasons: z.array(z.string().max(200)).max(4).default([]),
  by: z.enum(["rules", "model"]),
});
export type MarketSuggestion = z.infer<typeof MarketSuggestion>;

/**
 * What Scout knows about one business, built from its website and Google Maps listing and refined by a voice interview.
 * `category` uses the same open vocabulary as `Scope.category`. Numbers (rating, review count) come from the listing, never from a model.
 */
/**
 * What the owner approves the B2B caller to say when a business asks about price, minimum order, delivery or anything else
 * (added in 0.12.0). The caller answers only from these; anything else is "the team will confirm". Saved on the profile so every
 * pitch reuses them; a pitch may carry an edited copy.
 */
export const SalesAnswers = z.object({
  /** Prices they are OK to share: "Filter coffee ₹450/kg, minimum 5 kg". */
  prices: z.string().trim().max(400).optional(),
  /** Delivery, minimum order and payment terms: "Free delivery in HSR above ₹2,000; UPI or 15-day credit". */
  terms: z.string().trim().max(400).optional(),
  /** Other short answers: { question: "Do you do custom blends?", answer: "Yes, from 10 kg" }. */
  faqs: z.array(z.object({ question: z.string().trim().min(3).max(160), answer: z.string().trim().min(1).max(300) })).max(6).default([]),
});
export type SalesAnswers = z.infer<typeof SalesAnswers>;

export const ProfileFields = z.object({
  name: z.string().min(1).max(120),
  category: z.string().min(1).max(80).optional(),
  summary: z.string().max(600).optional(),
  offerings: z.array(z.string().min(1).max(80)).max(10).default([]),
  priceRange: z.object({ min: z.number().nonnegative().optional(), max: z.number().positive().optional(), currency: z.literal("INR").default("INR") }).optional(),
  location: z.object({ address: z.string().max(240).optional(), city: z.string().max(80).optional() }).optional(),
  rating: z.object({ value: z.number().min(0).max(5), count: z.number().int().nonnegative(), source: z.literal("google_maps") }).optional(),
  audience: z.string().max(240).optional(),
  tone: z.string().max(120).optional(),
  languages: z.array(z.string().min(1).max(30)).max(6).default([]),
  competitors: z.array(z.string().min(1).max(80)).max(10).default([]),
  customerVoice: z.array(CustomerVoiceTheme).max(8).default([]),
  website: z.string().url().max(500).optional(),
  mapsUrl: z.string().url().max(500).optional(),
  /** Who the business sells to, as the owner confirmed it (added in 0.9.0). Absent until they confirm. */
  market: MarketKind.optional(),
  /** Answers the owner approved for the B2B caller (added in 0.12.0). Absent until they write some. */
  salesAnswers: SalesAnswers.optional(),
});
export type ProfileFields = z.infer<typeof ProfileFields>;

export const BusinessProfile = ProfileFields.extend({
  id: Id,
  projectId: Id,
  sources: z.array(ProfileSource).default([]),
  /** Field name -> where it came from (`name: "maps"`). */
  fieldSources: z.record(z.string(), ProfileSourceKind).default({}),
  /** The owner has looked at it and said it is right. Research uses a profile whether or not it is confirmed, and says so. */
  confirmed: z.boolean().default(false),
  /** Scout's pre-selected answer for `market` (added in 0.9.0). */
  marketSuggestion: MarketSuggestion.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type BusinessProfile = z.infer<typeof BusinessProfile>;

/** A website or Google Maps link, as the owner pasted it. */
export const ProfileLinkInput = z.object({
  link: z.string().trim().min(4).max(500),
  /** Optional Google Maps listing given beside a website; pins the exact listing and its reviews (added in 0.6.0). */
  mapsLink: z.string().trim().min(4).max(500).optional(),
});
export type ProfileLinkInput = z.infer<typeof ProfileLinkInput>;

/** The owner's corrections. Any field they send is recorded as `manual`. */
export const ProfileEditInput = ProfileFields.partial().extend({ confirmed: z.boolean().optional() });
export type ProfileEditInput = z.infer<typeof ProfileEditInput>;

/* ------------------------------------------------------------------ street report (added in 0.8.0) */

/**
 * The Gali Report: one shop seen against its street. Everything in it comes from retrieved listings, reviews and ad-library rows,
 * computed by fixed rules (no model writes a number or a finding). Asked for without signing in, so it holds no personal data:
 * no reviewer names, no phone numbers, no emails.
 */
export const StreetReportInput = z.object({
  /** A Google Maps link to the shop, or its name and area as text ("Ajanta Sweets, Civil Lines, Bareilly"). */
  query: z.string().trim().min(3).max(500),
});
export type StreetReportInput = z.infer<typeof StreetReportInput>;

/** "Use my location": the phone's GPS point, to list the shops standing at it. Nothing is stored. */
export const ShopsHereInput = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** The phone's own accuracy estimate in metres, shown so the owner knows how sure the dot is. */
  accuracyM: z.number().min(0).max(100_000).optional(),
});
export type ShopsHereInput = z.infer<typeof ShopsHereInput>;
export const HereShop = z.object({
  title: z.string().min(1).max(200),
  category: z.string().max(120).optional(),
  address: z.string().max(300).optional(),
  rating: z.number().min(0).max(5).optional(),
  lat: z.number(),
  lng: z.number(),
  distanceM: z.number().int().min(0),
  source: z.enum(["Google Maps", "OpenStreetMap"]),
  mapsUrl: z.string().url().optional(),
});
export type HereShop = z.infer<typeof HereShop>;
/**
 * Shop memory: what Scout keeps for a signed-in shop, private to its workspace. Only what the owner said, or what came
 * from the shop's own listing, reviews or connected accounts; never Scout's guesses. Each fact keeps where it came from.
 */
export const ShopFactKind = z.enum(["product", "price", "timing", "plan", "avoid", "customer", "result", "note"]);
export const ShopFact = z.object({
  id: z.string().min(1).max(64),
  kind: ShopFactKind,
  text: z.string().trim().min(2).max(400),
  source: z.enum(["owner", "listing", "reviews", "instagram"]),
  /** The owner's exact words, when the fact came from something they said. */
  said: z.string().max(600).optional(),
  at: z.string(),
});
export type ShopFact = z.infer<typeof ShopFact>;
export const ShopFactInput = ShopFact.pick({ kind: true, text: true, source: true, said: true }).partial({ source: true, said: true });
export type ShopFactInput = z.infer<typeof ShopFactInput>;
export const ShopMemory = z.object({ facts: z.array(ShopFact), store: z.enum(["mongodb", "postgres", "memory"]) });
export type ShopMemory = z.infer<typeof ShopMemory>;

/**
 * User memory (MEM-01): a log of what the owner said, asked and did, and what Scout made for them, private to the workspace.
 * The linked markdown pages are compiled from this log each time they are read, so nothing has to run on a schedule.
 */
export const MemoryEventKind = z.enum(["said", "asked", "call", "made", "did"]);
export type MemoryEventKind = z.infer<typeof MemoryEventKind>;
export const MemoryEvent = z.object({
  id: z.string().min(1).max(64),
  at: z.string(),
  kind: MemoryEventKind,
  title: z.string().trim().min(1).max(200),
  /** The owner's own words: spoken, typed, or their lines on a call. */
  words: z.string().max(8000).optional(),
  /** What Scout made or said back (a script, both sides of a call). Never a fact about the shop. */
  detail: z.array(z.string().max(600)).max(80).optional(),
  /** Events about one thing share a page. `from` is the research an ad came out of. */
  thread: z.object({ type: z.enum(["research", "ad", "call"]), id: z.string().min(1).max(80), title: z.string().max(200).optional(), from: z.string().max(80).optional() }).optional(),
  channel: SpokenChannel.optional(),
  /** True when it came from a recorded sample, not from this owner or a live provider. */
  replay: z.boolean().optional(),
});
export type MemoryEvent = z.infer<typeof MemoryEvent>;
export const MemoryEventInput = MemoryEvent.omit({ id: true, at: true });
export type MemoryEventInput = z.infer<typeof MemoryEventInput>;

/** An action only the browser knows about (a share or a download). Everything else is recorded by the server. */
export const MemoryDidInput = z.object({
  action: z.enum(["shared", "copied_link", "downloaded"]),
  what: z.string().trim().min(1).max(160),
});
export type MemoryDidInput = z.infer<typeof MemoryDidInput>;

/** One markdown page. Pages link to each other with `[[slug|label]]`, which Obsidian also reads. */
export const MemoryPage = z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/), title: z.string().min(1).max(200), markdown: z.string() });
export type MemoryPage = z.infer<typeof MemoryPage>;
export const MemoryBook = z.object({ pages: z.array(MemoryPage).min(1), events: z.number().int().min(0) });
export type MemoryBook = z.infer<typeof MemoryBook>;

export const ShopsHere = z.object({
  lat: z.number(),
  lng: z.number(),
  area: z.string().max(200).optional(),
  shops: z.array(HereShop).max(12),
  sources: z.array(z.string()).max(6),
});
export type ShopsHere = z.infer<typeof ShopsHere>;

export const StreetPlace = z.object({
  title: z.string(),
  category: z.string().optional(),
  address: z.string().optional(),
  rating: z.object({ value: z.number().min(0).max(5), count: z.number().int().nonnegative() }).optional(),
  /** 1-based position in Google Maps' results for the report's search; absent when the place was not in the results. */
  rank: z.number().int().positive().optional(),
  mapsUrl: z.string().url().optional(),
  /** Live Meta ads found for this name: true/false when checked, absent when not checked. */
  runsMetaAds: z.boolean().optional(),
  adCount: z.number().int().nonnegative().optional(),
  adsUrl: z.string().url().optional(),
  /** The listing's published map position, for plotting the street. */
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});
export type StreetPlace = z.infer<typeof StreetPlace>;

/** Words the shop's own customers keep using, counted once per review that uses them. */
export const StreetPhrase = z.object({
  phrase: z.string(),
  reviews: z.number().int().positive(),
  /** Mean star rating of the reviews that use it, when they carry one. Low = a complaint, not a hook. */
  meanRating: z.number().min(0).max(5).optional(),
  tone: z.enum(["praise", "complaint", "neutral"]),
  /** An excerpt of one real review that uses the phrase (no reviewer name). */
  example: z.string(),
});
export type StreetPhrase = z.infer<typeof StreetPhrase>;

export const StreetFinding = z.object({
  kind: z.enum(["rank", "reviews", "rating", "ads", "voice", "complaint"]),
  /** Plain English, with the numbers. */
  text: z.string(),
  /** The same finding as Scout says it out loud, in Hinglish. */
  spoken: z.string(),
  evidence: z.array(z.object({ label: z.string(), url: z.string().url().optional() })),
});
export type StreetFinding = z.infer<typeof StreetFinding>;

export const StreetReport = z.object({
  id: Id,
  mode: ExecutionMode,
  generatedAt: z.string(),
  /** The Google Maps search the street was read from, e.g. "Bakery in Indiranagar, Bengaluru". */
  search: z.string(),
  shop: StreetPlace,
  /** Nearby rivals in Google's order, the shop itself excluded. */
  rivals: z.array(StreetPlace),
  phrases: z.array(StreetPhrase),
  findings: z.array(StreetFinding),
  /** What Scout says first, built only from `findings`. */
  spoken: z.string(),
  /** Reviews read for `phrases`, and how many of them had words. */
  reviewsRead: z.number().int().nonnegative(),
  cost: z.object({ microUsd: z.number().int().nonnegative(), calls: z.number().int().nonnegative() }),
  /** Limits a reader should know (which rivals were checked for ads, what "rank" means). */
  notes: z.array(z.string()),
  /** Every shop mapped within a radius, by kind (OpenStreetMap). Few mapped is not few shops. */
  nearby: z.object({
    radiusM: z.number(), source: z.literal("OpenStreetMap"), url: z.string().url(), total: z.number().int(),
    counts: z.array(z.object({ kind: z.string(), label: z.string(), count: z.number().int() })),
    /** Places that bring people past the shop (schools, temples, stops, offices...), each with what it means for the day. */
    drivers: z.array(z.object({ kind: z.string(), label: z.object({ en: z.string(), hi: z.string() }), count: z.number().int(), hint: z.object({ en: z.string(), hi: z.string() }) })).optional(),
  }).optional(),
  /** What the open web says about the shop (Firecrawl search and its own site), when that was read. */
  web: z.object({
    mentions: z.array(z.object({ title: z.string(), url: z.string().url(), snippet: z.string().optional(), site: z.string(), kind: z.enum(["listing", "social", "news", "own", "other"]), stat: z.string().optional() })),
    site: z.object({ url: z.string().url(), title: z.string().optional(), description: z.string().optional(), excerpt: z.string().optional() }).optional(),
    onListings: z.array(z.string()),
    onSocial: z.array(z.string()),
    /** "Firecrawl", "Tavily" or both: which services read the web for this report. */
    source: z.string(),
    /** Real photos of the shop people posted (Tavily image search), with where they were found. Never generated. */
    photos: z.array(z.object({ url: z.string().url(), caption: z.string().optional(), source: z.string() })).optional(),
    /** What the shop sells, as listed on pages about it. */
    products: z.array(z.string()).optional(),
    /** Items with prices from its listing pages (Zomato, Swiggy...). */
    menu: z.array(z.object({ item: z.string(), price: z.string().optional(), source: z.string() })).optional(),
  }).optional(),
});
export type StreetReport = z.infer<typeof StreetReport>;

/** One line of the street report's live progress, streamed while it is built (NDJSON from /v1/weekly-move/stream). */
export const StreetProgress = z.discriminatedUnion("type", [
  z.object({ type: z.literal("step"), step: z.enum(["locate", "street", "reviews", "ads", "web"]), state: z.enum(["start", "done", "skip"]), detail: z.string().optional(),
    shop: StreetPlace.optional(), places: z.array(StreetPlace).optional(), phrases: z.array(z.string()).optional(), checking: z.array(z.string()).optional(), sites: z.array(z.string()).optional(), at: z.number().optional() }),
  z.object({ type: z.literal("result"), report: StreetReport, move: z.unknown() }),
  z.object({ type: z.literal("error"), code: z.string(), message: z.string() }),
]);
export type StreetProgress = z.infer<typeof StreetProgress>;

/* ------------------------------------------------------------------ B2B outreach (added in 0.9.0) */

/**
 * A B2B owner looks for businesses that could buy from them ("cafés and bakeries near my warehouse in HSR Layout"), approves a
 * shortlist and a pitch, and Scout's voice agent calls them. Phone numbers are the business numbers published on Google Maps.
 * Calls to prospects are simulated; a real call is placed only to a number on the server's test list.
 */
export const ProspectSearchInput = z.object({
  /** Who to find, in the owner's words: "cafés and bakeries". Split into at most 3 searches. */
  customers: z.string().trim().min(2).max(200),
  /** Where: "HSR Layout, Bengaluru". */
  area: z.string().trim().min(2).max(160),
  /** Distance limit from the owner's own business, when its location is known. */
  radiusKm: z.number().min(0.5).max(25).default(5),
  limit: z.number().int().min(1).max(30).default(15),
});
export type ProspectSearchInput = z.infer<typeof ProspectSearchInput>;

export const Prospect = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(160),
  category: z.string().max(80).optional(),
  address: z.string().max(240).optional(),
  /** The business phone published on its Google Maps listing, E.164. Absent: it cannot be called. */
  phone: z.string().max(20).optional(),
  rating: z.object({ value: z.number().min(0).max(5), count: z.number().int().nonnegative() }).optional(),
  /** Straight-line distance from the owner's business, when both locations are known. */
  distanceKm: z.number().nonnegative().optional(),
  website: z.string().url().max(500).optional(),
  mapsUrl: z.string().url().max(500).optional(),
  /** Which of the owner's words found it ("bakery"). */
  matched: z.string().max(80),
});
export type Prospect = z.infer<typeof Prospect>;

export const ProspectSearch = z.object({
  customers: z.string(),
  area: z.string(),
  radiusKm: z.number(),
  /** The Google Maps searches that were run, e.g. "cafe in HSR Layout, Bengaluru". */
  searches: z.array(z.string()).max(3),
  /** Where distance is measured from; absent when the owner's location is unknown (then nothing is dropped for distance). */
  origin: z.object({ label: z.string(), lat: z.number(), lng: z.number() }).optional(),
  prospects: z.array(Prospect).max(30),
  skipped: z.object({ tooFar: z.number().int().nonnegative(), duplicate: z.number().int().nonnegative(), self: z.number().int().nonnegative() }),
  mode: ExecutionMode,
  cost: z.object({ microUsd: z.number().int().nonnegative(), calls: z.number().int().nonnegative() }),
  retrievedAt: z.string(),
});
export type ProspectSearch = z.infer<typeof ProspectSearch>;

export const OutreachLanguage = z.enum(["hi-IN", "en-IN"]);
export type OutreachLanguage = z.infer<typeof OutreachLanguage>;

/** What the caller says on the owner's behalf. The owner edits and approves it; the agent never promises more than this. */
export const Pitch = z.object({
  callerBusiness: z.string().trim().min(1).max(120),
  /** One line about the business: "we make takeaway boxes in HSR Layout". */
  about: z.string().trim().max(200).optional(),
  /** What is offered: "a free sample of our takeaway boxes". */
  offer: z.string().trim().min(3).max(200),
  /** What happens next if they are interested: "our team will call you back on this number". */
  nextStep: z.string().trim().min(3).max(200),
  language: OutreachLanguage.default("hi-IN"),
  /** The approved answers for this pitch, pre-filled from the profile's `salesAnswers` (added in 0.12.0). */
  answers: SalesAnswers.optional(),
});
export type Pitch = z.infer<typeof Pitch>;

export const OutreachOutcome = z.enum(["interested", "callback", "not_interested", "no_answer", "wrong_number", "do_not_call"]);
export type OutreachOutcome = z.infer<typeof OutreachOutcome>;

export const OutreachCallInput = z.object({
  prospect: Prospect,
  pitch: Pitch,
  /** `simulated` plays the call out without dialling. `test_call` dials `testNumber`, which must be on the server's allowed list. */
  mode: z.enum(["simulated", "test_call"]).default("simulated"),
  testNumber: z.string().trim().max(20).optional(),
});
export type OutreachCallInput = z.infer<typeof OutreachCallInput>;

export const CallTurn = z.object({ speaker: z.enum(["scout", "business"]), text: z.string().max(600) });
export type CallTurn = z.infer<typeof CallTurn>;

export const OutreachCall = z.object({
  id: Id,
  prospectId: z.string().max(120),
  mode: z.enum(["simulated", "test_call"]),
  status: z.enum(["calling", "done", "failed"]),
  outcome: OutreachOutcome.optional(),
  transcript: z.array(CallTurn).max(60),
  /** One line for the owner: "Interested: wants a sample." */
  summary: z.string().max(300).optional(),
  error: z.string().max(300).optional(),
  at: z.string(),
});
export type OutreachCall = z.infer<typeof OutreachCall>;

/* ------------------------------------------------------------------ this week's move (added in 0.10.0) */

/**
 * The answer to "iss hafte meri dukaan ke liye kya promote karna chahiye?": one thing to promote, why, when, and the hook, all
 * computed by fixed rules from a StreetReport and a dated occasion calendar. The reel is the deliverable; this is the decision.
 */
export const Vertical = z.enum(["bakery", "mithai", "cafe", "restaurant", "salon", "boutique", "other"]);
export type Vertical = z.infer<typeof Vertical>;

export const MoveEvidence = z.object({ label: z.string(), url: z.string().url().optional() });
export type MoveEvidence = z.infer<typeof MoveEvidence>;

export const MoveReason = z.object({
  kind: z.enum(["customers", "occasion", "street", "reviews"]),
  text: z.string(),
  spoken: z.string(),
  evidence: z.array(MoveEvidence),
});
export type MoveReason = z.infer<typeof MoveReason>;

export const Occasion = z.object({
  name: z.string(),
  /** First day of the occasion, YYYY-MM-DD. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  daysAway: z.number().int(),
  /** What usually sells for it in this vertical: Scout's rule of thumb, for the owner to confirm, not evidence. */
  sells: z.string(),
  /** Set when the date moves with the moon or by region. */
  caveat: z.string().optional(),
  source: z.string().url(),
});
export type Occasion = z.infer<typeof Occasion>;

export const WeeklyMoveInput = z.object({
  query: z.string().trim().min(3).max(500),
  /** For testing and planning ahead; defaults to today (Asia/Kolkata). */
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** The owner's answer to Scout's question ("what sells most?"), in their words: it becomes the move. */
  ownerSays: z.string().trim().min(2).max(300).optional(),
});
export type WeeklyMoveInput = z.infer<typeof WeeklyMoveInput>;

export const WeeklyMove = z.object({
  id: Id,
  reportId: Id,
  generatedAt: z.string(),
  shop: z.string(),
  vertical: Vertical,
  /** The one thing to promote. `hook` is the reel's first line: the customers' own words when there are any. */
  promote: z.object({ what: z.string(), hook: z.string(), basis: z.enum(["customer_phrase", "occasion", "ask_owner"]) }),
  reasons: z.array(MoveReason).min(1).max(4),
  occasion: Occasion.optional(),
  /** Something not to lead with until it is fixed (a complaint customers repeat). */
  avoid: z.object({ text: z.string(), spoken: z.string(), evidence: z.array(MoveEvidence) }).optional(),
  format: z.object({ kind: z.literal("reel"), seconds: z.number().int().positive(), cta: z.string(), channels: z.array(z.string()) }),
  /** How sure the rules are, and why: "thin" means Scout should ask the owner, not decide. */
  confidence: z.enum(["strong", "fair", "thin"]),
  confidenceWhy: z.string(),
  /** A question for the owner when the evidence is thin, asked out loud. */
  askOwner: z.string().optional(),
  alternatives: z.array(z.object({ what: z.string(), whyNot: z.string() })).max(3),
  /** What Scout says, built only from the fields above. */
  spoken: z.string(),
});
export type WeeklyMove = z.infer<typeof WeeklyMove>;

/* ------------------------------------------------------------------ storyboard */

export const StoryBeat = z.enum(["hook", "problem", "product", "proof", "offer", "cta"]);
export type StoryBeat = z.infer<typeof StoryBeat>;

/** A factual statement in a script, with the words that back it. Only claims whose quote is really in the cited source are kept. */
export const StoryClaim = z.object({
  text: z.string().min(1).max(300),
  source: z.enum(["evidence", "customer_voice"]),
  /**
   * For `evidence`: the card the quote comes from. For `customer_voice`: absent (the quote is one of the profile's verified review quotes,
   * or, since 0.15.0, a review excerpt from the shop's own street report when the hook comes from this week's move).
   */
  evidenceId: Id.optional(),
  quote: z.string().min(1).max(400),
});
export type StoryClaim = z.infer<typeof StoryClaim>;

export const StoryShot = z.object({
  n: z.number().int().min(1).max(12),
  beat: StoryBeat,
  seconds: z.number().min(1).max(15),
  /** What the viewer sees: also the brief for an image. */
  visual: z.string().min(1).max(400),
  voiceover: z.string().min(1).max(300),
  onScreenText: z.string().max(80).optional(),
  /** Verified factual claims this shot rests on. Creative copy (the hook, the offer wording) is not a claim. */
  claims: z.array(StoryClaim).max(3).default([]),
});
export type StoryShot = z.infer<typeof StoryShot>;

/**
 * Another way to open the same reel: it replaces the first shot's picture and words, and nothing else (added in 0.24.0).
 * The writer's options are creative copy with no claims; `seconds` and `claims` are set on an opening the owner swapped out,
 * so switching back restores it as it was.
 */
export const HookOption = z.object({
  /** The kind of hook, in plain words ("a doubt said out loud"). */
  lever: z.string().min(1).max(60),
  voiceover: z.string().min(1).max(300),
  visual: z.string().min(1).max(400),
  onScreenText: z.string().max(80).optional(),
  seconds: z.number().min(1).max(15).optional(),
  claims: z.array(StoryClaim).max(3).optional(),
});
export type HookOption = z.infer<typeof HookOption>;

/** Who is on camera and how they sound (added in 0.27.0). */
export const StoryCast = z.object({
  /** Age, build, skin tone, hair and clothes, in 10 to 15 concrete details. */
  presenter: z.string().min(1).max(400),
  /** Their voice: gender, age, warmth, pace and accent, reused for every spoken line. */
  voice: z.string().min(1).max(200),
});
export type StoryCast = z.infer<typeof StoryCast>;

export const Storyboard = z.object({
  id: Id,
  projectId: Id,
  investigationId: Id,
  revision: z.number().int().positive(),
  profileId: Id,
  title: z.string().min(1).max(120),
  language: z.enum(["hi-IN", "en-IN"]),
  idea: z.string().max(400),
  shots: z.array(StoryShot).min(3).max(8),
  /**
   * The one person on camera, written once and copied word for word into every picture and clip prompt, so the face, clothes and voice
   * stay the same across shots that are each generated on their own (added in 0.27.0). Absent on older boards and reels with nobody on camera.
   */
  cast: StoryCast.optional(),
  /** Other openings the owner can swap in for the first shot (added in 0.24.0). */
  hookOptions: z.array(HookOption).max(3).optional(),
  /** Other stories Scout could tell for this shop, one sentence each, to write instead of this one (added in 0.24.0). */
  otherIdeas: z.array(z.string().min(1).max(400)).max(3).optional(),
  /** How many factual claims survived the check, and how many the model offered that were thrown away. */
  grounding: z.object({ verified: z.number().int().nonnegative(), dropped: z.number().int().nonnegative() }),
  createdAt: z.string(),
});
export type Storyboard = z.infer<typeof Storyboard>;

export const StoryboardInput = z.object({
  revision: z.number().int().positive().optional(),
  /** Absent: the language the owner asked for the research in (0.26.0; it was always English before). */
  language: z.enum(["hi-IN", "en-IN"]).optional(),
  /** What the owner liked or wants to try, in their words. Defaults to the investigation's objective. */
  idea: z.string().trim().max(400).optional(),
  /** Write the reel for this week's move: its first line is the move's hook, its idea the move's product (added in 0.14.0, MOVE-02). */
  fromMove: z.boolean().optional(),
});
export type StoryboardInput = z.infer<typeof StoryboardInput>;

/** Open the reel with one of its `hookOptions` instead (added in 0.24.0). The opening it replaces takes that place in the list. */
export const HookChoice = z.object({ option: z.number().int().min(0).max(2) });
export type HookChoice = z.infer<typeof HookChoice>;

/* ------------------------------------------------------------------ the Scout feed (added in 0.16.0, FEED-01) */

/**
 * A business's ID on the Scout feed: 3 to 30 lower-case letters, digits and hyphens, none at either end. It is the last part of the
 * business's page address (`/b/<handle>`) and is shown as `@handle`. It is made from the business's name when it first posts, then
 * never changes, so links to the page keep working.
 */
export const FeedHandle = z.string().regex(/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/);
export type FeedHandle = z.infer<typeof FeedHandle>;

/** What anyone may see of a business on the feed. Nothing private from the profile: no address, phone number, reviews or prices. */
export const PublicBusiness = z.object({
  handle: FeedHandle,
  name: z.string().min(1).max(120),
  bio: z.string().max(160).optional(),
  city: z.string().max(80).optional(),
  /** Where the logo is served from (`/v1/businesses/<handle>/logo`). Absent until the owner adds one; pages then show the name's first letter. */
  logoPath: z.string().max(200).optional(),
});
export type PublicBusiness = z.infer<typeof PublicBusiness>;

/** One reel the owner chose to post. `videoPath` and `posterPath` open without signing in and stop working when the post is taken down. */
export const FeedPost = z.object({
  id: z.string().regex(/^post_[a-f0-9]{20}$/),
  business: PublicBusiness,
  caption: z.string().max(140),
  language: z.enum(["hi-IN", "en-IN"]),
  durationSeconds: z.number().nonnegative().optional(),
  /** Made on recorded sample data, not on a real shop's research. Shown with a "Replay" label, never as live. */
  replay: z.boolean(),
  publishedAt: z.string(),
  videoPath: z.string().max(200),
  posterPath: z.string().max(200),
});
export type FeedPost = z.infer<typeof FeedPost>;

/** A page of the feed, newest first. `nextCursor` is null on the last page. */
export const FeedPage = z.object({ posts: z.array(FeedPost), nextCursor: z.string().max(200).nullable() });
export type FeedPage = z.infer<typeof FeedPage>;

/** A business's own page: who it is and what it has posted, newest first. */
export const BusinessPage = z.object({ business: PublicBusiness, posts: z.array(FeedPost) });
export type BusinessPage = z.infer<typeof BusinessPage>;

/** The owner's view of their own page. `page` is null until the first post makes it. */
export const OwnPage = z.object({ page: BusinessPage.nullable() });
export type OwnPage = z.infer<typeof OwnPage>;

/** Post a finished reel: the render job is the reel, and the investigation finds its storyboard. The caption defaults to the storyboard's title. */
export const PublishReelInput = z.object({
  investigationId: z.string().min(1).max(80),
  jobId: z.string().regex(/^render_[a-f0-9]{20}$/),
  caption: z.string().trim().max(140).optional(),
});
export type PublishReelInput = z.infer<typeof PublishReelInput>;

/** Change how the page looks; the handle never changes. `logo` is a small PNG, JPEG or WebP as a data URL, or null to remove it. */
export const PageEditInput = z.object({
  bio: z.string().trim().max(160).optional(),
  logo: z.string().max(400_000).nullable().optional(),
});
export type PageEditInput = z.infer<typeof PageEditInput>;

export const ApiError = z.object({
  error: z.object({
    code: z.enum([
      "validation_failed",
      "not_found",
      "revision_conflict",
      "clarification_needed",
      "budget_exceeded",
      "provider_unavailable",
      "unauthorized",
      "internal",
    ]),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiError>;

/* --------------------------------------------------------------- events */

const EventBase = z.object({
  runId: Id,
  investigationId: Id,
  revision: z.number().int().positive(),
  sequence: z.number().int().nonnegative(),
  at: z.string(),
});

export const ScoutEvent = z.discriminatedUnion("type", [
  EventBase.extend({ type: z.literal("run.started"), payload: z.object({ plan: z.array(TaskDecision) }) }),
  EventBase.extend({ type: z.literal("task.started"), payload: z.object({ kind: TaskKind }) }),
  EventBase.extend({
    type: z.literal("evidence.discovered"),
    payload: z.object({ evidenceId: Id, kind: TaskKind, applicability: Applicability }),
  }),
  EventBase.extend({
    type: z.literal("task.finished"),
    payload: z.object({ kind: TaskKind, ok: z.boolean(), count: z.number().int(), message: z.string().optional() }),
  }),
  EventBase.extend({ type: z.literal("run.finished"), payload: z.object({ status: RunStatus, stats: RunStats }) }),
]);
export type ScoutEvent = z.infer<typeof ScoutEvent>;
