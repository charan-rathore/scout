import type { CompileContext, IntentModel } from "@scout/compiler";
import { extractJson, INTENT_SYSTEM_PROMPT } from "./sarvam.js";
import { STRUCTURED_TASKS, checkStructuredInput, type StructuredModel } from "./structured.js";
import type { AiProviders } from "./types.js";

export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
/** OpenRouter's own router picks a strong model per request; set OPENROUTER_MODEL to pin one (e.g. a Claude or Gemini id). */
export const OPENROUTER_DEFAULT_MODEL = "openrouter/auto";

/** One OpenRouter call, as it shows in the owner's OpenRouter activity log (and any trace destination set up there). */
export interface BrainTrace {
  task: string;
  generationId?: string;
  model?: string;
  promptTokens?: number;
  completionTokens?: number;
  costUsd?: number;
  ms: number;
  ok: boolean;
}

export interface OpenRouterOptions {
  apiKey: string;
  model?: string;
  /** Sent as HTTP-Referer, so OpenRouter attributes calls to the Scout app. */
  appUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  onTrace?: (t: BrainTrace) => void;
}

const Usage = (u: unknown) => (u && typeof u === "object" ? (u as { prompt_tokens?: number; completion_tokens?: number; cost?: number }) : {});

/**
 * Scout's "brain" through OpenRouter: the JSON tasks (storyboard, business profile, interview notes) and understanding
 * what the owner said. Speech stays on Sarvam. The key is read from the server's environment (Vercel's encrypted
 * environment variables are the vault); it never reaches the browser.
 */
export function openrouterProviders(o: OpenRouterOptions): AiProviders {
  const send = o.fetch ?? fetch;
  const model = o.model || OPENROUTER_DEFAULT_MODEL;
  async function complete(task: string, system: string, user: string, maxTokens: number, temperature = 0): Promise<string> {
    const started = Date.now();
    let trace: BrainTrace = { task, ms: 0, ok: false };
    try {
      const res = await send(OPENROUTER_URL, {
        method: "POST",
        signal: AbortSignal.timeout(o.timeoutMs ?? 45_000),
        headers: {
          Authorization: `Bearer ${o.apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": o.appUrl ?? "https://scout-cloud.vercel.app",
          "X-Title": `Scout · ${task}`,
        },
        body: JSON.stringify({
          model, temperature, max_tokens: maxTokens,
          response_format: { type: "json_object" },
          usage: { include: true },
          // Passed through to OpenRouter Broadcast destinations (Langfuse, Grafana, ...) set up in the owner's account.
          trace: { trace_name: `scout.${task}`, generation_name: task, app: "scout" },
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
        }),
      });
      if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
      const body = (await res.json()) as { id?: string; model?: string; usage?: unknown; choices?: { message?: { content?: string } }[] };
      const u = Usage(body.usage);
      trace = { task, generationId: body.id, model: body.model, promptTokens: u.prompt_tokens, completionTokens: u.completion_tokens,
        costUsd: u.cost, ms: 0, ok: true };
      return body.choices?.[0]?.message?.content ?? "";
    } finally {
      o.onTrace?.({ ...trace, ms: Date.now() - started });
    }
  }
  const structured: StructuredModel = {
    name: `openrouter:${model}`,
    async run(task, input) {
      const problem = checkStructuredInput(task, input);
      if (problem) throw new Error(problem);
      const spec = STRUCTURED_TASKS[task];
      return extractJson(await complete(task, spec.system, JSON.stringify(input), spec.maxTokens, spec.temperature));
    },
  };
  const understand: IntentModel = {
    name: `openrouter:${model}`,
    async propose(text: string, ctx: CompileContext) {
      const user = JSON.stringify({
        utterance: text,
        current: ctx.current ? { revision: ctx.current.revision, scope: ctx.current.scope } : null,
        capture: ctx.capture ? { title: ctx.capture.title, selectedText: ctx.capture.selectedText } : null,
      });
      return extractJson(await complete("understand", INTENT_SYSTEM_PROMPT, user, 700));
    },
  };
  return { name: "openrouter", structured, understand };
}
