import type { Evidence, Run, RunStats, Scope, ScoutEvent, TaskDecision, TaskKind } from "@scout/contracts";
import { responseTtlMs } from "./cache-policy.js";
import { RewindError, type Rewind } from "@scout/rewind";
import { ProviderError, type ProviderCallResult, type ResearchProvider } from "./providers.js";

export interface Budget {
  /** Max external provider calls for one run (retries count). */
  maxCalls: number;
  /** Max spend for one run, micro-USD (1 USD = 1e6). */
  maxCostMicroUsd: number;
  /** Per-attempt timeout. */
  taskTimeoutMs: number;
  /** Extra attempts for retryable failures (429/5xx/timeouts). */
  retries: number;
}

export const DEFAULT_BUDGET: Budget = { maxCalls: 8, maxCostMicroUsd: 50_000, taskTimeoutMs: 20_000, retries: 1 };

/** Provider response cache. May be sync (memory) or async (Postgres). Keys include provider + task cache key + project. */
export interface ResponseCache {
  get(key: string): ProviderCallResult | undefined | Promise<ProviderCallResult | undefined>;
  set(key: string, value: ProviderCallResult, kind?: TaskKind): void | Promise<void>;
}

/** In-process TTL cache keyed by provider + task cache key + project. */
export class MemoryResponseCache implements ResponseCache {
  private m = new Map<string, { v: ProviderCallResult; exp: number }>();
  constructor(private ttlMs?: number) {}
  get(key: string) {
    const hit = this.m.get(key);
    if (!hit) return undefined;
    if (hit.exp <= Date.now()) return void this.m.delete(key);
    return hit.v;
  }
  set(key: string, v: ProviderCallResult, kind?: TaskKind) {
    this.m.set(key, { v, exp: Date.now() + (this.ttlMs ?? responseTtlMs(kind)) });
  }
}

export interface ExecuteInput {
  rewind: Rewind;
  provider: ResearchProvider;
  projectId: string;
  run: Run;
  scope: Scope;
  plan: TaskDecision[];
  budget?: Budget;
  cache?: ResponseCache;
  emit?: (e: ScoutEvent) => void;
  signal?: AbortSignal;
}

/**
 * Bounded executor. Runs only the tasks the plan marks "run", concurrently,
 * under a call/cost budget, with timeouts and bounded retries. Publishes results
 * through Rewind (which refuses results for cancelled runs).
 */
export async function executePlan(input: ExecuteInput): Promise<Run> {
  const budget = input.budget ?? DEFAULT_BUDGET;
  const { rewind, provider, run, scope } = input;
  const started = Date.now();
  // A provider attempt belongs to this run's cancellation and budget.
  const inflight = new Map<string, Promise<ProviderCallResult>>();
  let seq = 0;
  const stats: RunStats = {
    externalCalls: 0,
    cacheHits: 0,
    reusedEvidence: 0,
    costMicroUsd: 0,
    failures: 0,
    durationMs: 0,
    maxCalls: budget.maxCalls,
    maxCostMicroUsd: budget.maxCostMicroUsd,
  };
  const errors: Run["errors"] = [];
  const emit = (type: ScoutEvent["type"], payload: unknown) =>
    input.emit?.({
      type,
      payload,
      runId: run.id,
      investigationId: run.investigationId,
      revision: run.revisionNumber,
      sequence: seq++,
      at: new Date().toISOString(),
    } as ScoutEvent);

  emit("run.started", { plan: input.plan });
  const cancelled = () => input.signal?.aborted === true;

  const attempt = async (kind: TaskKind, cacheKey: string): Promise<ProviderCallResult> => {
    const key = `${provider.name}|${cacheKey}|${input.projectId}`;
    try {
      const cached = await input.cache?.get(key);
      if (cached) {
        stats.cacheHits++;
        return cached;
      }
    } catch {
      // Work can still proceed within its provider budget when the cache is unavailable.
    }
    const existing = inflight.get(key);
    if (existing) {
      stats.cacheHits++;
      return existing;
    }
    const p = (async () => {
      let last: unknown;
      for (let i = 0; i <= budget.retries; i++) {
        if (stats.externalCalls >= budget.maxCalls) throw new ProviderError("Call budget reached for this run.", false);
        if (stats.costMicroUsd >= budget.maxCostMicroUsd) throw new ProviderError("Cost budget reached for this run.", false);
        if (cancelled()) throw new ProviderError("Run cancelled.", false);
        const ac = new AbortController();
        const onAbort = () => ac.abort();
        input.signal?.addEventListener("abort", onAbort, { once: true });
        const timer = setTimeout(() => ac.abort(), budget.taskTimeoutMs);
        stats.externalCalls++;
        try {
          const r = await provider.run(kind, scope, ac.signal);
          stats.costMicroUsd += r.costMicroUsd;
          try {
            await input.cache?.set(key, r, kind);
          } catch {
            // The paid result is usable. A cache write failure must not trigger another provider call.
          }
          return r;
        } catch (e) {
          last = ac.signal.aborted && !cancelled() ? new ProviderError(`Timed out after ${budget.taskTimeoutMs} ms`, true) : e;
          const retryable = last instanceof ProviderError ? last.retryable : true;
          if (!retryable || i === budget.retries) break;
          await new Promise((r) => setTimeout(r, 250 * 2 ** i));
        } finally {
          clearTimeout(timer);
          input.signal?.removeEventListener("abort", onAbort);
        }
      }
      throw last instanceof Error ? last : new Error(String(last));
    })();
    inflight.set(key, p);
    try {
      return await p;
    } finally {
      inflight.delete(key);
    }
  };

  const toRun = input.plan.filter((d) => d.action === "run");
  stats.reusedEvidence = input.plan.filter((d) => d.action !== "run").length;

  await Promise.all(
    toRun.map(async (d) => {
      emit("task.started", { kind: d.kind });
      try {
        const r = await attempt(d.kind, d.cacheKey);
        let stored: Evidence[] = [];
        try {
          stored = await rewind.publishTaskResult(input.projectId, run.id, { kind: d.kind, cacheKey: d.cacheKey, ok: true, evidence: r.evidence });
        } catch (e) {
          // Only a terminal run is an intentional discard; persistence failures are task failures.
          if (e instanceof RewindError && e.code === "run_closed") {
            emit("task.finished", { kind: d.kind, ok: false, count: 0, message: e.message });
            return;
          }
          // The provider already returned. Do not retry it or expose database error details.
          throw new Error("Research results could not be saved. Try again.");
        }
        for (const ev of stored) emit("evidence.discovered", { evidenceId: ev.id, kind: d.kind, applicability: "active" });
        emit("task.finished", { kind: d.kind, ok: true, count: stored.length });
      } catch (e) {
        stats.failures++;
        const message = (e as Error).message;
        errors.push({ task: d.kind, message });
        await rewind
          .publishTaskResult(input.projectId, run.id, { kind: d.kind, cacheKey: d.cacheKey, ok: false, evidence: [], message })
          .catch(() => undefined);
        emit("task.finished", { kind: d.kind, ok: false, count: 0, message });
      }
    }),
  );

  stats.durationMs = Date.now() - started;
  const status: Run["status"] = cancelled()
    ? "cancelled"
    : stats.failures === 0
      ? "completed"
      : stats.failures < toRun.length
        ? "partial"
        : toRun.length === 0
          ? "completed"
          : "failed";
  const finished = await rewind.finishRun(run.id, status, stats, errors);
  emit("run.finished", { status: finished.status, stats });
  return finished;
}
