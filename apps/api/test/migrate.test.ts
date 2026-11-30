import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { applyMigrations } from "../src/migrations.js";

describe("database migrations", () => {
  it("applies the real portable schema once and skips Supabase-only policies", async () => {
    const db = new PGlite();
    try {
      const run = () => applyMigrations(db);
      const initial = await run();
      expect(initial).toEqual(expect.arrayContaining([
        { name: "0001_core.sql", status: "applied" },
        { name: "0002_supabase_rls.sql", status: "needs_supabase" },
        { name: "0003_business_profiles.sql", status: "applied" },
        { name: "0004_storyboards.sql", status: "applied" },
        { name: "0005_storyboard_images.sql", status: "applied" },
        { name: "0006_workspace_accounts.sql", status: "applied" },
        { name: "0007_storyboard_image_objects.sql", status: "applied" },
        { name: "0008_onboarding_calls.sql", status: "applied" },
        { name: "0009_render_jobs.sql", status: "applied" },
      ]));
      expect(await run()).toEqual(initial.map(({ name, status }) => ({ name, status: status === "applied" ? "already_applied" : status })));
      expect((await db.query("select name from schema_migrations order by name")).rows).toEqual(initial.filter(({ status }) => status === "applied").map(({ name }) => ({ name })));
      expect((await db.query("select count(*)::int as count from investigations")).rows).toEqual([{ count: 0 }]);

      const name = "test_transaction.sql";
      await expect(applyMigrations(db, [{ name, sql: "create table retry_example (id int); select nonexistent_column;" }]))
        .rejects.toThrow(`${name} failed and was rolled back`);
      expect((await db.query("select name from schema_migrations where name = $1", [name])).rows).toEqual([]);
      expect(await applyMigrations(db, [{ name, sql: "create table retry_example (id int);" }]))
        .toEqual([{ name, status: "applied" }]);
    } finally {
      await db.close();
    }
  }, 15_000);
});
