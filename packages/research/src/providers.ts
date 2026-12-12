import type { Evidence, ExecutionMode, Scope, TaskKind } from "@scout/contracts";
import { normaliseAds, normaliseDiscussions, normalisePrices, normaliseTrends } from "./normalize.js";

export interface ProviderCallResult {
  evidence: Evidence[];
  externalCalls: number;
  costMicroUsd: number;
  /** False when the provider did not say what the call cost. The reservation must then be kept, not settled to zero. */
  costKnown?: boolean;
}

/** A research provider turns one task + scope into evidence. It never touches state. */
export interface ResearchProvider {
  readonly name: string;
  readonly mode: ExecutionMode;
  run(kind: TaskKind, scope: Scope, signal: AbortSignal): Promise<ProviderCallResult>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** Query wording per task. Kept here, in one place, so evals can measure it. */
export function queriesFor(kind: TaskKind, scope: Scope): string {
  const angle = scope.topics[0] ?? "";
  if (kind === "comparable_ads") return `${scope.category} ${angle}`.trim();
  if (kind === "consumer_discussions") {
    const market = scope.market.toUpperCase();
    const region = new Intl.DisplayNames(["en"], { type: "region", fallback: "code" }).of(market) ?? market;
    return `${scope.category} ${angle} ${region.toLowerCase()}`.replace(/\s+/g, " ").trim();
  }
  // A product word on its own ("mithai", "block print") brought back real demand in the paid test; adding the angle narrowed it to nothing.
  if (kind === "search_trends") return scope.category.toLowerCase().replace(/\s+/g, " ").trim();
  return `${scope.category} ${angle}`.trim();
}

/** The window Google Trends measures rising queries over. Three months catches a festival coming up without last year's. */
export const TRENDS_WINDOW = "today 3-m";

type NormaliseCtx = Parameters<typeof normaliseAds>[1];

/** The normaliser for a task's provider body. Search trends also need the seed, region and exclusions the request was built from. */
export function normalise(kind: TaskKind, body: unknown, ctx: NormaliseCtx, scope: Scope): Evidence[] {
  if (kind === "comparable_ads") return normaliseAds(body, ctx, scope.topics);
  if (kind === "consumer_discussions") return normaliseDiscussions(body, ctx, scope.topics);
  if (kind === "price_check") return normalisePrices(body, ctx, scope.topics);
  return normaliseTrends(body, ctx, scope.topics, { seed: queriesFor(kind, scope), geo: scope.market, exclude: scope.exclude, date: TRENDS_WINDOW });
}

/**
 * Treg catalog endpoints Scout uses. IDs come from the open-source catalog
 * (github.com/superdesigndev/treg, src/treg/catalog) and are overridable by env,
 * because the catalog changes. Verify with `treg catalog get <id>` before demo day.
 */
export const TREG_ENDPOINTS = {
  comparable_ads: process.env.TREG_ADS_ENDPOINT || "anyapi.facebook.ads_search",
  consumer_discussions: process.env.TREG_DISCUSSIONS_ENDPOINT || "scrapecreators.reddit.search.posts",
  price_check: process.env.TREG_PRICES_ENDPOINT || "crawl4ai.amazon.search.products",
  search_trends: process.env.TREG_TRENDS_ENDPOINT || "serpapi.x.google-trends",
} as const;

/** The exact HTTP request Scout sends to Treg for a task. Shared by the provider and the fixture-capture script. */
export function tregRequest(kind: TaskKind, scope: Scope): { endpoint: string; method: "GET" | "POST"; query?: Record<string, string>; body?: unknown } {
  const endpoint = TREG_ENDPOINTS[kind];
  const q = queriesFor(kind, scope);
  if (kind === "comparable_ads") return { endpoint, method: "POST", body: { query: q, country: scope.market, adType: "all" } };
  if (kind === "consumer_discussions") return { endpoint, method: "GET", query: { query: q, sort: "relevance", timeframe: "year" } };
  // Country level, never a city: below a state, Google Trends has too little volume and returns zeros (paid test, 2026-12-13).
  if (kind === "search_trends") return { endpoint, method: "GET", query: { engine: "google_trends", q, data_type: "RELATED_QUERIES", geo: scope.market.toUpperCase(), date: TRENDS_WINDOW } };
  return { endpoint, method: "POST", body: { keywords: q, country: scope.market.toLowerCase(), limit: 20 } };
}

export interface TregOptions {
  token: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

/**
 * Live research through Treg (`/call/<endpoint id>`, header X-Treg-Token).
 * Cost is read from X-Treg-Cost-Micro, provenance from X-Treg-Call-Id.
 */
export class TregProvider implements ResearchProvider {
  readonly name = "treg";
  readonly mode = "live" as const;
  private base: string;
  private f: typeof fetch;
  private now: () => Date;

  constructor(private opts: TregOptions) {
    this.base = (opts.baseUrl ?? "https://treg.to").replace(/\/$/, "");
    this.f = opts.fetchImpl ?? fetch;
    this.now = opts.now ?? (() => new Date());
  }

  private async call(endpoint: string, init: { method: "GET" | "POST"; query?: Record<string, string>; body?: unknown }, signal: AbortSignal) {
    const qs = init.query ? `?${new URLSearchParams(init.query)}` : "";
    const res = await this.f(`${this.base}/call/${endpoint}${qs}`, {
      method: init.method,
      headers: {
        "X-Treg-Token": this.opts.token,
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal,
    });
    // A missing or non-numeric header is an unknown price, not a free call: the spend guard keeps its reservation for it.
    const costHeader = res.headers.get("x-treg-cost-micro");
    const cost = costHeader === null ? undefined : Number(costHeader);
    const known = cost !== undefined && Number.isFinite(cost) ? cost : undefined;
    const callId = res.headers.get("x-treg-call-id") ?? undefined;
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      throw new ProviderError(`Treg ${endpoint} → ${res.status} ${detail}`, res.status >= 500 || res.status === 429, res.status);
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      // A CDN interstitial or a truncated body is not something the owner can act on, and its parse error must not reach them.
      throw new ProviderError("Treg sent a response Scout could not read. Try again in a moment.", true, 502);
    }
    return { body, cost: known, callId };
  }

  async run(kind: TaskKind, scope: Scope, signal: AbortSignal): Promise<ProviderCallResult> {
    const req = tregRequest(kind, scope);
    const r = await this.call(req.endpoint, req, signal);
    const ctx = { provider: "treg", endpoint: req.endpoint, callId: r.callId, mode: "live" as const, retrievedAt: this.now().toISOString() };
    return { evidence: normalise(kind, r.body, ctx, scope).slice(0, 12), externalCalls: 1, costMicroUsd: r.cost ?? 0, ...(r.cost === undefined ? { costKnown: false } : {}) };
  }

  /** Raw body, for recording replay fixtures. */
  async raw(kind: TaskKind, scope: Scope, signal: AbortSignal) {
    const req = tregRequest(kind, scope);
    return this.call(req.endpoint, req, signal);
  }
}

/** A recorded provider body for one task, captured from a real call or written by hand. */
export interface ReplayFixture {
  /** "captured" = recorded from a live Treg call; "synthetic" = hand-written demo data. */
  origin: "captured" | "synthetic";
  capturedAt: string;
  note: string;
  tasks: Partial<Record<TaskKind, unknown>>;
}

/**
 * Replay mode: same contracts, same Rewind, recorded data. Every evidence card it
 * produces carries mode "replay", and the UI labels it. Never presented as live.
 */
export class ReplayProvider implements ResearchProvider {
  readonly name: string;
  readonly mode = "replay" as const;
  calls = 0;

  constructor(
    private fixture: ReplayFixture,
    private opts: { latencyMs?: number; now?: () => Date } = {},
  ) {
    this.name = `replay:${fixture.origin}`;
  }

  async run(kind: TaskKind, scope: Scope, signal: AbortSignal): Promise<ProviderCallResult> {
    this.calls++;
    const wait = this.opts.latencyMs ?? 0;
    if (wait) {
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, wait);
        signal.addEventListener("abort", () => (clearTimeout(t), reject(new ProviderError("aborted", false))), { once: true });
      });
    }
    const body = this.fixture.tasks[kind];
    if (body === undefined) throw new ProviderError(`No recorded data for ${kind}`, false);
    const ctx = {
      provider: this.name,
      endpoint: TREG_ENDPOINTS[kind],
      mode: "replay" as const,
      retrievedAt: this.fixture.capturedAt,
    };
    return { evidence: normalise(kind, body, ctx, scope), externalCalls: 1, costMicroUsd: 0 };
  }
}
