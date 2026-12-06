import type { Evidence, Investigation, Revision, Run, TaskKind } from "@scout/contracts";
import { sha256 } from "./scope.js";
import { conflict, notFound } from "./errors.js";

export interface TaskResultRecord {
  runId: string;
  investigationId: string;
  revisionNumber: number;
  kind: TaskKind;
  cacheKey: string;
  ok: boolean;
  evidenceIds: string[];
  message?: string;
  at: string;
}

/** Aggregate, content-free counters for the public "Scout, live" board. Never includes text or ids. */
export interface Totals {
  investigations: number;
  revisions: number;
  runs: number;
  externalCalls: number;
  cacheHits: number;
  reusedTasks: number;
  costMicroUsd: number;
  evidence: Record<string, number>;
  lastRunAt: string | null;
}

export interface IdempotentHit {
  investigationId: string;
  revisionNumber: number;
}

/**
 * Persistence port for Rewind. Two implementations: MemoryStore (tests, replay
 * demos) and SqlStore (PGlite locally, Supabase Postgres in production).
 * Every method is project-scoped where data could leak across tenants.
 */
export interface RewindStore {
  findIdempotent(projectId: string, key: string): Promise<IdempotentHit | null>;
  /** Atomic: insert investigation + revision 1 + idempotency key. */
  createInvestigation(inv: Investigation, first: Revision): Promise<void>;
  getInvestigation(projectId: string, id: string): Promise<Investigation | null>;
  listInvestigations(projectId: string): Promise<Investigation[]>;
  getRevision(investigationId: string, n: number): Promise<Revision | null>;
  listRevisions(investigationId: string): Promise<Revision[]>;
  /**
   * Atomic compare-and-set: succeeds only if active revision === expectedActive.
   * Inserts the revision, moves the active pointer, records the idempotency key.
   */
  commitRevision(projectId: string, expectedActive: number, rev: Revision, at: string): Promise<void>;

  createRun(run: Run): Promise<void>;
  getRun(id: string): Promise<Run | null>;
  closeRun(id: string, patch: RunClosure): Promise<Run>;
  runsFor(investigationId: string): Promise<Run[]>;

  /** Dedupes on (projectId, contentHash); returns the stored record. */
  upsertEvidence(projectId: string, ev: Evidence): Promise<Evidence>;
  getEvidence(projectId: string, ids: string[]): Promise<Evidence[]>;
  recordTaskResult(r: TaskResultRecord): Promise<void>;
  taskResults(investigationId: string): Promise<TaskResultRecord[]>;
  totals(): Promise<Totals>;
}

export type RunClosure = Pick<Run, "status" | "finishedAt"> & Partial<Pick<Run, "stats" | "errors">>;
export const runIsOpen = (status: Run["status"]) => status === "queued" || status === "running";

/** Convert provider identity into a storage identity without changing existing receipts. */
export function projectEvidenceId(projectId: string, contentHash: string): string {
  return `ev_${sha256(JSON.stringify([projectId, contentHash])).slice(0, 32)}`;
}

const clone = <T>(x: T): T => structuredClone(x);

export class MemoryStore implements RewindStore {
  private investigations = new Map<string, Investigation>();
  private revisions = new Map<string, Revision[]>();
  private idem = new Map<string, IdempotentHit>();
  private runs = new Map<string, Run>();
  private evidence = new Map<string, Evidence & { projectId: string }>();
  private byHash = new Map<string, string>();
  private results: TaskResultRecord[] = [];

  async findIdempotent(projectId: string, key: string) {
    return clone(this.idem.get(`${projectId}:${key}`) ?? null);
  }
  async createInvestigation(inv: Investigation, first: Revision) {
    const existing = this.investigations.get(inv.id);
    if (existing) throw conflict(0, existing.activeRevision);
    this.investigations.set(inv.id, clone(inv));
    this.revisions.set(inv.id, [clone(first)]);
    if (first.idempotencyKey) {
      this.idem.set(`${inv.projectId}:${first.idempotencyKey}`, { investigationId: inv.id, revisionNumber: 1 });
    }
  }
  async getInvestigation(projectId: string, id: string) {
    const inv = this.investigations.get(id);
    return inv && inv.projectId === projectId ? clone(inv) : null;
  }
  async listInvestigations(projectId: string) {
    return [...this.investigations.values()].filter((i) => i.projectId === projectId).map(clone);
  }
  async getRevision(investigationId: string, n: number) {
    return clone(this.revisions.get(investigationId)?.find((r) => r.number === n) ?? null);
  }
  async listRevisions(investigationId: string) {
    return clone(this.revisions.get(investigationId) ?? []);
  }
  async commitRevision(projectId: string, expectedActive: number, rev: Revision, at: string) {
    // Single-threaded JS: this block is atomic with respect to other awaits.
    const inv = this.investigations.get(rev.investigationId);
    if (!inv || inv.projectId !== projectId) throw notFound("Investigation");
    if (inv.activeRevision !== expectedActive) throw conflict(expectedActive, inv.activeRevision);
    const list = this.revisions.get(inv.id)!;
    if (list.some((r) => r.number === rev.number)) throw conflict(expectedActive, inv.activeRevision);
    list.push(clone(rev));
    inv.activeRevision = rev.number;
    inv.updatedAt = at;
    if (rev.idempotencyKey) {
      this.idem.set(`${projectId}:${rev.idempotencyKey}`, { investigationId: inv.id, revisionNumber: rev.number });
    }
  }
  async createRun(run: Run) {
    this.runs.set(run.id, clone(run));
  }
  async getRun(id: string) {
    return clone(this.runs.get(id) ?? null);
  }
  async closeRun(id: string, patch: RunClosure) {
    const run = this.runs.get(id);
    if (!run) throw notFound("Run");
    if (runIsOpen(run.status)) Object.assign(run, clone(patch));
    return clone(run);
  }
  async runsFor(investigationId: string) {
    return [...this.runs.values()].filter((r) => r.investigationId === investigationId).map(clone);
  }
  async upsertEvidence(projectId: string, ev: Evidence) {
    const k = `${projectId}:${ev.contentHash}`;
    const existing = this.byHash.get(k);
    if (existing) return clone(this.evidence.get(existing)!);
    const stored = { ...clone(ev), id: projectEvidenceId(projectId, ev.contentHash) };
    this.evidence.set(stored.id, { ...stored, projectId });
    this.byHash.set(k, stored.id);
    return stored;
  }
  async getEvidence(projectId: string, ids: string[]) {
    return ids
      .map((id) => this.evidence.get(id))
      .filter((e): e is Evidence & { projectId: string } => !!e && e.projectId === projectId)
      .map(({ projectId: _p, ...e }) => clone(e));
  }
  async recordTaskResult(r: TaskResultRecord) {
    this.results.push(clone(r));
  }
  async taskResults(investigationId: string) {
    return this.results.filter((r) => r.investigationId === investigationId).map(clone);
  }
  async totals(): Promise<Totals> {
    const runs = [...this.runs.values()];
    const evidence: Record<string, number> = {};
    for (const e of this.evidence.values()) evidence[e.taskKind] = (evidence[e.taskKind] ?? 0) + 1;
    const sum = (f: (r: Run) => number) => runs.reduce((a, r) => a + f(r), 0);
    return {
      investigations: this.investigations.size,
      revisions: [...this.revisions.values()].reduce((a, l) => a + l.length, 0),
      runs: runs.length,
      externalCalls: sum((r) => r.stats.externalCalls),
      cacheHits: sum((r) => r.stats.cacheHits),
      reusedTasks: sum((r) => r.stats.reusedEvidence),
      costMicroUsd: sum((r) => r.stats.costMicroUsd),
      evidence,
      lastRunAt: runs.map((r) => r.startedAt).sort().at(-1) ?? null,
    };
  }
}
