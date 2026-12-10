import type { CompileContext, IntentModel } from "@scout/compiler";
import { z } from "zod";
import { INTENT_SYSTEM_PROMPT, extractJson } from "./sarvam.js";

const MODEL = "gpt-6.2-sol";
// The owner is waiting mid-conversation, so reasoning stays low and a slow call gives way to the next model.
const TIMEOUT_MS = 8_000;

const responseSchema = z.object({
  status: z.literal("completed"),
  output: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  })),
});

/** Turns one spoken instruction into a ResearchOp proposal with OpenAI. The compiler's rules still verify it. */
export function openAiIntentModel(apiKey: string, send: typeof fetch = fetch): IntentModel {
  return {
    name: `openai:${MODEL}`,
    async propose(text: string, ctx: CompileContext) {
      const response = await send("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: MODEL,
          reasoning: { effort: "low" },
          store: false,
          max_output_tokens: 2_000,
          input: [
            { role: "developer", content: INTENT_SYSTEM_PROMPT },
            {
              role: "user",
              content: JSON.stringify({
                utterance: text,
                current: ctx.current ? { revision: ctx.current.revision, scope: ctx.current.scope } : null,
                capture: ctx.capture ? { title: ctx.capture.title, selectedText: ctx.capture.selectedText } : null,
              }),
            },
          ],
          text: { format: { type: "json_object" } },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`OpenAI intent parsing returned HTTP ${response.status}.`);
      const result = responseSchema.parse(await response.json());
      const output = result.output.flatMap((item) => item.content ?? []).filter((item) => item.type === "output_text").map((item) => item.text).join("");
      return extractJson(output);
    },
  };
}
