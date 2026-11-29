/**
 * @scout/contracts — the single source of truth for every shape that crosses a
 * module, process or network boundary. Change a schema here first, then the
 * code that uses it. Bump CONTRACTS_VERSION on any breaking change and log it in plan.md.
 */
import { z } from "zod";

export const CONTRACTS_VERSION = "0.2.0";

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

export const TaskKind = z.enum(["comparable_ads", "consumer_discussions", "price_check"]);
export type TaskKind = z.infer<typeof TaskKind>;

/** Human words for task kinds; the UI never shows the enum. */
export const TASK_LABEL: Record<TaskKind, string> = {
  comparable_ads: "Comparable ads",
  consumer_discussions: "Customer research",
  price_check: "Price checks",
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

export const ResearchOp = z.discriminatedUnion("operation", [
  CreateInvestigationOp,
  ReviseOp,
  RestoreOp,
  ExportOp,
  ClarifyOp,
]);
export type ResearchOp = z.infer<typeof ResearchOp>;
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
  revisions: z.array(Revision.pick({ number: true, parentNumber: true, summary: true, createdAt: true })),
  run: Run.optional(),
  evidence: z.array(EvidenceView),
  insights: z.array(
    z.object({ claimType: z.enum(["inferred_pattern", "hypothesis"]), text: z.string(), basis: z.array(Id) }),
  ),
});
export type InvestigationView = z.infer<typeof InvestigationView>;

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

export * from "./spoken.js";
