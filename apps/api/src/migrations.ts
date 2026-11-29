import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

interface MigrationConnection {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
  exec(sql: string): Promise<unknown>;
}

export interface MigrationDatabase {
  transaction<T>(run: (tx: MigrationConnection) => Promise<T>): Promise<T>;
}

interface Migration {
  name: string;
  sql: string;
}

type MigrationStatus = "applied" | "already_applied" | "needs_supabase";

/** Names are sorted so the same CLI applies the same order on a fresh or partially migrated database. */
function readMigrations(): Migration[] {
  const dir = fileURLToPath(new URL("../../../supabase/migrations/", import.meta.url));
  return readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(dir, name), "utf8") }));
}

export async function applyMigrations(
  db: MigrationDatabase,
  files = readMigrations(),
  onResult?: (result: { name: string; status: MigrationStatus }) => void,
) {
  const results: Array<{ name: string; status: MigrationStatus }> = [];
  for (const { name, sql } of files) {
    let status: MigrationStatus;
    try {
      status = await db.transaction(async (tx) => {
        // Other Scout migration processes wait until this file and its ledger entry commit.
        await tx.query("select pg_advisory_xact_lock(547904563)");
        await tx.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
        const applied = await tx.query("select 1 from schema_migrations where name = $1", [name]);
        if (applied.rows.length) return "already_applied";

        // Comments may mention auth.uid(); only SQL code determines portability.
        if (sql.replace(/--.*$/gm, "").includes("auth.uid()")) {
          const auth = await tx.query("select 1 from pg_namespace where nspname = 'auth'");
          if (!auth.rows.length) return "needs_supabase";
        }
        await tx.exec(sql);
        await tx.query("insert into schema_migrations (name) values ($1)", [name]);
        return "applied";
      });
    } catch (error) {
      throw new Error(`${name} failed and was rolled back: ${(error as Error).message}`, { cause: error });
    }
    const result = { name, status };
    results.push(result);
    onResult?.(result);
  }
  return results;
}
