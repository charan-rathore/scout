import { randomBytes } from "node:crypto";
import type { SqlClient } from "@scout/rewind";

export type CallStatus = "calling" | "processing" | "done" | "failed";

export interface CallRecord {
  id: string;
  projectId: string;
  channel: "phone" | "web";
  executionId: string | null;
  status: CallStatus;
  /** Profile fields this call filled. */
  applied: string[];
  error: string | null;
  createdAt: string;
}

/** Stored calls hold no transcript and no phone number: only what is needed to finish the call and count the daily limits. */
export interface CallRepo {
  create(projectId: string, channel: CallRecord["channel"]): Promise<CallRecord>;
  get(projectId: string, id: string): Promise<CallRecord | null>;
  latest(projectId: string): Promise<CallRecord | null>;
  byId(id: string): Promise<CallRecord | null>;
  byExecution(executionId: string): Promise<CallRecord | null>;
  setExecution(id: string, executionId: string): Promise<void>;
  /** Take the right to process a finished call. False when another request already has it (or it is done). */
  claim(id: string, recoverFrom?: string): Promise<boolean>;
  finish(id: string, status: "done" | "failed", applied: string[], error?: string): Promise<void>;
  /** Calls started in the last 24 hours, for one project or for everyone. */
  countToday(projectId?: string): Promise<number>;
}

const newId = () => `call_${randomBytes(10).toString("hex")}`;
const STALE_MS = 60_000;

export class MemoryCalls implements CallRepo {
  private readonly rows = new Map<string, CallRecord & { touched: number }>();
  async create(projectId: string, channel: CallRecord["channel"]) {
    const row = { id: newId(), projectId, channel, executionId: null, status: "calling" as const, applied: [], error: null, createdAt: new Date().toISOString(), touched: Date.now() };
    this.rows.set(row.id, row);
    return { ...row };
  }
  async get(projectId: string, id: string) {
    const row = this.rows.get(id);
    return row && row.projectId === projectId ? { ...row } : null;
  }
  async latest(projectId: string) {
    return [...this.rows.values()].reverse().find((row) => row.projectId === projectId) ?? null;
  }
  async byId(id: string) {
    const row = this.rows.get(id);
    return row ? { ...row } : null;
  }
  async byExecution(executionId: string) {
    const row = [...this.rows.values()].find((r) => r.executionId === executionId);
    return row ? { ...row } : null;
  }
  async setExecution(id: string, executionId: string) {
    const row = this.rows.get(id);
    if (row) row.executionId = executionId;
  }
  async claim(id: string, recoverFrom?: string) {
    const row = this.rows.get(id);
    if (!row || !(row.status === "calling" ||
      (row.status === "processing" && Date.now() - row.touched > STALE_MS) ||
      (row.status === "failed" && recoverFrom !== undefined && row.error === recoverFrom))) return false;
    row.status = "processing";
    row.touched = Date.now();
    return true;
  }
  async finish(id: string, status: "done" | "failed", applied: string[], error?: string) {
    const row = this.rows.get(id);
    if (row) Object.assign(row, { status, applied, error: error ?? null, touched: Date.now() });
  }
  async countToday(projectId?: string) {
    const since = Date.now() - 24 * 3600_000;
    return [...this.rows.values()].filter((r) => Date.parse(r.createdAt) >= since && (!projectId || r.projectId === projectId)).length;
  }
}

/** Same table as supabase/migrations/0008_onboarding_calls.sql, created on first use so a deployment works before the migration is applied. */
const DDL = `create table if not exists onboarding_calls (
  id text primary key, project_id text not null references projects(id) on delete cascade,
  channel text not null check (channel in ('phone', 'web')), execution_id text,
  status text not null check (status in ('calling', 'processing', 'done', 'failed')),
  applied jsonb not null default '[]', error text, consent_at timestamptz not null default now(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now())`;

type Row = { id: string; project_id: string; channel: CallRecord["channel"]; execution_id: string | null; status: CallStatus; applied: unknown; error: string | null; created_at: Date | string };
const COLUMNS = "id, project_id, channel, execution_id, status, applied, error, created_at";
const toRecord = (r: Row): CallRecord => ({
  id: r.id, projectId: r.project_id, channel: r.channel, executionId: r.execution_id, status: r.status,
  applied: (typeof r.applied === "string" ? JSON.parse(r.applied) : r.applied) as string[], error: r.error,
  createdAt: new Date(r.created_at).toISOString(),
});

export class SqlCalls implements CallRepo {
  private ready?: Promise<void>;
  constructor(private readonly db: SqlClient) {}
  private ensure() {
    return (this.ready ??= (async () => {
      await this.db.query(DDL);
      await this.db.query("create index if not exists onboarding_calls_project_idx on onboarding_calls(project_id, created_at desc)");
      await this.db.query("create index if not exists onboarding_calls_execution_idx on onboarding_calls(execution_id)");
      await this.db.query("alter table onboarding_calls enable row level security");
    })().catch((error) => {
      this.ready = undefined;
      throw error;
    }));
  }
  private async one(where: string, params: unknown[]) {
    await this.ensure();
    const { rows } = await this.db.query<Row>(`select ${COLUMNS} from onboarding_calls where ${where} order by created_at desc, id desc limit 1`, params);
    return rows[0] ? toRecord(rows[0]) : null;
  }
  async create(projectId: string, channel: CallRecord["channel"]) {
    await this.ensure();
    const { rows } = await this.db.query<Row>(`insert into onboarding_calls (id, project_id, channel, status) values ($1, $2, $3, 'calling') returning ${COLUMNS}`,
      [newId(), projectId, channel]);
    return toRecord(rows[0]!);
  }
  get(projectId: string, id: string) {
    return this.one("project_id = $1 and id = $2", [projectId, id]);
  }
  latest(projectId: string) {
    return this.one("project_id = $1", [projectId]);
  }
  byId(id: string) {
    return this.one("id = $1", [id]);
  }
  byExecution(executionId: string) {
    return this.one("execution_id = $1", [executionId]);
  }
  async setExecution(id: string, executionId: string) {
    await this.ensure();
    await this.db.query("update onboarding_calls set execution_id = $2, updated_at = now() where id = $1", [id, executionId]);
  }
  async claim(id: string, recoverFrom?: string) {
    await this.ensure();
    const { rows } = await this.db.query(`update onboarding_calls set status = 'processing', updated_at = now()
      where id = $1 and (status = 'calling'
        or (status = 'processing' and updated_at < now() - make_interval(secs => $2))
        or (status = 'failed' and error = $3))
      returning id`, [id, STALE_MS / 1000, recoverFrom ?? null]);
    return rows.length === 1;
  }
  async finish(id: string, status: "done" | "failed", applied: string[], error?: string) {
    await this.ensure();
    await this.db.query("update onboarding_calls set status = $2, applied = $3, error = $4, updated_at = now() where id = $1", [id, status, JSON.stringify(applied), error ?? null]);
  }
  async countToday(projectId?: string) {
    await this.ensure();
    const { rows } = await this.db.query<{ n: number }>(`select count(*)::int as n from onboarding_calls
      where created_at > now() - interval '24 hours' and ($1::text is null or project_id = $1)`, [projectId ?? null]);
    return rows[0]?.n ?? 0;
  }
}
