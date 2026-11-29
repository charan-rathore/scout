/** Apply the ordered SQL files to DATABASE_URL. Plain Postgres skips Supabase-only policies. */
import pg from "pg";
import { loadDatabaseUrl } from "./config.js";
import { sslFor } from "./db-ssl.js";
import { applyMigrations, type MigrationDatabase } from "./migrations.js";

const url = loadDatabaseUrl();
if (!url) throw new Error("Set DATABASE_URL (Supabase: Project settings → Database → connection string).");

const client = new pg.Client({ connectionString: url, ssl: sslFor(url) });
await client.connect();
const db: MigrationDatabase = {
  async transaction(run) {
    await client.query("begin");
    try {
      const result = await run({
        query: (sql, params) => client.query(sql, params),
        exec: (sql) => client.query(sql),
      });
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
  },
};

try {
  await applyMigrations(db, undefined, ({ name, status }) => {
    if (status === "applied") console.log(`  apply ${name}`);
    else console.log(`  skip  ${name} (${status === "already_applied" ? "applied" : "needs Supabase auth schema"})`);
  });
} finally {
  await client.end();
}
