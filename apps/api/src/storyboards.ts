import { Storyboard } from "@scout/contracts";
import type { SqlClient } from "@scout/rewind";

export interface StoryboardRepo {
  put(s: Storyboard): Promise<void>;
  /** The newest storyboard for an investigation, optionally within a single revision. */
  latest(projectId: string, investigationId: string, revision?: number): Promise<Storyboard | null>;
  get(projectId: string, investigationId: string, id: string): Promise<Storyboard | null>;
  getById(projectId: string, id: string): Promise<Storyboard | null>;
}

export class MemoryStoryboards implements StoryboardRepo {
  private m = new Map<string, Storyboard>();
  async put(s: Storyboard) {
    this.m.set(s.id, structuredClone(s));
  }
  async latest(projectId: string, investigationId: string, revision?: number) {
    const mine = [...this.m.values()]
      .filter((s) => s.projectId === projectId && s.investigationId === investigationId && (revision === undefined || s.revision === revision))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return mine[0] ? structuredClone(mine[0]) : null;
  }
  async get(projectId: string, investigationId: string, id: string) {
    const board = await this.getById(projectId, id);
    return board?.investigationId === investigationId ? board : null;
  }

  async getById(projectId: string, id: string): Promise<Storyboard | null> {
    const board = this.m.get(id);
    return board?.projectId === projectId ? structuredClone(board) : null;
  }
}

/** Same DDL as supabase/migrations/0004_storyboards.sql, created on first use so a deployment works before the migration is applied. */
export class SqlStoryboards implements StoryboardRepo {
  private ready?: Promise<void>;
  constructor(private db: SqlClient) {}
  private ensure() {
    return (this.ready ??= (async () => {
      await this.db.query(`create table if not exists storyboards (id text primary key, project_id text not null references projects (id) on delete cascade,
        investigation_id text not null, payload jsonb not null, created_at timestamptz not null default now())`);
      await this.db.query("create index if not exists storyboards_investigation_idx on storyboards (project_id, investigation_id, created_at desc)");
      await this.db.query("alter table storyboards enable row level security");
    })().catch((e) => {
      this.ready = undefined;
      throw e;
    }));
  }
  async put(s: Storyboard) {
    await this.ensure();
    await this.db.query(`insert into projects (id, name) values ($1, $1) on conflict (id) do nothing`, [s.projectId]);
    await this.db.query(`insert into storyboards (id, project_id, investigation_id, payload, created_at) values ($1, $2, $3, $4, $5)
      on conflict (id) do update set payload = excluded.payload`, [s.id, s.projectId, s.investigationId, JSON.stringify(s), s.createdAt]);
  }
  async latest(projectId: string, investigationId: string, revision?: number) {
    await this.ensure();
    const { rows } = await this.db.query<{ payload: unknown }>(`select payload from storyboards
      where project_id = $1 and investigation_id = $2 and ($3::text is null or payload->>'revision' = $3)
      order by created_at desc limit 1`, [projectId, investigationId, revision === undefined ? null : String(revision)]);
    const raw = rows[0]?.payload;
    return raw ? Storyboard.parse(typeof raw === "string" ? JSON.parse(raw) : raw) : null;
  }
  async get(projectId: string, investigationId: string, id: string): Promise<Storyboard | null> {
    const board = await this.getById(projectId, id);
    return board?.investigationId === investigationId ? board : null;
  }

  async getById(projectId: string, id: string): Promise<Storyboard | null> {
    await this.ensure();
    const { rows } = await this.db.query<{ payload: unknown }>("select payload from storyboards where project_id = $1 and id = $2", [projectId, id]);
    const raw = rows[0]?.payload;
    return raw ? Storyboard.parse(typeof raw === "string" ? JSON.parse(raw) : raw) : null;
  }
}
