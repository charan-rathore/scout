import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { buildApp, isDatabaseBusy, MemoryCaptures } from "../src/app.js";

const fixture: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const H = { "x-scout-project": "busy-test" };

/** A store whose reads fail the way production's did when the pooler ran out of client slots. */
class FailingStore extends MemoryStore {
  constructor(private failure: Error) {
    super();
  }
  override async listInvestigations(): Promise<never> {
    throw this.failure;
  }
}
const app = (failure: Error) => buildApp({ rewind: new Rewind(new FailingStore(failure)), provider: new ReplayProvider(fixture), captures: new MemoryCaptures(), storeKind: "memory" });

describe("a saturated database is 'try again', not a crash", () => {
  it.each([
    ["the exact production error", "(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15"],
    ["pg pool connect timeout", "timeout exceeded when trying to connect"],
    ["too many connections", "sorry, too many clients already"],
    ["a dropped connection", "Connection terminated unexpectedly"],
  ])("%s -> 503 with Retry-After and a plain message", async (_name, message) => {
    const res = await (await app(new Error(message))).inject({ method: "GET", url: "/v1/investigations", headers: H });
    expect(res.statusCode).toBe(503);
    expect(res.headers["retry-after"]).toBe("2");
    expect(res.json().error).toMatchObject({ code: "provider_unavailable", details: { retryAfterSeconds: 2 } });
    expect(res.json().error.message).not.toMatch(/EMAXCONN|pool|socket|postgres/i); // internals are not leaked
  });

  it("any other failure is still an honest 500", async () => {
    const res = await (await app(new TypeError("cannot read properties of undefined"))).inject({ method: "GET", url: "/v1/investigations", headers: H });
    expect(res.statusCode).toBe(500);
    expect(res.json().error.code).toBe("internal");
    expect(res.headers["retry-after"]).toBeUndefined();
  });

  it("isDatabaseBusy recognises pg error codes and ignores unrelated errors", () => {
    expect(isDatabaseBusy(Object.assign(new Error("x"), { code: "53300" }))).toBe(true);
    expect(isDatabaseBusy(new Error("ETIMEDOUT"))).toBe(true);
    for (const e of [new Error("validation failed"), new Error("not found"), null, undefined, "boom"]) expect(isDatabaseBusy(e)).toBe(false);
  });
});

describe("/v1/stats is cacheable at the edge", () => {
  it("lets the CDN serve it for 10 s and revalidate in the background", async () => {
    const a = await buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(fixture), captures: new MemoryCaptures(), storeKind: "memory" });
    const res = await a.inject({ method: "GET", url: "/v1/stats" });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("public, max-age=2");
    expect(res.headers["vercel-cdn-cache-control"]).toBe("public, max-age=10, stale-while-revalidate=60");
    expect(res.headers["access-control-allow-origin"]).toBe("*");
    expect(res.headers["vary"]).toBeUndefined(); // a Vary on Origin would split or defeat the CDN cache
  });
});
