import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { SqlClient } from "./sql-store.js";

/** Minimal structural type so callers can pass PGlite or a pg Pool without importing either here. */
interface PgLike {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[]; affectedRows?: number; rowCount?: number | null }>;
}

export function pgliteClient(db: PgLike & { transaction<T>(fn: (tx: PgLike) => Promise<T>): Promise<T> }): SqlClient {
  const wrap = (q: PgLike): SqlClient => ({
    query: async <T>(sql: string, params?: unknown[]) => {
      const r = await q.query(sql, params);
      return { rows: r.rows as T[], affectedRows: r.affectedRows };
    },
    transaction: (fn) => db.transaction((tx) => fn(wrap(tx))),
  });
  return wrap(db);
}

/** node-postgres Pool adapter (Supabase connection string). */
export function pgPoolClient(pool: { connect(): Promise<PgLike & { release(): void }> } & PgLike): SqlClient {
  return {
    query: async <T>(sql: string, params?: unknown[]) => {
      const r = await pool.query(sql, params);
      return { rows: r.rows as T[], affectedRows: r.rowCount ?? undefined };
    },
    transaction: async (fn) => {
      const c = await pool.connect();
      const tx: SqlClient = {
        query: async <T>(sql: string, params?: unknown[]) => {
          const r = await c.query(sql, params);
          return { rows: r.rows as T[], affectedRows: r.rowCount ?? undefined };
        },
        transaction: (inner) => inner(tx),
      };
      try {
        await c.query("begin");
        const out = await fn(tx);
        await c.query("commit");
        return out;
      } catch (e) {
        await c.query("rollback");
        throw e;
      } finally {
        c.release();
      }
    },
  };
}

export const CORE_MIGRATION_PATH = fileURLToPath(new URL("../../../supabase/migrations/0001_core.sql", import.meta.url));
export const coreMigrationSql = () => readFileSync(CORE_MIGRATION_PATH, "utf8");
