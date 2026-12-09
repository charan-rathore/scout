/**
 * Agnost AI analytics for Scout's spoken-instruction turns (POST /v1/investigations and /v1/investigations/:id/revise).
 * Scout calls its model providers over plain fetch, so there is no supported OpenTelemetry route; this uses the Agnost TypeScript
 * conversation SDK (`agnostai`) and wraps the real turn.
 *
 * Off unless AGNOST_PROJECT_ID is set. Even then it exports only for workspaces whose `x-scout-project` starts with
 * AGNOST_EXPORT_PREFIX (default "agnost-test-"), so no customer, judge or MiQ workspace is ever sent while redaction and
 * retention are undecided. Never throws into a request.
 */
import type { FastifyInstance } from "fastify";

export interface AgnostTurn {
  userId: string;
  conversationId: string;
  agentName: string;
  input: string;
  output: string;
  success: boolean;
  properties: Record<string, string | number | boolean>;
}
export interface AgnostSink {
  record(turn: AgnostTurn): void;
}
export interface AgnostOptions {
  env?: Record<string, string | undefined>;
  sink?: AgnostSink;
}

export const DEFAULT_EXPORT_PREFIX = "agnost-test-";
const MAX_TEXT = 2000;
const clip = (s: string) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}…` : s);

/** The workspace is allowed only when its id starts with the test prefix (and the prefix is not empty). */
export const exportAllowed = (projectId: string | undefined, prefix: string) => Boolean(prefix) && typeof projectId === "string" && projectId.startsWith(prefix);

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

/** One line of what Scout answered: the weekly move's spoken line, an export, the investigation title, or the error message. */
export function describeOutput(status: number, json: unknown): string {
  const j = obj(json);
  if (status >= 400) return clip(str(obj(j.error).message) ?? `error ${status}`);
  const move = obj(j.move);
  if (str(move.spoken)) return clip(String(move.spoken));
  if (j.export) return "Export ready.";
  const inv = obj(j.investigation);
  const title = str(inv.title);
  const rev = obj(j.revision).number;
  return clip(title ? `${title}${typeof rev === "number" ? ` (revision ${rev})` : ""}` : `ok ${status}`);
}

function sdkSink(env: Record<string, string | undefined>): AgnostSink | undefined {
  const id = env.AGNOST_PROJECT_ID;
  if (!id) return undefined;
  let client: Promise<typeof import("agnostai") | undefined> | undefined;
  const load = () =>
    (client ??= import("agnostai").then((m) => (m.init(id, { endpoint: env.AGNOST_ENDPOINT || "https://api.agnost.ai" }) ? m : undefined), () => undefined));
  return {
    record(t) {
      void load().then((m) => {
        const i = m?.begin({ userId: t.userId, conversationId: t.conversationId, agentName: t.agentName, input: t.input, properties: t.properties });
        i?.end(t.output, t.success);
      });
    },
  };
}

export function registerAgnost(app: FastifyInstance, opts: AgnostOptions = {}) {
  const env = opts.env ?? process.env;
  const sink = opts.sink ?? sdkSink(env);
  if (!sink) return false;
  const prefix = env.AGNOST_EXPORT_PREFIX ?? DEFAULT_EXPORT_PREFIX;
  const inputs = new WeakMap<object, { text: string; kind: "create" | "revise"; sessionFromUrl?: string }>();

  app.addHook("preHandler", async (req) => {
    try {
      const url = req.routeOptions.url;
      if (req.method !== "POST" || !url) return;
      const kind = url === "/v1/investigations" ? "create" : url === "/v1/investigations/:id/revise" ? "revise" : undefined;
      if (!kind) return;
      const project = str(req.headers["x-scout-project"]);
      if (!exportAllowed(project, prefix)) return;
      const text = str(obj(req.body).text);
      if (text) inputs.set(req, { text, kind, sessionFromUrl: str(obj(req.params).id) });
    } catch { /* telemetry never breaks a request */ }
  });

  app.addHook("onSend", async (req, reply, payload) => {
    try {
      const seen = inputs.get(req);
      if (!seen) return payload;
      inputs.delete(req);
      let json: unknown;
      try { json = typeof payload === "string" ? JSON.parse(payload) : undefined; } catch { json = undefined; }
      const status = reply.statusCode;
      const invId = str(obj(obj(json).investigation).id) ?? seen.sessionFromUrl;
      const project = String(req.headers["x-scout-project"]);
      sink.record({
        userId: project,
        // One conversation per investigation, so a revise lands in the same conversation as the instruction that opened it.
        conversationId: invId ? `scout-inv-${invId}` : `scout-${project}-${req.id}`,
        agentName: seen.kind === "create" ? "scout-instruction" : "scout-revise",
        input: clip(seen.text),
        output: describeOutput(status, json),
        success: status < 400,
        properties: { route: req.routeOptions.url ?? "", status, kind: seen.kind },
      });
    } catch { /* telemetry never breaks a request */ }
    return payload;
  });
  return true;
}
