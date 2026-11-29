/**
 * Apply supabase/migrations/*.sql in order to DATABASE_URL, once each.
 *   DATABASE_URL=postgres://… pnpm db:migrate
 * Tracks applied files in `schema_migrations`. Files that use `auth.uid()` (RLS) are
 * applied only when the database has Supabase's `auth` schema, so the same runner
 * works for Supabase and for plain Postgres.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { sslFor } from "./db-ssl.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL (Supabase: Project settings → Database → connection string).");
const dir = fileURLToPath(new URL("../../../supabase/migrations/", import.meta.url));
const client = new pg.Client({ connectionString: url, ssl: sslFor(url) });
await client.connect();
try {
  await client.query(`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`);
  const done = new Set((await client.query<{ name: string }>(`select name from schema_migrations`)).rows.map((r) => r.name));
  const hasAuth = (await client.query(`select 1 from pg_namespace where nspname = 'auth'`)).rowCount === 1;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) {
      console.log(`  skip  ${file} (applied)`);
      continue;
    }
    const sql = readFileSync(dir + file, "utf8");
    const code = sql.replace(/--.*$/gm, ""); // comments may mention auth.uid(); only code counts
    if (code.includes("auth.uid()") && !hasAuth) {
      console.log(`  skip  ${file} (needs Supabase auth schema)`);
      continue;
    }
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query(`insert into schema_migrations (name) values ($1)`, [file]);
      await client.query("commit");
      console.log(`  apply ${file}`);
    } catch (e) {
      await client.query("rollback");
      throw new Error(`${file} failed and was rolled back: ${(e as Error).message}`);
    }
  }
} finally {
  await client.end();
}
