import { Evidence, type TaskKind } from "@scout/contracts";
import type { SqlClient } from "@scout/rewind";
import { responseTtlMs } from "./cache-policy.js";
import type { ResponseCache } from "./executor.js";
import type { ProviderCallResult } from "./providers.js";

/**
 * Provider response cache in Postgres (`research_cache`), so a restart or a second
 * API instance doesn't pay for the same search twice. Rows expire according to task freshness or an explicit TTL override.
 * Scoped by project: one tenant's cached results are never served to another.
 */
export class SqlResponseCache implements ResponseCache {
  constructor(
    private db: SqlClient,
    private projectId: string,
    private ttlMs?: number,
  ) {}

  async get(key: string): Promise<ProviderCallResult | undefined> {
    const { rows } = await this.db.query<{ response: unknown }>(
      `select response from research_cache where cache_key = $1 and project_id = $2 and expires_at > now()`,
      [this.scoped(key), this.projectId],
    );
    const raw = rows[0]?.response;
    if (!raw) return undefined;
    const r = (typeof raw === "string" ? JSON.parse(raw) : raw) as ProviderCallResult;
    // Cached data is data: re-validate, and a cache hit costs nothing and calls nothing.
    return { evidence: r.evidence.map((e) => Evidence.parse(e)), externalCalls: 0, costMicroUsd: 0 };
  }

  async set(key: string, value: ProviderCallResult, kind?: TaskKind): Promise<void> {
    const [provider = "", endpoint = ""] = key.split("|");
    await this.db.query(`insert into projects (id, name) values ($1, $1) on conflict (id) do nothing`, [this.projectId]);
    await this.db.query(
      `insert into research_cache (cache_key, project_id, provider, endpoint, response, expires_at)
       values ($1, $2, $3, $4, $5, now() + ($6 || ' milliseconds')::interval)
       on conflict (cache_key) do update set response = excluded.response, fetched_at = now(), expires_at = excluded.expires_at`,
      [this.scoped(key), this.projectId, provider, endpoint, JSON.stringify(value), String(this.ttlMs ?? responseTtlMs(kind))],
    );
  }

  private scoped(key: string) {
    return `${this.projectId}|${key}`;
  }
}
