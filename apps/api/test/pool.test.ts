import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import type { ReplayFixture } from "@scout/research";
import { bootstrap, poolOptions } from "../src/bootstrap.js";
import { loadConfig } from "../src/config.js";

const fixture = () => JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8")) as ReplayFixture;
const URL_LOCAL = "postgres://u:p@127.0.0.1:1/db"; // nothing listens here: a pool is created lazily and never connects in these tests

describe("database pool for a serverless host (production hit EMAXCONNSESSION: the session pooler allows 15 in total)", () => {
  it("the pool size is configurable, defaults to 5, and is bounded", () => {
    expect(loadConfig({}).DATABASE_POOL_MAX).toBe(5);
    expect(loadConfig({ DATABASE_POOL_MAX: "2" }).DATABASE_POOL_MAX).toBe(2);
    expect(loadConfig({ DATABASE_POOL_MAX: "" }).DATABASE_POOL_MAX).toBe(5); // empty means "not set"
    expect(() => loadConfig({ DATABASE_POOL_MAX: "0" })).toThrow();
    expect(() => loadConfig({ DATABASE_POOL_MAX: "500" })).toThrow();
  });

  it("idle connections are dropped quickly and a connection attempt fails fast instead of hanging a request", () => {
    expect(poolOptions(URL_LOCAL, 3)).toMatchObject({ max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 8_000, ssl: false });
    expect(poolOptions("postgres://u:p@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres", 3).ssl).toBeTruthy(); // TLS off localhost
  });

  it("bootstrap hands the pool to the host (the Vercel entry releases idle connections before freezing) with the configured size", async () => {
    const onPool = vi.fn();
    const { app } = await bootstrap({ cfg: loadConfig({ DATABASE_URL: URL_LOCAL, DATABASE_POOL_MAX: "2", SCOUT_MODE: "replay" }), fixture, onPool, logger: false });
    expect(onPool).toHaveBeenCalledTimes(1);
    const pool = onPool.mock.calls[0]![0] as { options: { max: number }; end(): Promise<void> };
    expect(pool.options.max).toBe(2);
    await pool.end();
    await app.close();
  });

  it("no database configured: no pool is created", async () => {
    const onPool = vi.fn();
    const { app } = await bootstrap({ cfg: loadConfig({ SCOUT_MODE: "replay" }), fixture, onPool, logger: false });
    expect(onPool).not.toHaveBeenCalled();
    await app.close();
  });
});
