/**
 * The user memory's log (MEM-01): what the owner said, asked and did, and what Scout made, per workspace. The markdown pages are
 * compiled from it on every read. Postgres when the API has a database, an in-process map otherwise (local runs and tests).
 * Everything goes through `clean` on the way in: phone numbers and email addresses are never kept.
 */
import { randomUUID } from "node:crypto";
import { MemoryEvent, MemoryEventInput } from "@scout/contracts";
import type { SqlClient } from "@scout/rewind";

export interface MemoryLog {
  /** `key` makes a repeat (a retried request, a second webhook) replace the entry instead of adding one. */
  add(workspace: string, input: MemoryEventInput, key?: string): Promise<void>;
  /** Oldest first. */
  list(workspace: string): Promise<MemoryEvent[]>;
  remove(workspace: string, ids: readonly string[]): Promise<number>;
  /** Rewrite one entry in place (forgetting a sentence). */
  replace(workspace: string, id: string, input: MemoryEventInput): Promise<void>;
  clear(workspace: string): Promise<number>;
}

export const MAX_EVENTS = 2000;

const PHONE = /(?<!\p{Nd})(?:\+\p{Nd}{1,3}[\s-]?)?(?:\p{Nd}[\s().-]?){9}\p{Nd}(?!\p{Nd})/gu;
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu;
export const redact = (s: string) => s.replace(EMAIL, "(email removed)").replace(PHONE, "(number removed)");

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function clean(input: MemoryEventInput): MemoryEventInput {
  const words = input.words?.trim() ? clip(redact(input.words.trim()), 8000) : undefined;
  const detail = input.detail?.map((d) => clip(redact(d.trim()), 600)).filter(Boolean).slice(0, 80);
  return MemoryEventInput.parse({
    ...input,
    title: clip(redact(input.title.trim()), 200),
    words,
    detail: detail?.length ? detail : undefined,
    thread: input.thread && { ...input.thread, id: input.thread.id.slice(0, 80), title: input.thread.title ? clip(redact(input.thread.title), 200) : undefined },
  });
}

export class InProcessMemoryLog implements MemoryLog {
  private byWs = new Map<string, Array<{ key: string; event: MemoryEvent }>>();
  async add(ws: string, input: MemoryEventInput, key?: string) {
    const rows = this.byWs.get(ws) ?? [];
    const found = key ? rows.find((r) => r.key === key) : undefined;
    if (found) found.event = { ...clean(input), id: found.event.id, at: found.event.at };
    else {
      const id = randomUUID();
      rows.push({ key: key ?? id, event: { ...clean(input), id, at: new Date().toISOString() } });
      if (rows.length > MAX_EVENTS) rows.shift();
    }
    this.byWs.set(ws, rows);
  }
  async list(ws: string) {
    return (this.byWs.get(ws) ?? []).map((r) => structuredClone(r.event));
  }
  async remove(ws: string, ids: readonly string[]) {
    const rows = this.byWs.get(ws) ?? [];
    const kept = rows.filter((r) => !ids.includes(r.event.id));
    this.byWs.set(ws, kept);
    return rows.length - kept.length;
  }
  async replace(ws: string, id: string, input: MemoryEventInput) {
    const row = this.byWs.get(ws)?.find((r) => r.event.id === id);
    if (row) row.event = { ...clean(input), id, at: row.event.at };
  }
  async clear(ws: string) {
    const n = this.byWs.get(ws)?.length ?? 0;
    this.byWs.delete(ws);
    return n;
  }
}

/** Same DDL as supabase/migrations/0015_memory_events.sql, created on first use so a deployment works before the migration is applied. */
export class SqlMemoryLog implements MemoryLog {
  private ready?: Promise<void>;
  constructor(private db: SqlClient) {}
  private ensure() {
    return (this.ready ??= (async () => {
      await this.db.query(`create table if not exists memory_events (id text primary key, project_id text not null references projects (id) on delete cascade,
        key text not null, at timestamptz not null default now(), payload jsonb not null, unique (project_id, key))`);
      await this.db.query("create index if not exists memory_events_project_idx on memory_events (project_id, at desc)");
      await this.db.query("alter table memory_events enable row level security");
    })().catch((e) => {
      this.ready = undefined;
      throw e;
    }));
  }
  async add(ws: string, input: MemoryEventInput, key?: string) {
    await this.ensure();
    const id = randomUUID();
    await this.db.query(`insert into projects (id, name) values ($1, $1) on conflict (id) do nothing`, [ws]);
    await this.db.query(`insert into memory_events (id, project_id, key, at, payload) values ($1, $2, $3, $4, $5)
      on conflict (project_id, key) do update set payload = excluded.payload`, [id, ws, key ?? id, new Date().toISOString(), JSON.stringify(clean(input))]);
    await this.db.query(`delete from memory_events where id in (select id from memory_events where project_id = $1 order by at desc, id offset $2)`, [ws, MAX_EVENTS]);
  }
  async list(ws: string) {
    await this.ensure();
    const { rows } = await this.db.query<{ id: string; at: Date | string; payload: unknown }>(
      "select id, at, payload from memory_events where project_id = $1 order by at, id", [ws]);
    return rows.flatMap((r) => {
      const payload = typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload;
      const parsed = MemoryEvent.safeParse({ ...(payload as object), id: r.id, at: new Date(r.at).toISOString() });
      return parsed.success ? [parsed.data] : [];
    });
  }
  async remove(ws: string, ids: readonly string[]) {
    await this.ensure();
    let n = 0;
    for (const id of ids) {
      const { rows } = await this.db.query("delete from memory_events where project_id = $1 and id = $2 returning id", [ws, id]);
      n += rows.length;
    }
    return n;
  }
  async replace(ws: string, id: string, input: MemoryEventInput) {
    await this.ensure();
    await this.db.query("update memory_events set payload = $3 where project_id = $1 and id = $2", [ws, id, JSON.stringify(clean(input))]);
  }
  async clear(ws: string) {
    await this.ensure();
    const { rows } = await this.db.query("delete from memory_events where project_id = $1 returning id", [ws]);
    return rows.length;
  }
}
