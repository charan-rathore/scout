import { describe, expect, it, vi } from "vitest";
import { createAi, type SarvamLike } from "../src/ai/index.js";
import { openAiIntentModel } from "../src/ai/openai-intent.js";

const op = { operation: "clarify", reason: "missing_category", question: "What do you sell?", options: [] };
const completed = (value: unknown) => Response.json({
  status: "completed",
  output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] }],
});
const sarvam = (reply: unknown) => {
  const completions = vi.fn(async () => ({ choices: [{ message: { content: JSON.stringify(reply) } }] }));
  return { completions, sdk: { chat: { completions } } as unknown as SarvamLike };
};

describe("OpenAI intent understanding", () => {
  it("asks Sol with low reasoning and returns its proposal", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(completed(op));
    expect(await openAiIntentModel("test-key", send).propose("ads dikhao", {})).toEqual(op);
    const body = JSON.parse(String(send.mock.calls[0]?.[1]?.body));
    expect(body).toMatchObject({ model: "gpt-6.2-sol", reasoning: { effort: "low" }, store: false });
    expect(JSON.parse(body.input[1].content)).toEqual({ utterance: "ads dikhao", current: null, capture: null, business: null });
  });

  it("shows the model the owner's business, and tells it another brand's ad is the inspiration, not the subject", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(completed(op));
    const business = { name: "Ajanta Sweets", category: "sweet shop", city: "Bareilly" };
    await openAiIntentModel("test-key", send).propose("Cadbury jaisi Diwali reel banao", { business });
    const body = JSON.parse(String(send.mock.calls[0]?.[1]?.body));
    expect(JSON.parse(body.input[1].content).business).toEqual(business);
    expect(body.input[0].content).toMatch(/that brand is NOT the subject/);
    expect(body.input[0].content).toMatch(/plain English search words/);
  });

  it("goes ahead of Sarvam, and hands over to it when OpenAI fails", async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(completed(op))
      .mockResolvedValueOnce(new Response("no", { status: 500 }));
    const backup = sarvam({ ...op, question: "Sarvam asks" });
    const model = createAi({ sarvam: backup.sdk, intent: openAiIntentModel("test-key", send) }).intentModel()!;
    expect(await model.propose("ads dikhao", {})).toEqual(op);
    expect(backup.completions).not.toHaveBeenCalled();
    expect(await model.propose("ads dikhao", {})).toMatchObject({ question: "Sarvam asks" });
  });

  it("works with an OpenAI key and no Sarvam key", async () => {
    const ai = createAi({ intent: openAiIntentModel("test-key", vi.fn<typeof fetch>().mockResolvedValue(completed(op))) });
    expect(await ai.capabilities()).toMatchObject({ transcribe: "off", speak: "off", understand: "direct" });
    expect(await ai.intentModel()!.propose("ads dikhao", {})).toEqual(op);
  });
});
