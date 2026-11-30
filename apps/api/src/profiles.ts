import { BusinessProfile } from "@scout/contracts";
import type { StoredBusinessProfile } from "@scout/onboarding";
import type { SqlClient } from "@scout/rewind";
import { z } from "zod";

const StoredProfile = BusinessProfile.extend({
  websiteContacts: z.object({
    emails: z.array(z.string()),
    phones: z.array(z.string()),
    sourceUrl: z.string(),
  }).optional(),
});

export interface ProfileRepo {
  put(p: StoredBusinessProfile): Promise<void>;
  /** The project's most recently updated profile. */
  latest(projectId: string): Promise<StoredBusinessProfile | null>;
}

export class MemoryProfiles implements ProfileRepo {
  private m = new Map<string, StoredBusinessProfile>();
  async put(p: StoredBusinessProfile) {
    this.m.set(p.id, structuredClone(p));
  }
  async latest(projectId: string) {
    const mine = [...this.m.values()].filter((p) => p.projectId === projectId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return mine[0] ? structuredClone(mine[0]) : null;
  }
}

/** Same DDL as supabase/migrations/0003_business_profiles.sql, created on first use so a deployment works before the migration is applied. */
const DDL = `create table if not exists business_profiles (
  id text primary key, project_id text not null references projects (id) on delete cascade, payload jsonb not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now())`;

export class SqlProfiles implements ProfileRepo {
  private ready?: Promise<void>;
  constructor(private db: SqlClient) {}
  private ensure() {
    return (this.ready ??= (async () => {
      await this.db.query(DDL);
      await this.db.query("create index if not exists business_profiles_project_idx on business_profiles (project_id, updated_at desc)");
      await this.db.query("alter table business_profiles enable row level security");
    })().catch((e) => {
      this.ready = undefined;
      throw e;
    }));
  }
  async put(p: StoredBusinessProfile) {
    await this.ensure();
    await this.db.query(`insert into projects (id, name) values ($1, $1) on conflict (id) do nothing`, [p.projectId]);
    await this.db.query(
      `insert into business_profiles (id, project_id, payload, updated_at) values ($1, $2, $3, $4)
       on conflict (id) do update set payload = excluded.payload, updated_at = excluded.updated_at`,
      [p.id, p.projectId, JSON.stringify(p), p.updatedAt],
    );
  }
  async latest(projectId: string) {
    await this.ensure();
    const { rows } = await this.db.query<{ payload: unknown }>(`select payload from business_profiles where project_id = $1 order by updated_at desc limit 1`, [projectId]);
    const raw = rows[0]?.payload;
    return raw ? StoredProfile.parse(typeof raw === "string" ? JSON.parse(raw) : raw) : null;
  }
}
