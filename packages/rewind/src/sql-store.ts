import { Evidence, Investigation, Revision, Run } from "@scout/contracts";
import { conflict, notFound } from "./errors.js";
import { projectEvidenceId, runIsOpen, type IdempotentHit, type RewindStore, type RunClosure, type TaskResultRecord, type Totals } from "./store.js";

/** The smallest SQL surface we need. Adapters exist for PGlite and node-postgres. */
export interface SqlClient {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[]; affectedRows?: number }>;
  transaction<T>(fn: (tx: SqlClient) => Promise<T>): Promise<T>;
}

const j = (v: unknown) => JSON.stringify(v);
const asObj = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));

type InvRow = { id: string; project_id: string; title: string; active_revision: number; created_at: unknown; updated_at: unknown };
const toInv = (r: InvRow): Investigation =>
  Investigation.parse({
    id: r.id,
    projectId: r.project_id,
    title: r.title,
    activeRevision: Number(r.active_revision),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  });

/**
 * Postgres-backed store. Schema: supabase/migrations/0001_core.sql.
 * Concurrency: the active-revision move is a guarded UPDATE inside a transaction,
 * and (investigation_id, number) is a primary key, so two writers can't both win.
 */
export class SqlStore implements RewindStore {
  constructor(private db: SqlClient) {}

  /**
   * revisions.said (migration 0010) holds the exact words behind each revision. Like the other late tables, it is added on first
   * use so a deployment works before the migration is applied; if the role may not alter the table, revisions are written without it.
   */
  private saidColumn?: Promise<boolean>;
  private hasSaid() {
    return (this.saidColumn ??= (async () => {
      try {
        const { rows } = await this.db.query(`select 1 from information_schema.columns where table_name = 'revisions' and column_name = 'said'`);
        if (rows.length) return true;
        await this.db.query(`alter table revisions add column if not exists said jsonb`);
        return true;
      } catch {
        return false;
      }
    })().then((available) => {
      // A transient failure or a pending migration must not disable spoken history for this store.
      if (!available) this.saidColumn = undefined;
      return available;
    }));
  }

  /**
   * Late jsonb columns on revisions, added on first use like `said`: `move` (migration 0011) holds a weekly move, `street` (migration
   * 0012) the street report it was built from. A failed check is not cached, so a transient error does not disable the column.
   */
  private lateColumns = new Map<"move" | "street", Promise<boolean>>();
  private hasColumn(name: "move" | "street"): Promise<boolean> {
    const known = this.lateColumns.get(name);
    if (known) return known;
    const check = (async () => {
      try {
        const { rows } = await this.db.query(`select 1 from information_schema.columns where table_name = 'revisions' and column_name = $1`, [name]);
        if (rows.length) return true;
        await this.db.query(`alter table revisions add column if not exists ${name} jsonb`);
        return true;
      } catch {
        return false;
      }
    })().then((available) => {
      if (!available) this.lateColumns.delete(name);
      return available;
    });
    this.lateColumns.set(name, check);
    return check;
  }
  private async columns() {
    const [said, move, street] = await Promise.all([this.hasSaid(), this.hasColumn("move"), this.hasColumn("street")]);
    return { said, move, street };
  }

  async findIdempotent(projectId: string, key: string): Promise<IdempotentHit | null> {
    const { rows } = await this.db.query<{ investigation_id: string; revision_number: number }>(
      `select investigation_id, revision_number from idempotency_keys where project_id = $1 and key = $2`,
      [projectId, key],
    );
    const r = rows[0];
    return r ? { investigationId: r.investigation_id, revisionNumber: Number(r.revision_number) } : null;
  }

  async createInvestigation(inv: Investigation, first: Revision) {
    const cols = await this.columns();
    await this.db.transaction(async (tx) => {
      await tx.query(`insert into projects (id, name) values ($1, $1) on conflict (id) do nothing`, [inv.projectId]);
      await tx.query(
        `insert into investigations (id, project_id, title, active_revision, created_at, updated_at)
         values ($1, $2, $3, 1, $4, $4)`,
        [inv.id, inv.projectId, inv.title, inv.createdAt],
      );
      await this.insertRevision(tx, first, cols);
      if (first.idempotencyKey) await this.insertKey(tx, inv.projectId, first.idempotencyKey, inv.id, 1);
    });
  }

  private insertRevision(tx: SqlClient, rev: Revision, late: { said: boolean; move: boolean; street: boolean }) {
    const cols = ["investigation_id", "number", "parent_number", "scope", "operation", "plan", "summary", "idempotency_key", "created_at"];
    const vals: unknown[] = [rev.investigationId, rev.number, rev.parentNumber, j(rev.scope), j(rev.operation), j(rev.plan), j(rev.summary), rev.idempotencyKey ?? null, rev.createdAt];
    if (late.said) (cols.push("said"), vals.push(rev.said ? j(rev.said) : null));
    if (late.move) (cols.push("move"), vals.push(rev.move ? j(rev.move) : null));
    if (late.street) (cols.push("street"), vals.push(rev.street ? j(rev.street) : null));
    return tx.query(`insert into revisions (${cols.join(", ")}) values (${vals.map((_, k) => `$${k + 1}`).join(", ")})`, vals);
  }
  private insertKey(tx: SqlClient, projectId: string, key: string, invId: string, n: number) {
    return tx.query(
      `insert into idempotency_keys (project_id, key, investigation_id, revision_number) values ($1, $2, $3, $4)`,
      [projectId, key, invId, n],
    );
  }

  async getInvestigation(projectId: string, id: string) {
    const { rows } = await this.db.query<InvRow>(`select * from investigations where project_id = $1 and id = $2`, [projectId, id]);
    return rows[0] ? toInv(rows[0]) : null;
  }
  async listInvestigations(projectId: string) {
    const { rows } = await this.db.query<InvRow>(
      `select * from investigations where project_id = $1 order by updated_at desc`,
      [projectId],
    );
    return rows.map(toInv);
  }

  private toRev(r: Record<string, unknown>): Revision {
    return Revision.parse({
      investigationId: r.investigation_id,
      number: Number(r.number),
      parentNumber: r.parent_number === null ? null : Number(r.parent_number),
      scope: asObj(r.scope),
      operation: asObj(r.operation),
      plan: asObj(r.plan),
      summary: asObj(r.summary),
      createdAt: iso(r.created_at),
      idempotencyKey: (r.idempotency_key as string | null) ?? undefined,
      said: r.said ? asObj(r.said) : undefined,
      move: r.move ? asObj(r.move) : undefined,
      street: r.street ? asObj(r.street) : undefined,
    });
  }
  async getRevision(investigationId: string, n: number) {
    const { rows } = await this.db.query(`select * from revisions where investigation_id = $1 and number = $2`, [investigationId, n]);
    return rows[0] ? this.toRev(rows[0]) : null;
  }
  async listRevisions(investigationId: string) {
    const { rows } = await this.db.query(`select * from revisions where investigation_id = $1 order by number`, [investigationId]);
    return rows.map((r) => this.toRev(r));
  }

  async commitRevision(projectId: string, expectedActive: number, rev: Revision, at: string) {
    const cols = await this.columns();
    await this.db.transaction(async (tx) => {
      const moved = await tx.query<{ id: string }>(
        `update investigations set active_revision = $1, updated_at = $2
         where id = $3 and project_id = $4 and active_revision = $5 returning id`,
        [rev.number, at, rev.investigationId, projectId, expectedActive],
      );
      if (moved.rows.length === 0) {
        const cur = await tx.query<{ active_revision: number }>(
          `select active_revision from investigations where id = $1 and project_id = $2`,
          [rev.investigationId, projectId],
        );
        if (!cur.rows[0]) throw notFound("Investigation");
        throw conflict(expectedActive, Number(cur.rows[0].active_revision));
      }
      await this.insertRevision(tx, rev, cols);
      if (rev.idempotencyKey) await this.insertKey(tx, projectId, rev.idempotencyKey, rev.investigationId, rev.number);
    });
  }

  async createRun(run: Run) {
    await this.db.query(
      `insert into runs (id, investigation_id, revision_number, status, mode, stats, errors, started_at, finished_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [run.id, run.investigationId, run.revisionNumber, run.status, run.mode, j(run.stats), j(run.errors), run.startedAt, run.finishedAt ?? null],
    );
  }
  private toRun(r: Record<string, unknown>): Run {
    return Run.parse({
      id: r.id,
      investigationId: r.investigation_id,
      revisionNumber: Number(r.revision_number),
      status: r.status,
      mode: r.mode,
      stats: asObj(r.stats),
      errors: asObj(r.errors),
      startedAt: iso(r.started_at),
      finishedAt: r.finished_at ? iso(r.finished_at) : undefined,
    });
  }
  async getRun(id: string) {
    const { rows } = await this.db.query(`select * from runs where id = $1`, [id]);
    return rows[0] ? this.toRun(rows[0]) : null;
  }
  async closeRun(id: string, patch: RunClosure) {
    return this.db.transaction(async (tx) => {
      const { rows } = await tx.query(`select * from runs where id = $1 for update`, [id]);
      if (!rows[0]) throw notFound("Run");
      const current = this.toRun(rows[0]);
      if (!runIsOpen(current.status)) return current;
      const next = { ...current, ...patch };
      await tx.query(`update runs set status = $2, stats = $3, errors = $4, finished_at = $5 where id = $1`, [
        id, next.status, j(next.stats), j(next.errors), next.finishedAt ?? null,
      ]);
      return next;
    });
  }
  async runsFor(investigationId: string) {
    const { rows } = await this.db.query(`select * from runs where investigation_id = $1 order by started_at`, [investigationId]);
    return rows.map((r) => this.toRun(r));
  }

  async upsertEvidence(projectId: string, ev: Evidence) {
    const stored = { ...ev, id: projectEvidenceId(projectId, ev.contentHash) };
    const { rows } = await this.db.query<{ payload: unknown }>(
      `insert into evidence (id, project_id, task_kind, claim_type, content_hash, payload)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (project_id, content_hash) do update set content_hash = excluded.content_hash
       returning payload`,
      [stored.id, projectId, stored.taskKind, stored.claimType, stored.contentHash, j(stored)],
    );
    return Evidence.parse(asObj(rows[0]!.payload));
  }
  async getEvidence(projectId: string, ids: string[]) {
    if (ids.length === 0) return [];
    const { rows } = await this.db.query<{ payload: unknown }>(
      `select payload from evidence where project_id = $1 and id = any($2::text[])`,
      [projectId, ids],
    );
    const byId = new Map(rows.map((r) => Evidence.parse(asObj(r.payload))).map((e) => [e.id, e]));
    return ids.map((id) => byId.get(id)).filter((e): e is Evidence => !!e);
  }
  async recordTaskResult(r: TaskResultRecord) {
    await this.db.query(
      `insert into task_results (run_id, investigation_id, revision_number, kind, cache_key, ok, evidence_ids, message, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [r.runId, r.investigationId, r.revisionNumber, r.kind, r.cacheKey, r.ok, j(r.evidenceIds), r.message ?? null, r.at],
    );
  }
  async taskResults(investigationId: string) {
    const { rows } = await this.db.query(`select * from task_results where investigation_id = $1 order by id`, [investigationId]);
    return rows.map((r) => ({
      runId: r.run_id as string,
      investigationId: r.investigation_id as string,
      revisionNumber: Number(r.revision_number),
      kind: r.kind as TaskResultRecord["kind"],
      cacheKey: r.cache_key as string,
      ok: Boolean(r.ok),
      evidenceIds: asObj<string[]>(r.evidence_ids),
      message: (r.message as string | null) ?? undefined,
      at: iso(r.created_at),
    }));
  }

  async totals(): Promise<Totals> {
    const n = (v: unknown) => Number(v ?? 0);
    const [c, r, e] = await Promise.all([
      this.db.query<Record<string, unknown>>(
        `select (select count(*) from investigations) inv, (select count(*) from revisions) rev, (select count(*) from runs) runs`,
      ),
      this.db.query<Record<string, unknown>>(
        `select coalesce(sum((stats->>'externalCalls')::int),0) calls, coalesce(sum((stats->>'cacheHits')::int),0) hits,
                coalesce(sum((stats->>'reusedEvidence')::int),0) reused, coalesce(sum((stats->>'costMicroUsd')::bigint),0) cost,
                max(started_at) last from runs`,
      ),
      this.db.query<{ task_kind: string; n: unknown }>(`select task_kind, count(*) n from evidence group by task_kind`),
    ]);
    const a = c.rows[0]!, b = r.rows[0]!;
    return {
      investigations: n(a.inv),
      revisions: n(a.rev),
      runs: n(a.runs),
      externalCalls: n(b.calls),
      cacheHits: n(b.hits),
      reusedTasks: n(b.reused),
      costMicroUsd: n(b.cost),
      evidence: Object.fromEntries(e.rows.map((x) => [x.task_kind, n(x.n)])),
      lastRunAt: b.last ? iso(b.last) : null,
    };
  }
}
