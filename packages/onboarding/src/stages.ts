/**
 * Per-stage health for the Gali Report pipeline, in the shape of a process record rather than a result check: every
 * stage says whether it ran, was skipped for a stated reason, or came back short, how many provider calls it made and
 * what they cost. The audit then fails on the two things a good final answer can hide: a stage that went rogue (touched
 * a provider it must not, or spent past the cap) and a stage that got lazy (reported nothing, or claimed to run with no
 * evidence). Pure and deterministic, so a test can drive every rule without a network call.
 */

export type StageName = "locate" | "street" | "reviews" | "ads" | "web" | "osm";
export const STAGES: readonly StageName[] = ["locate", "street", "reviews", "ads", "web", "osm"];

export type StageOutcome = "ran" | "skipped" | "short";

export interface StageRecord {
  stage: StageName;
  outcome: StageOutcome;
  /** Why it was skipped, or what fell short. Required for a skip. */
  reason?: string;
  /** Provider calls this stage made. Replay must be zero. */
  calls: number;
  /** Provider-reported cost of those calls, in micro-USD. */
  microUsd: number;
  /** What it found: listings, reviews, pages, names checked, shops nearby. */
  found?: number;
}

export interface StagePolicy {
  mode: "live" | "replay";
  /** The open web was allowed to be read in this run. */
  web: boolean;
  /** Meta ad checks were allowed in this run. */
  ads: boolean;
  /** OpenStreetMap was allowed in this run. */
  osm: boolean;
  /** Ceiling for the whole run, micro-USD. Zero or less means no ceiling is configured. */
  maxMicroUsd: number;
}

export interface StageAudit {
  records: StageRecord[];
  /** The run is wrong: it must fail rather than answer. */
  fatal: string[];
  /** The run is thinner than it should be: report it, do not hide it. */
  degraded: string[];
  calls: number;
  microUsd: number;
}

/** A stage that must produce evidence whenever it says it ran. */
const EVIDENCE_STAGES: readonly StageName[] = ["locate", "street", "reviews"];

export function auditStages(records: readonly StageRecord[], policy: StagePolicy): StageAudit {
  const fatal: string[] = [];
  const degraded: string[] = [];
  for (const stage of STAGES) {
    const found = records.filter((r) => r.stage === stage);
    if (found.length === 0) fatal.push(`${stage} reported nothing: the run did not say whether it ran, skipped or fell short`);
    if (found.length > 1) fatal.push(`${stage} reported ${found.length} times`);
  }
  const calls = records.reduce((n, r) => n + r.calls, 0);
  const microUsd = records.reduce((n, r) => n + r.microUsd, 0);
  const allowed: Record<StageName, boolean> = { locate: true, street: true, reviews: true, ads: policy.ads, web: policy.web, osm: policy.osm };
  for (const r of records) {
    if (r.outcome === "skipped" && !r.reason?.trim()) fatal.push(`${r.stage} was skipped without a reason`);
    if (r.calls > 0 && !allowed[r.stage]) fatal.push(`${r.stage} called a provider (${r.calls} calls, ${r.microUsd} micro-USD) while it was not allowed in this run`);
    if (policy.mode === "replay" && (r.calls > 0 || r.microUsd > 0)) fatal.push(`${r.stage} spent money in replay mode (${r.calls} calls, ${r.microUsd} micro-USD)`);
    if (r.outcome === "ran" && EVIDENCE_STAGES.includes(r.stage) && !(r.found && r.found > 0)) fatal.push(`${r.stage} said it ran but found nothing`);
    if (r.outcome === "short" && !r.reason?.trim()) fatal.push(`${r.stage} fell short without saying what was missing`);
    if (r.outcome === "short") degraded.push(`${r.stage} fell short: ${r.reason ?? "no reason given"}`);
  }
  const locate = records.find((r) => r.stage === "locate");
  if (policy.mode === "live" && locate && locate.calls === 0) fatal.push("live mode made no provider call to find the shop, so this answer cannot have come from a live lookup");
  if (policy.maxMicroUsd > 0 && microUsd > policy.maxMicroUsd) fatal.push(`the run spent ${microUsd} micro-USD, over its ${policy.maxMicroUsd} micro-USD ceiling`);
  return { records: [...records], fatal, degraded, calls, microUsd };
}

/** Thrown when a run goes rogue or lazy. The route turns it into a failed lookup, never a quiet answer. */
export class StageError extends Error {
  constructor(readonly violations: readonly string[]) {
    super(`The lookup failed its own process check: ${violations.join("; ")}`);
    this.name = "StageError";
  }
}

/** Collects records as the pipeline runs, and audits them at the end. */
export function createStageLog(policy: StagePolicy) {
  const records: StageRecord[] = [];
  return {
    record(r: StageRecord) {
      records.push(r);
    },
    audit(): StageAudit {
      return auditStages(records, policy);
    },
    /** Records, then throws if the run went rogue or lazy. */
    finish(): StageAudit {
      const audit = this.audit();
      if (audit.fatal.length) throw new StageError(audit.fatal);
      return audit;
    },
  };
}
