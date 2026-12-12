import type { CompileContext, IntentModel } from "@scout/compiler";
import type { AiLang, AiProviders, Capabilities, Speech, Transcript } from "./types.js";
import type { StructuredModel } from "./structured.js";

export class GatewayError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Client for a hosted Scout API running with keys (the "Scout cloud"). Same /v1/ai/* routes as a local API. */
export function gatewayProviders(baseUrl: string, f: typeof fetch = fetch, timeoutMs = 25_000): AiProviders & { capabilities(): Promise<Capabilities | null> } {
  const base = baseUrl.replace(/\/+$/, "");
  const call = async (path: string, init: RequestInit) => {
    const res = await f(`${base}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new GatewayError(res.status, `gateway ${path} -> ${res.status}`);
    return res;
  };
  const understand: IntentModel = {
    name: "scout-cloud:understand",
    async propose(text: string, ctx: CompileContext) {
      const res = await call("/v1/ai/understand", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, ctx }) });
      return ((await res.json()) as { proposal: unknown }).proposal;
    },
  };
  const structured: StructuredModel = {
    name: "scout-cloud:structured",
    async run(task, input) {
      const res = await call("/v1/ai/structure", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ task, input }) });
      return ((await res.json()) as { result: unknown }).result;
    },
  };
  return {
    name: "scout-cloud",
    structured,
    async transcribe(audio, mime, lang, script): Promise<Transcript> {
      const res = await call(`/v1/ai/transcribe?lang=${encodeURIComponent(lang)}${script ? `&script=${script}` : ""}`, { method: "POST", headers: { "content-type": mime || "audio/webm" }, body: audio });
      const j = (await res.json()) as Transcript;
      return { ...j, provider: `scout-cloud/${j.provider}` };
    },
    async speak(text, lang: AiLang, voice): Promise<Speech> {
      let res: Response;
      try {
        res = await call("/v1/ai/speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, lang, voice }) });
      } catch (err) {
        if (err instanceof GatewayError && err.status === 400 && voice && voice !== "scout" && voice !== "narrator") {
          res = await call("/v1/ai/speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, lang, voice: "scout" }) });
        } else {
          throw err;
        }
      }
      return { audio: new Uint8Array(await res.arrayBuffer()), mime: res.headers.get("content-type") ?? "audio/mpeg", provider: `scout-cloud/${res.headers.get("x-ai-provider") ?? "tts"}` };
    },
    understand,
    async capabilities() {
      try {
        const res = await call("/v1/ai/capabilities", { method: "GET" });
        return (await res.json()) as Capabilities;
      } catch {
        return null;
      }
    },
  };
}
