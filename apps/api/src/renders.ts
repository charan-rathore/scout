import { randomBytes } from "node:crypto";
import type { SqlClient } from "@scout/rewind";

export type JobStatus = "queued" | "running" | "done" | "failed";

export interface RenderJob {
  id: string;
  projectId: string;
  storyboardId: string;
  status: JobStatus;
  step: string | null;
  progress: number;
  reelKey: string | null;
  posterKey: string | null;
  durationSeconds: number | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BoardKey {
  projectId: string;
  storyboardId: string;
}

export interface RenderLimits {
  /** Renders a workspace may start per day. 0 = no limit. */
  perProjectPerDay: number;
  /** Renders all visitors together may start per day. 0 = no limit. */
  perDay: number;
}

type RenderAdmission = { job: RenderJob; created: boolean } | { limit: "workspace" | "global" };

export interface RenderRepo {
  /** Approve a draft. Approving twice keeps the first time. */
  approve(key: BoardKey): Promise<string>;
  approvedAt(key: BoardKey): Promise<string | null>;
  /** Reuse an active or completed job, or reserve a slot and create a new job atomically. */
  create(key: BoardKey, limits: RenderLimits): Promise<RenderAdmission>;
  get(projectId: string, id: string): Promise<RenderJob | null>;
  latest(key: BoardKey): Promise<RenderJob | null>;
  listFinished(projectIds: string[], before: string | undefined, limit: number): Promise<RenderJob[]>;
  /** queued -> running. False if the job was not queued. */
  start(id: string): Promise<boolean>;
  /** Record a step. Also the heartbeat: a running job that stops reporting is treated as interrupted. */
  progress(id: string, step: string, percent: number): Promise<void>;
  /** running -> done. False if another transition already ended the job. */
  complete(id: string, result: { reelKey: string; posterKey: string; durationSeconds: number; note?: string }): Promise<boolean>;
  /** With a cutoff, fail only when the current heartbeat is still older than it. */
  fail(id: string, error: string, updatedBefore?: string): Promise<void>;
  /** Jobs created in the last 24 hours, for one project or for everyone. */
  countToday(projectId?: string): Promise<number>;
}

const newId = () => `render_${randomBytes(10).toString("hex")}`;
const ACTIVE = new Set<JobStatus>(["queued", "running"]);

export class MemoryRenders implements RenderRepo {
  private readonly approvals = new Map<string, string>();
  private readonly jobs = new Map<string, RenderJob>();
  private key = ({ projectId, storyboardId }: BoardKey) => JSON.stringify([projectId, storyboardId]);
  async approve(key: BoardKey) {
    const k = this.key(key);
    if (!this.approvals.has(k)) this.approvals.set(k, new Date().toISOString());
    return this.approvals.get(k)!;
  }
  async approvedAt(key: BoardKey) {
    return this.approvals.get(this.key(key)) ?? null;
  }
  async latest(key: BoardKey) {
    const mine = [...this.jobs.values()].filter((j) => j.projectId === key.projectId && j.storyboardId === key.storyboardId);
    const job = mine.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return job ? { ...job } : null;
  }
  async listFinished(projectIds: string[], before: string | undefined, limit: number): Promise<RenderJob[]> {
    const projects = new Set(projectIds);
    const jobs = [...this.jobs.values()]
      .filter((job) => projects.has(job.projectId) && job.status === "done" && job.reelKey !== null)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id));
    const index = before ? jobs.findIndex(({ id }) => id === before) : -1;
    if (before && index === -1) return [];
    return jobs.slice(index + 1, index + 1 + limit).map((job) => ({ ...job }));
  }
  async create(key: BoardKey, limits: RenderLimits): Promise<RenderAdmission> {
    const existing = [...this.jobs.values()].find((j) => j.projectId === key.projectId && j.storyboardId === key.storyboardId && j.status !== "failed");
    if (existing) return { job: { ...existing }, created: false };
    const now = new Date();
    const since = now.getTime() - 24 * 3600_000;
    // Keep counting and inserting synchronous so another request cannot use the same slot.
    if (limits.perProjectPerDay > 0 && this.countSince(since, key.projectId) >= limits.perProjectPerDay) return { limit: "workspace" };
    if (limits.perDay > 0 && this.countSince(since) >= limits.perDay) return { limit: "global" };
    const createdAt = now.toISOString();
    const job: RenderJob = { id: newId(), ...key, status: "queued", step: null, progress: 0, reelKey: null, posterKey: null, durationSeconds: null, error: null, createdAt, updatedAt: createdAt };
    this.jobs.set(job.id, job);
    return { job: { ...job }, created: true };
  }
  async get(projectId: string, id: string) {
    const job = this.jobs.get(id);
    return job && job.projectId === projectId ? { ...job } : null;
  }
  private touch(id: string, patch: Partial<RenderJob>) {
    const job = this.jobs.get(id);
    if (job) Object.assign(job, patch, { updatedAt: new Date().toISOString() });
  }
  async start(id: string) {
    if (this.jobs.get(id)?.status !== "queued") return false;
    this.touch(id, { status: "running" });
    return true;
  }
  async progress(id: string, step: string, percent: number) {
    if (this.jobs.get(id)?.status === "running") this.touch(id, { step, progress: percent });
  }
  async complete(id: string, { note, ...result }: { reelKey: string; posterKey: string; durationSeconds: number; note?: string }) {
    if (this.jobs.get(id)?.status !== "running") return false;
    this.touch(id, { ...result, status: "done", step: note ?? "Done", progress: 100, error: null });
    return true;
  }
  async fail(id: string, error: string, updatedBefore?: string) {
    const job = this.jobs.get(id);
    if (job && ACTIVE.has(job.status) && (updatedBefore === undefined || job.updatedAt < updatedBefore)) {
      this.touch(id, { status: "failed", error });
    }
  }
  async countToday(projectId?: string) {
    return this.countSince(Date.now() - 24 * 3600_000, projectId);
  }
  private countSince(since: number, projectId?: string) {
    return [...this.jobs.values()].filter((j) => Date.parse(j.createdAt) >= since && (!projectId || j.projectId === projectId)).length;
  }
}

/** Same tables as supabase/migrations/0009_render_jobs.sql, created on first use so a deployment works before the migration is applied. */
const DDL = [
  `create table if not exists storyboard_approvals (project_id text not null references projects(id) on delete cascade, storyboard_id text not null,
    approved_at timestamptz not null default now(), primary key (project_id, storyboard_id))`,
  `create table if not exists render_jobs (id text primary key, project_id text not null references projects(id) on delete cascade, storyboard_id text not null,
    status text not null check (status in ('queued', 'running', 'done', 'failed')), step text, progress integer not null default 0, reel_key text, poster_key text,
    duration_seconds real, error text, created_at timestamptz not null default now(), updated_at timestamptz not null default now())`,
  "create index if not exists render_jobs_board_idx on render_jobs(project_id, storyboard_id, created_at desc)",
  "create unique index if not exists render_jobs_active_idx on render_jobs(project_id, storyboard_id) where status in ('queued', 'running')",
  "alter table storyboard_approvals enable row level security",
  "alter table render_jobs enable row level security",
];

type Row = {
  id: string; project_id: string; storyboard_id: string; status: JobStatus; step: string | null; progress: number;
  reel_key: string | null; poster_key: string | null; duration_seconds: number | null; error: string | null; created_at: Date | string; updated_at: Date | string;
};
const COLUMNS = "id, project_id, storyboard_id, status, step, progress, reel_key, poster_key, duration_seconds, error, created_at, updated_at";
const toJob = (r: Row): RenderJob => ({
  id: r.id, projectId: r.project_id, storyboardId: r.storyboard_id, status: r.status, step: r.step, progress: r.progress,
  reelKey: r.reel_key, posterKey: r.poster_key, durationSeconds: r.duration_seconds, error: r.error,
  createdAt: new Date(r.created_at).toISOString(), updatedAt: new Date(r.updated_at).toISOString(),
});

export class SqlRenders implements RenderRepo {
  private ready?: Promise<void>;
  constructor(private readonly db: SqlClient) {}
  private ensure() {
    return (this.ready ??= (async () => {
      for (const statement of DDL) await this.db.query(statement);
    })().catch((error) => {
      this.ready = undefined;
      throw error;
    }));
  }
  async approve({ projectId, storyboardId }: BoardKey) {
    await this.ensure();
    await this.db.query("insert into storyboard_approvals (project_id, storyboard_id) values ($1, $2) on conflict do nothing", [projectId, storyboardId]);
    return (await this.approvedAt({ projectId, storyboardId }))!;
  }
  async approvedAt({ projectId, storyboardId }: BoardKey) {
    await this.ensure();
    const { rows } = await this.db.query<{ approved_at: Date | string }>("select approved_at from storyboard_approvals where project_id = $1 and storyboard_id = $2", [projectId, storyboardId]);
    return rows[0] ? new Date(rows[0].approved_at).toISOString() : null;
  }
  private async one(where: string, params: unknown[], db = this.db) {
    await this.ensure();
    const { rows } = await db.query<Row>(`select ${COLUMNS} from render_jobs where ${where} order by created_at desc limit 1`, params);
    return rows[0] ? toJob(rows[0]) : null;
  }
  latest({ projectId, storyboardId }: BoardKey) {
    return this.one("project_id = $1 and storyboard_id = $2", [projectId, storyboardId]);
  }
  get(projectId: string, id: string) {
    return this.one("project_id = $1 and id = $2", [projectId, id]);
  }
  async listFinished(projectIds: string[], before: string | undefined, limit: number): Promise<RenderJob[]> {
    if (!projectIds.length) return [];
    await this.ensure();
    const { rows } = await this.db.query<Row>(`select ${COLUMNS} from render_jobs
      where project_id = any($1::text[]) and status = 'done' and reel_key is not null
        and ($2::text is null or (updated_at, id) < (
          select updated_at, id from render_jobs
          where id = $2 and project_id = any($1::text[]) and status = 'done' and reel_key is not null
        ))
      order by updated_at desc, id desc limit $3`, [projectIds, before ?? null, limit]);
    return rows.map(toJob);
  }
  async create({ projectId, storyboardId }: BoardKey, limits: RenderLimits): Promise<RenderAdmission> {
    await this.ensure();
    return this.db.transaction(async (tx) => {
      // The global quota spans projects and function instances. Keep this lock
      // only for admission, never while running media work.
      await tx.query("select pg_advisory_xact_lock(547904564)");
      const existing = await this.one("project_id = $1 and storyboard_id = $2 and status <> 'failed'", [projectId, storyboardId], tx);
      if (existing) return { job: existing, created: false };
      if (limits.perProjectPerDay > 0 && (await this.countRecent(tx, projectId)) >= limits.perProjectPerDay) return { limit: "workspace" };
      if (limits.perDay > 0 && (await this.countRecent(tx)) >= limits.perDay) return { limit: "global" };
      const { rows } = await tx.query<Row>(`insert into render_jobs (id, project_id, storyboard_id, status) values ($1, $2, $3, 'queued')
        on conflict (project_id, storyboard_id) where status in ('queued', 'running') do nothing returning ${COLUMNS}`, [newId(), projectId, storyboardId]);
      if (rows[0]) return { job: toJob(rows[0]), created: true };
      // A worker on the previous version may still insert without taking this lock.
      const raced = await this.one("project_id = $1 and storyboard_id = $2 and status <> 'failed'", [projectId, storyboardId], tx);
      if (!raced) throw new Error("A render job disappeared while starting. Try again.");
      return { job: raced, created: false };
    });
  }
  async start(id: string) {
    await this.ensure();
    const { rows } = await this.db.query("update render_jobs set status = 'running', updated_at = now() where id = $1 and status = 'queued' returning id", [id]);
    return rows.length === 1;
  }
  async progress(id: string, step: string, percent: number) {
    await this.ensure();
    await this.db.query("update render_jobs set step = $2, progress = $3, updated_at = now() where id = $1 and status = 'running'", [id, step, percent]);
  }
  async complete(id: string, r: { reelKey: string; posterKey: string; durationSeconds: number; note?: string }) {
    await this.ensure();
    const { rows } = await this.db.query(`update render_jobs set status = 'done', step = $5, progress = 100, reel_key = $2, poster_key = $3, duration_seconds = $4, error = null, updated_at = now()
      where id = $1 and status = 'running' returning id`, [id, r.reelKey, r.posterKey, r.durationSeconds, r.note ?? "Done"]);
    return rows.length === 1;
  }
  async fail(id: string, error: string, updatedBefore?: string) {
    await this.ensure();
    await this.db.query(`update render_jobs set status = 'failed', error = $2, updated_at = now()
      where id = $1 and status in ('queued', 'running') and ($3::timestamptz is null or updated_at < $3)`, [id, error, updatedBefore ?? null]);
  }
  async countToday(projectId?: string) {
    await this.ensure();
    return this.countRecent(this.db, projectId);
  }
  private async countRecent(db: SqlClient, projectId?: string) {
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from render_jobs where created_at > now() - interval '24 hours' and ($1::text is null or project_id = $1)`, [projectId ?? null]);
    return rows[0]?.n ?? 0;
  }
}
