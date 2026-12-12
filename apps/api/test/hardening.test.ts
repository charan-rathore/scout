import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { MemoryStore, Rewind, pgliteClient } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture, type ResearchProvider } from "@scout/research";
import type { InvestigationView, TaskKind } from "@scout/contracts";
import { buildApp, MemoryCaptures, type AppDeps } from "../src/app.js";
import { createLimits } from "../src/ai/index.js";
import { LIVE_ESTIMATE_MICRO_USD, createMemorySpendGuard, createSqlSpendGuard, withSpendGuard } from "../src/live-guard.js";

const fixture: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const A = { "x-scout-project": "project-a" };
const B = { "x-scout-project": "project-b" };
const TEXT = "Find similar Indian sunscreen ads and check whether customers complain about white cast.";

const make = (over: Partial<AppDeps> = {}) => {
  const rewind = new Rewind(new MemoryStore());
  return { rewind, app: buildApp({ rewind, provider: new ReplayProvider(fixture), captures: new MemoryCaptures(), storeKind: "memory", ...over }) };
};
const create = async (app: Awaited<ReturnType<typeof buildApp>>, key: string, headers = A) =>
  app.inject({ method: "POST", url: "/v1/investigations", headers, payload: { text: TEXT, idempotencyKey: key } });

describe("API hardening", () => {
  it("cancelling is scoped to the project that owns the run", async () => {
    const { app } = make({ provider: new ReplayProvider(fixture, { latencyMs: 400 }) });
    const a = await (await app).inject({ method: "POST", url: "/v1/investigations", headers: A, payload: { text: TEXT, idempotencyKey: "cancel-scope-0001" } });
    const view = a.json() as InvestigationView;
    const runId = view.run!.id;
    const server = await app;

    const other = await server.inject({ method: "POST", url: `/v1/runs/${runId}/cancel`, headers: B });
    expect(other.statusCode).toBe(404);
    const still = (await server.inject({ method: "GET", url: `/v1/investigations/${view.investigation.id}`, headers: A })).json() as InvestigationView;
    expect(still.run!.status).toBe("running");

    const own = await server.inject({ method: "POST", url: `/v1/runs/${runId}/cancel`, headers: A });
    expect(own.statusCode).toBe(200);
    expect(own.json().run.status).toBe("cancelled");
  });

  it("a run orphaned by a killed function is reported as failed, not running forever", async () => {
    const { app, rewind } = make({ staleRunMs: 5 });
    const server = await app;
    const view = (await create(server, "stale-run-0001")).json() as InvestigationView;
    for (let i = 0; i < 100 && (await rewind.view("project-a", view.investigation.id)).runs.at(-1)!.status === "running"; i++) await new Promise((r) => setTimeout(r, 10));
    await rewind.startRun(view.investigation.id, 1, "replay"); // a run no live instance is executing
    await new Promise((r) => setTimeout(r, 15));
    const after = (await server.inject({ method: "GET", url: `/v1/investigations/${view.investigation.id}`, headers: A })).json() as InvestigationView;
    expect(after.run!.status).toBe("failed");
    expect(after.run!.errors[0]!.message).toMatch(/interrupted/);
  });

  it("limits how often one visitor can start research, and says when to retry", async () => {
    const { app } = make({ runLimits: createLimits({ perIpPerMinute: 2, dailyCalls: 100 }) });
    const server = await app;
    expect((await create(server, "limit-0001")).statusCode).toBe(201);
    expect((await create(server, "limit-0002")).statusCode).toBe(201);
    const third = await create(server, "limit-0003");
    expect(third.statusCode).toBe(429);
    expect(third.json().error.code).toBe("budget_exceeded");
    expect(third.json().error.details.retryAfterSeconds).toBeGreaterThan(0);
    expect((await server.inject({ method: "GET", url: "/v1/investigations", headers: A })).statusCode).toBe(200); // reads are never limited
  });

  it("limits restores too, because restoring a revision whose research never finished starts new research", async () => {
    const { app } = make({ runLimits: createLimits({ perIpPerMinute: 1, dailyCalls: 100 }) });
    const server = await app;
    const view = (await create(server, "restore-limit-0001")).json() as InvestigationView; // uses the one allowed start
    const restore = await server.inject({ method: "POST", url: `/v1/investigations/${view.investigation.id}/restore`, headers: A, payload: { baseRevision: 1, targetRevision: 1, idempotencyKey: "restore-limit-0002" } });
    expect(restore.statusCode).toBe(429);
    expect(restore.json().error.code).toBe("budget_exceeded");
  });

  it("answers the event stream only for allowed origins", async () => {
    const { app } = make({ allowedOrigins: ["https://scout-cloud.vercel.app"] });
    const server = await app;
    const id = ((await create(server, "sse-run-0001")).json() as InvestigationView).investigation.id;
    await server.listen({ port: 0, host: "127.0.0.1" });
    const port = (server.server.address() as AddressInfo).port;
    const headersFor = (origin: string) =>
      new Promise<Record<string, unknown>>((resolve, reject) => {
        const req = request({ host: "127.0.0.1", port, path: `/v1/investigations/${id}/events`, headers: { ...A, origin } }, (res) => {
          resolve(res.headers);
          req.destroy();
        });
        req.on("error", (e) => ((e as NodeJS.ErrnoException).code === "ECONNRESET" ? undefined : reject(e)));
        req.end();
      });
    expect((await headersFor("https://scout-cloud.vercel.app"))["access-control-allow-origin"]).toBe("https://scout-cloud.vercel.app");
    expect((await headersFor("https://evil.example"))["access-control-allow-origin"]).toBeUndefined();
    await server.close();
  });
});

describe("live research spend guard", () => {
  /** What Treg really charged on 2026-11-30. */
  const REAL: Record<TaskKind, number> = { comparable_ads: 1_100, consumer_discussions: 1_880, price_check: 13_500, search_trends: 15_000 };
  const provider = (fail = false) => {
    const p: ResearchProvider & { calls: number } = {
      name: "treg",
      mode: "live",
      calls: 0,
      async run(kind) {
        p.calls++;
        if (fail) throw new Error("treg down");
        return { evidence: [], externalCalls: 1, costMicroUsd: REAL[kind] };
      },
    };
    return p;
  };
  const scope = { objective: "x", market: "IN", category: "sunscreen", topics: [], brandOrigin: "any", currency: "INR", exclude: [] } as never;
  const sig = () => AbortSignal.timeout(1000);

  it("reserves a price per call kind, close to what each kind really costs", () => {
    for (const kind of Object.keys(REAL) as TaskKind[]) {
      expect(LIVE_ESTIMATE_MICRO_USD[kind]).toBeGreaterThan(REAL[kind]); // headroom for a small price rise
      expect(LIVE_ESTIMATE_MICRO_USD[kind]).toBeLessThan(REAL[kind] * 2.1); // but not a flat worst case
    }
  });

  it("settles to the real cost, so cheap calls leave room for many more of them", async () => {
    const inner = provider();
    const guarded = withSpendGuard(inner, createMemorySpendGuard(6_000));
    let ok = 0;
    for (let i = 0; i < 20; i++) {
      try {
        await guarded.run("comparable_ads", scope, sig());
        ok++;
      } catch (e) {
        expect(e).toMatchObject({ retryable: false, status: 429 });
        break;
      }
    }
    expect(ok).toBe(4); // 4 x 1,100 real; a flat 15,000 reservation would have allowed none
    expect(inner.calls).toBe(4);
  });

  it("a full journey costs about what it should, and the cap then refuses the next expensive call before it is made", async () => {
    const inner = provider();
    const guarded = withSpendGuard(inner, createMemorySpendGuard(20_000));
    await guarded.run("price_check", scope, sig());
    await guarded.run("comparable_ads", scope, sig());
    await guarded.run("consumer_discussions", scope, sig()); // used: 13,500 + 1,100 + 1,880 = 16,480
    await expect(guarded.run("price_check", scope, sig())).rejects.toMatchObject({ status: 429 }); // 16,480 + 15,000 > 20,000
    expect(inner.calls).toBe(3);
    await guarded.run("comparable_ads", scope, sig()); // cheap calls still fit
    expect(guarded.mode).toBe("live");
  });

  it("a failed call keeps its reservation, because it may still have been charged", async () => {
    const guard = createMemorySpendGuard(2_500);
    const failing = withSpendGuard(provider(true), guard);
    await expect(failing.run("comparable_ads", scope, sig())).rejects.toThrow("treg down");
    await expect(withSpendGuard(provider(), guard).run("comparable_ads", scope, sig())).rejects.toMatchObject({ status: 429 }); // 2,000 held + 2,000 > 2,500
  });

  it("starts a fresh budget each UTC day, and a ticket settles against the day it was reserved on", async () => {
    let t = Date.parse("2026-11-30T23:59:59Z");
    const g = createMemorySpendGuard(2_000, () => t);
    const ticket = (await g.reserve(2_000))!;
    expect(await g.reserve(1)).toBeNull();
    t += 2_000; // now 1 Dec
    expect(await g.reserve(2_000)).not.toBeNull(); // new day, new budget
    await ticket.settle(0); // settling yesterday's ticket must not refund today's budget
    expect(await g.reserve(1)).toBeNull();
  });

  it("is shared by every instance through Postgres, gives a refused reservation back, and fails closed when the database is down", async () => {
    const db = pgliteClient(new PGlite() as never);
    const one = createSqlSpendGuard(db, 5_000);
    const two = createSqlSpendGuard(db, 5_000);
    const a = await one.reserve(3_000);
    expect(a).not.toBeNull();
    expect(await two.reserve(3_000)).toBeNull(); // 6,000 > 5,000, seen across instances
    expect(await two.reserve(2_000)).not.toBeNull(); // the refused 3,000 was given back, so 3,000 + 2,000 fits
    await a!.settle(500); // real cost was lower: 3,000 -> 500
    expect(await one.reserve(2_400)).not.toBeNull(); // 500 + 2,000 + 2,400 = 4,900
    expect(await one.reserve(200)).toBeNull(); // 5,100 > 5,000
    const down = createSqlSpendGuard({ query: async () => Promise.reject(new Error("db down")) }, 1_000_000);
    expect(await down.reserve(1)).toBeNull();
  });
});
