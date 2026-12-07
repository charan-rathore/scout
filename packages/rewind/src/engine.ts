import {
  CreateInvestigationOp,
  ReviseOp,
  RestoreOp,
  Said,
  type SaidInput,
  type StreetReport,
  type WeeklyMove,
  type Evidence,
  type EvidenceView,
  type ExecutionMode,
  type Investigation,
  type Revision,
  type Run,
  type RunStats,
  type TaskDecision,
  type TaskKind,
} from "@scout/contracts";
import { checkApplicability } from "./applicability.js";
import { RewindError, notFound } from "./errors.js";
import { planTasks, summarise } from "./plan.js";
import { applyPatch, normaliseScope, sha256 } from "./scope.js";
import type { RewindStore, TaskResultRecord } from "./store.js";

export interface RewindOptions {
  now?: () => Date;
  newId?: (prefix: string) => string;
}

export interface CommitResult {
  investigation: Investigation;
  revision: Revision;
  /** True when an idempotency key matched an earlier commit: nothing new was written. */
  replayed: boolean;
}

export interface RevisionView {
  investigation: Investigation;
  revision: Revision;
  revisions: Revision[];
  evidence: EvidenceView[];
  runs: Run[];
}

const TERMINAL: Run["status"][] = ["completed", "failed", "cancelled", "partial"];

function sourceRevision(owner: Revision, decision: TaskDecision, revisions: ReadonlyMap<number, Revision>): number | undefined {
  let current = owner;
  let task = decision;
  for (;;) {
    if (task.reusedFromRevision !== undefined && task.reusedFromRevision <= current.number) return task.reusedFromRevision;
    if (task.action === "run") return current.number;
    const previous = current.parentNumber === null ? undefined : revisions.get(current.parentNumber);
    const inherited = previous?.plan.find((d) => d.kind === task.kind && d.cacheKey === task.cacheKey);
    if (!previous || previous.number >= current.number || !inherited) return undefined;
    current = previous;
    task = inherited;
  }
}

/** cacheKey → first revision whose run completed it successfully. */
function completedKeys(results: TaskResultRecord[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of results) if (!out.has(r.cacheKey)) out.set(r.cacheKey, r.revisionNumber);
  return out;
}

/** The one investigation per project that holds its weekly moves as revisions. */
export const MOVE_TITLE = "This week's move";

let counter = 0;
const defaultId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Rewind: Git-like versioning for a research investigation, without the Git words.
 * Owns every state transition. Research providers and models never write state directly.
 */
export class Rewind {
  private now: () => Date;
  private newId: (prefix: string) => string;

  constructor(
    private store: RewindStore,
    opts: RewindOptions = {},
  ) {
    this.now = opts.now ?? (() => new Date());
    this.newId = opts.newId ?? defaultId;
  }

  private stamp() {
    return this.now().toISOString();
  }

  private async replayed(projectId: string, key: string | undefined): Promise<CommitResult | null> {
    if (!key) return null;
    const hit = await this.store.findIdempotent(projectId, key);
    if (!hit) return null;
    const investigation = await this.store.getInvestigation(projectId, hit.investigationId);
    const revision = await this.store.getRevision(hit.investigationId, hit.revisionNumber);
    if (!investigation || !revision) return null;
    return { investigation, revision, replayed: true };
  }

  private async successfulTaskResults(investigationId: string): Promise<TaskResultRecord[]> {
    const [results, runs] = await Promise.all([this.store.taskResults(investigationId), this.store.runsFor(investigationId)]);
    const cancelled = new Set(runs.filter((r) => r.status === "cancelled").map((r) => r.id));
    return results.filter((r) => r.ok && !cancelled.has(r.runId));
  }

  async create(projectId: string, rawOp: CreateInvestigationOp, opts: { title?: string; idempotencyKey?: string; said?: SaidInput } = {}) {
    const again = await this.replayed(projectId, opts.idempotencyKey);
    if (again) return again;
    const op = CreateInvestigationOp.parse(rawOp);
    const scope = normaliseScope(op.scope);
    const at = this.stamp();
    const plan = planTasks({
      previous: null,
      next: scope,
      existingTasks: [],
      requested: op.requestedTasks,
      preserve: [],
      completed: new Map(),
      previousSources: new Map(),
    });
    const investigation: Investigation = {
      id: this.newId("inv"),
      projectId,
      title: opts.title ?? scope.objective.slice(0, 120),
      activeRevision: 1,
      createdAt: at,
      updatedAt: at,
    };
    const revision: Revision = {
      investigationId: investigation.id,
      number: 1,
      parentNumber: null,
      scope,
      operation: { ...op, scope },
      plan,
      summary: summarise(null, scope, plan),
      createdAt: at,
      idempotencyKey: opts.idempotencyKey,
      ...(opts.said ? { said: Said.parse(opts.said) } : {}),
    };
    await this.store.createInvestigation(investigation, revision);
    return { investigation, revision, replayed: false };
  }

  private async loadBase(projectId: string, investigationId: string, base: number) {
    const investigation = await this.store.getInvestigation(projectId, investigationId);
    if (!investigation) throw notFound("Investigation");
    const baseRev = await this.store.getRevision(investigationId, base);
    if (!baseRev) throw notFound(`Revision ${base}`);
    return { investigation, baseRev };
  }

  private async nextNumber(investigationId: string) {
    const revs = await this.store.listRevisions(investigationId);
    return Math.max(...revs.map((r) => r.number)) + 1;
  }

  async revise(projectId: string, investigationId: string, rawOp: ReviseOp, idempotencyKey?: string, said?: SaidInput): Promise<CommitResult> {
    const again = await this.replayed(projectId, idempotencyKey);
    if (again) return again;
    const op = ReviseOp.parse(rawOp);
    const { investigation, baseRev } = await this.loadBase(projectId, investigationId, op.baseRevision);
    const next = applyPatch(baseRev.scope, op.scopePatch);
    const results = await this.successfulTaskResults(investigationId);
    const previousSources = new Map<TaskKind, { cacheKey: string; revision: number }>();
    if (op.preserve.length) {
      const revisions = new Map((await this.store.listRevisions(investigationId)).map((r) => [r.number, r]));
      for (const decision of baseRev.plan) {
        if (!op.preserve.includes(decision.kind)) continue;
        const revision = sourceRevision(baseRev, decision, revisions);
        if (revision !== undefined && results.some((r) => r.revisionNumber === revision && r.cacheKey === decision.cacheKey)) {
          previousSources.set(decision.kind, { cacheKey: decision.cacheKey, revision });
        }
      }
    }
    const plan = planTasks({
      previous: baseRev.scope,
      next,
      existingTasks: baseRev.plan.map((d) => d.kind),
      requested: op.requestedTasks,
      preserve: op.preserve,
      completed: completedKeys(results),
      previousSources,
    });
    return this.commit(projectId, investigation, baseRev, next, op, plan, idempotencyKey, said);
  }

  /** Restoring never rewinds history: it commits a new revision with the old scope. */
  async restore(projectId: string, investigationId: string, rawOp: RestoreOp, idempotencyKey?: string, said?: SaidInput): Promise<CommitResult> {
    const again = await this.replayed(projectId, idempotencyKey);
    if (again) return again;
    const op = RestoreOp.parse(rawOp);
    const { investigation, baseRev } = await this.loadBase(projectId, investigationId, op.baseRevision);
    const target = await this.store.getRevision(investigationId, op.targetRevision);
    if (!target) throw notFound(`Revision ${op.targetRevision}`);
    const plan = planTasks({
      previous: baseRev.scope,
      next: target.scope,
      existingTasks: target.plan.map((d) => d.kind),
      requested: [],
      preserve: [],
      completed: completedKeys(await this.successfulTaskResults(investigationId)),
      previousSources: new Map(),
    });
    return this.commit(projectId, investigation, baseRev, target.scope, op, plan, idempotencyKey, said);
  }

  private weeklyMoveId(projectId: string) {
    return `inv_move_${sha256(projectId).slice(0, 32)}`;
  }

  async weeklyMoveInvestigation(projectId: string): Promise<Investigation | undefined> {
    const stable = await this.store.getInvestigation(projectId, this.weeklyMoveId(projectId));
    if (stable) return stable;
    // Older projects already have a history under a generated ID. Retain that history.
    for (const candidate of await this.store.listInvestigations(projectId)) {
      if (candidate.title !== MOVE_TITLE) continue;
      const first = await this.store.getRevision(candidate.id, 1);
      if (first?.operation.operation === "weekly_move") return candidate;
    }
  }

  /**
   * Keep a weekly move as a revision (MOVE-02). A project has one "This week's move" investigation: the first move creates it,
   * later moves are new revisions on its active one, so Rewind can show and restore earlier moves. No research tasks run.
   * The street report the move came from is kept with it (STREET-03), so a reel or a later move can reuse it; `reusedStreet` says the
   * caller took it from an earlier revision instead of paying for it again, and the summary says so.
   */
  async recordMove(
    projectId: string,
    o: { move: WeeklyMove; category: string; said?: SaidInput; idempotencyKey?: string; street?: { query: string; report: StreetReport }; reusedStreet?: boolean },
  ): Promise<CommitResult> {
    const again = await this.replayed(projectId, o.idempotencyKey);
    if (again) return again;
    const at = this.stamp();
    const scope = normaliseScope({
      objective: `This week's move for ${o.move.shop}`.slice(0, 400),
      market: "IN",
      category: o.category.slice(0, 80) || "shop",
      topics: [],
      brandOrigin: "any",
      currency: "INR",
      exclude: [],
    });
    const summary = [`This week's move: ${o.move.promote.what}`];
    if (o.street && o.reusedStreet) summary.push(`Street research reused from ${o.street.report.generatedAt.slice(0, 16).replace("T", " ")} UTC: no new provider calls`);
    const street = o.street ? { street: { query: o.street.query.slice(0, 500), report: o.street.report } } : {};
    let existing = await this.weeklyMoveInvestigation(projectId);
    if (!existing) {
      const investigation: Investigation = { id: this.weeklyMoveId(projectId), projectId, title: MOVE_TITLE, activeRevision: 1, createdAt: at, updatedAt: at };
      const revision: Revision = {
        investigationId: investigation.id, number: 1, parentNumber: null, scope,
        operation: { operation: "weekly_move" }, plan: [], summary, createdAt: at, idempotencyKey: o.idempotencyKey,
        ...(o.said ? { said: Said.parse(o.said) } : {}), move: o.move, ...street,
      };
      try {
        await this.store.createInvestigation(investigation, revision);
        return { investigation, revision, replayed: false };
      } catch (error) {
        const replay = await this.replayed(projectId, o.idempotencyKey);
        if (replay) return replay;
        existing = (await this.store.getInvestigation(projectId, investigation.id)) ?? undefined;
        if (!existing) throw error;
      }
    }
    // Several writers can lose the same race. Each loser re-reads the newest active revision and appends again, so no move is dropped.
    for (let attempt = 0; ; attempt++) {
      const baseRev = await this.store.getRevision(existing.id, existing.activeRevision);
      if (!baseRev) throw notFound(`Revision ${existing.activeRevision}`);
      const revision: Revision = {
        investigationId: existing.id, number: await this.nextNumber(existing.id), parentNumber: baseRev.number, scope,
        operation: { operation: "weekly_move" }, plan: [], summary, createdAt: at, idempotencyKey: o.idempotencyKey,
        ...(o.said ? { said: Said.parse(o.said) } : {}), move: o.move, ...street,
      };
      try {
        await this.store.commitRevision(projectId, baseRev.number, revision, at);
        return { investigation: { ...existing, activeRevision: revision.number, updatedAt: at }, revision, replayed: false };
      } catch (e) {
        const won = await this.replayed(projectId, o.idempotencyKey);
        if (won) return won;
        if (!(e instanceof RewindError) || e.code !== "revision_conflict" || attempt >= 8) throw e;
        const latest = await this.store.getInvestigation(projectId, existing.id);
        if (!latest) throw e;
        existing = latest;
      }
    }
  }

  private async commit(
    projectId: string,
    investigation: Investigation,
    baseRev: Revision,
    next: Revision["scope"],
    op: Revision["operation"],
    plan: TaskDecision[],
    idempotencyKey?: string,
    said?: SaidInput,
  ): Promise<CommitResult> {
    const at = this.stamp();
    const revision: Revision = {
      investigationId: investigation.id,
      number: await this.nextNumber(investigation.id),
      parentNumber: baseRev.number,
      scope: next,
      operation: op,
      plan,
      summary: summarise(baseRev.scope, next, plan, baseRev.plan.map((d) => d.kind)),
      createdAt: at,
      idempotencyKey,
      ...(said ? { said: Said.parse(said) } : {}),
    };
    if (op.operation === "restore_revision") revision.summary.unshift(`Restored revision ${op.targetRevision}.`);
    try {
      await this.store.commitRevision(projectId, baseRev.number, revision, at);
    } catch (e) {
      // A racing duplicate with the same idempotency key lost the CAS; return the winner.
      const again = await this.replayed(projectId, idempotencyKey);
      if (again) return again;
      throw e;
    }
    return { investigation: { ...investigation, activeRevision: revision.number, updatedAt: at }, revision, replayed: false };
  }

  /* -------------------------------------------------------------- runs */

  async startRun(investigationId: string, revisionNumber: number, mode: ExecutionMode): Promise<Run> {
    const run: Run = {
      id: this.newId("run"),
      investigationId,
      revisionNumber,
      status: "running",
      mode,
      stats: { externalCalls: 0, cacheHits: 0, reusedEvidence: 0, costMicroUsd: 0, failures: 0, durationMs: 0 },
      errors: [],
      startedAt: this.stamp(),
    };
    await this.store.createRun(run);
    return run;
  }

  /**
   * Publish a task's evidence. Refuses if the run was cancelled or already closed,
   * so late or abandoned work can't leak into any revision.
   */
  async publishTaskResult(
    projectId: string,
    runId: string,
    r: { kind: TaskKind; cacheKey: string; ok: boolean; evidence: Evidence[]; message?: string },
  ): Promise<Evidence[]> {
    const run = await this.store.getRun(runId);
    if (!run || !(await this.store.getInvestigation(projectId, run.investigationId))) throw notFound("Run");
    if (TERMINAL.includes(run.status)) {
      throw new RewindError("run_closed", `Run ${runId} is ${run.status}; result discarded.`);
    }
    const stored: Evidence[] = [];
    for (const ev of r.evidence) stored.push(await this.store.upsertEvidence(projectId, ev));
    const rec: TaskResultRecord = {
      runId,
      investigationId: run.investigationId,
      revisionNumber: run.revisionNumber,
      kind: r.kind,
      cacheKey: r.cacheKey,
      ok: r.ok,
      evidenceIds: stored.map((e) => e.id),
      message: r.message,
      at: this.stamp(),
    };
    await this.store.recordTaskResult(rec);
    return stored;
  }

  async finishRun(runId: string, status: Run["status"], stats: RunStats, errors: Run["errors"] = []) {
    return this.store.closeRun(runId, { status, stats, errors, finishedAt: this.stamp() });
  }

  async cancelRun(runId: string) {
    return this.store.closeRun(runId, { status: "cancelled", finishedAt: this.stamp() });
  }

  /** Cancel on behalf of a project: a run id from another project is "not found", never closed. */
  async cancelRunFor(projectId: string, runId: string) {
    const run = await this.store.getRun(runId);
    if (!run || !(await this.store.getInvestigation(projectId, run.investigationId))) throw notFound("Run");
    return this.cancelRun(runId);
  }

  /**
   * A serverless function can be killed after it returned 202 and before its run finished, which would leave the run
   * "running" forever and the UI waiting. Any run still open after `olderThanMs` is closed as failed with a plain reason.
   * Safe to call on every read: closing is a no-op on a run that already reached a terminal state.
   */
  async closeStaleRuns(investigationId: string, olderThanMs: number, nowMs = Date.now()): Promise<Run[]> {
    const closed: Run[] = [];
    for (const run of await this.store.runsFor(investigationId)) {
      if (TERMINAL.includes(run.status) || nowMs - Date.parse(run.startedAt) < olderThanMs) continue;
      closed.push(
        await this.store.closeRun(run.id, {
          status: "failed",
          finishedAt: this.stamp(),
          errors: [...run.errors, { task: "comparable_ads", message: "This run was interrupted before it finished. Ask again to retry." }],
        }),
      );
    }
    return closed;
  }

  async getRun(runId: string) {
    return this.store.getRun(runId);
  }

  /* -------------------------------------------------------------- views */

  async view(projectId: string, investigationId: string, revisionNumber?: number): Promise<RevisionView> {
    const investigation = await this.store.getInvestigation(projectId, investigationId);
    if (!investigation) throw notFound("Investigation");
    const revisions = await this.store.listRevisions(investigationId);
    const n = revisionNumber ?? investigation.activeRevision;
    const revision = revisions.find((r) => r.number === n);
    if (!revision) throw notFound(`Revision ${n}`);
    const [results, runs] = await Promise.all([this.store.taskResults(investigationId), this.store.runsFor(investigationId)]);
    const cancelled = new Set(runs.filter((r) => r.status === "cancelled").map((r) => r.id));
    const resultIds = new Map<number, Map<string, Set<string>>>();
    for (const result of results) {
      if (!result.ok || result.revisionNumber > n || cancelled.has(result.runId)) continue;
      let byKey = resultIds.get(result.revisionNumber);
      if (!byKey) resultIds.set(result.revisionNumber, (byKey = new Map()));
      let ids = byKey.get(result.cacheKey);
      if (!ids) byKey.set(result.cacheKey, (ids = new Set()));
      for (const id of result.evidenceIds) ids.add(id);
    }
    const revisionsByNumber = new Map(revisions.map((r) => [r.number, r]));
    const idsFor = (owner: Revision, decision: Revision["plan"][number]): Iterable<string> => {
      const source = sourceRevision(owner, decision, revisionsByNumber);
      return source === undefined ? [] : resultIds.get(source)?.get(decision.cacheKey) ?? [];
    };
    const parent = revision.parentNumber === null ? undefined : revisionsByNumber.get(revision.parentNumber);

    const wanted = new Map<string, { base: EvidenceView["applicability"] }>();
    for (const d of revision.plan) {
      const base = d.action === "run" ? "active" : d.action === "preserve" ? "preserved" : "reused";
      for (const id of idsFor(revision, d)) if (!wanted.has(id)) wanted.set(id, { base });
      // Recheck the previous task's evidence against the new scope while its replacement runs.
      if (d.action === "run" && parent) {
        const pd = parent.plan.find((p) => p.kind === d.kind);
        if (pd) for (const id of idsFor(parent, pd)) if (!wanted.has(id)) wanted.set(id, { base: "reused" });
      }
    }
    const evs = await this.store.getEvidence(projectId, [...wanted.keys()]);
    const evidence: EvidenceView[] = evs.map((ev) => {
      const check = checkApplicability(ev, revision.scope);
      const base = wanted.get(ev.id)!.base;
      // Explicit constraints win over "keep it": an excluded phrase is still excluded.
      if (check.applicability !== "active") return { ...ev, applicability: check.applicability, note: check.note };
      return { ...ev, applicability: base };
    });
    return { investigation, revision, revisions, evidence, runs: runs.filter((r) => r.revisionNumber === n) };
  }

  /** Content-free totals across all projects, for the public live board. */
  async totals() {
    return this.store.totals();
  }

  async list(projectId: string) {
    return this.store.listInvestigations(projectId);
  }
}
