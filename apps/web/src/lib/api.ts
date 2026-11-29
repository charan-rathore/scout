import type { ApiError, Capture, InvestigationView, ScoutEvent } from "@scout/contracts";

const BASE = (import.meta.env.VITE_SCOUT_API as string | undefined) ?? "";

function project(): string {
  try {
    return localStorage.getItem("scout.project") ?? "demo";
  } catch {
    return "demo";
  }
}

export class ScoutApiError extends Error {
  constructor(
    public status: number,
    public code: ApiError["error"]["code"],
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { "x-scout-project": project(), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ScoutApiError(0, "provider_unavailable", "Can't reach the Scout API. Start it with `pnpm dev:api`, then try again.");
  }
  const json = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) {
    const err = (json as ApiError).error ?? { code: "internal", message: `HTTP ${res.status}` };
    throw new ScoutApiError(res.status, err.code, err.message, err.details);
  }
  return json as T;
}

export const key = () => `k_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;

export interface Health {
  ok: boolean;
  mode: "live" | "replay";
  provider: string;
  store: string;
  googleDocs: boolean;
  limits: { maxCalls: number; maxCostMicroUsd: number; taskTimeoutMs: number };
}

export interface ExportResult {
  format: "markdown" | "obsidian" | "google_docs";
  url?: string;
  fallbackFrom?: string;
  reason?: string;
  files: Array<{ path: string; content: string }>;
}

export const api = {
  health: () => call<Health>("GET", "/v1/health"),
  list: () => call<{ investigations: Array<{ id: string; title: string; activeRevision: number; updatedAt: string }> }>("GET", "/v1/investigations"),
  capture: (c: { url?: string; title?: string; selectedText?: string; playbackSeconds?: number; interval?: [number, number]; source: "web" | "sample" }) =>
    call<Capture>("POST", "/v1/captures", c),
  create: (text: string, captureId?: string, maxCalls?: number) =>
    call<InvestigationView>("POST", "/v1/investigations", { text, captureId, idempotencyKey: key(), budget: maxCalls ? { maxCalls } : undefined }),
  get: (id: string, revision?: number, signal?: AbortSignal) =>
    call<InvestigationView>("GET", `/v1/investigations/${id}${revision ? `?revision=${revision}` : ""}`, undefined, signal),
  revise: (id: string, text: string, baseRevision: number, captureId?: string, maxCalls?: number) =>
    call<InvestigationView | { export: ExportResult }>("POST", `/v1/investigations/${id}/revise`, {
      text,
      baseRevision,
      captureId,
      idempotencyKey: key(),
      budget: maxCalls ? { maxCalls } : undefined,
    }),
  restore: (id: string, baseRevision: number, targetRevision: number) =>
    call<InvestigationView>("POST", `/v1/investigations/${id}/restore`, { baseRevision, targetRevision, idempotencyKey: key() }),
  exportBrief: (id: string, revision: number, format: ExportResult["format"]) =>
    call<{ export: ExportResult }>("POST", `/v1/investigations/${id}/export`, { revision, format }),
  cancel: (runId: string) => call<unknown>("POST", `/v1/runs/${runId}/cancel`),
};

/**
 * Server-sent events over fetch (so we can send the project header).
 * Events are hints: the caller refetches authoritative state on each one and on reconnect.
 */
export function subscribe(id: string, onEvent: (e: ScoutEvent) => void): () => void {
  const ac = new AbortController();
  (async () => {
    try {
      const res = await fetch(`${BASE}/v1/investigations/${id}/events`, { headers: { "x-scout-project": project() }, signal: ac.signal });
      if (!res.body) return;
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const data = chunk.split("\n").find((l) => l.startsWith("data: "));
          if (data) onEvent(JSON.parse(data.slice(6)) as ScoutEvent);
        }
      }
    } catch {
      /* closed or offline: polling in the caller covers it */
    }
  })();
  return () => ac.abort();
}
