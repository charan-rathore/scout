import { describe, expect, it } from "vitest";
import { createAi, openrouterProviders, type BrainTrace } from "../src/ai/index.js";

const profileInput = { url: "https://example.in/", text: "Ajanta Sweets, Bareilly. Kaju katli, soan papdi." };

function fakeOpenRouter(reply: unknown, status = 200) {
  const calls: { headers: Headers; body: Record<string, unknown> }[] = [];
  const send: typeof fetch = async (url, init) => {
    expect(String(url)).toBe("https://openrouter.ai/api/v1/chat/completions");
    calls.push({ headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
    if (status !== 200) return new Response("no", { status });
    return Response.json({ id: "gen-123", model: "some/model", usage: { prompt_tokens: 50, completion_tokens: 20, cost: 0.0004 },
      choices: [{ message: { content: JSON.stringify(reply) } }] });
  };
  return { calls, send };
}

describe("OpenRouter as Scout's brain", () => {
  it("runs a JSON task with the key on the server, attributes the call to Scout and reports a trace", async () => {
    const traces: BrainTrace[] = [];
    const or = fakeOpenRouter({ name: "Ajanta Sweets" });
    const ai = createAi({ brain: openrouterProviders({ apiKey: "sk-or-test", fetch: or.send, onTrace: (t) => traces.push(t) }) });
    const r = await ai.structured("business_profile", profileInput);
    expect(r).toEqual({ value: { name: "Ajanta Sweets" }, tier: "direct" });
    expect(or.calls[0]!.headers.get("authorization")).toBe("Bearer sk-or-test");
    expect(or.calls[0]!.headers.get("x-title")).toBe("Scout · business_profile");
    expect(or.calls[0]!.body.model).toBe("openrouter/auto");
    expect(or.calls[0]!.body.trace).toMatchObject({ trace_name: "scout.business_profile" });
    expect(traces[0]).toMatchObject({ task: "business_profile", generationId: "gen-123", costUsd: 0.0004, ok: true });
  });

  it("falls back to the next tier when OpenRouter fails, and says so in the trace", async () => {
    const traces: BrainTrace[] = [];
    const or = fakeOpenRouter(null, 402);
    const ai = createAi({ brain: openrouterProviders({ apiKey: "k", fetch: or.send, onTrace: (t) => traces.push(t) }) });
    expect(await ai.structured("business_profile", profileInput)).toBeNull(); // no other tier configured here
    expect(traces[0]).toMatchObject({ ok: false });
  });

  it("understands an utterance through the brain first", async () => {
    const or = fakeOpenRouter({ operation: "weekly_move" });
    const ai = createAi({ brain: openrouterProviders({ apiKey: "k", model: "pinned/model", fetch: or.send }) });
    const model = ai.intentModel();
    expect(model).toBeDefined();
    expect(await model!.propose("is hafte kya chalega", {} as never)).toEqual({ operation: "weekly_move" });
    expect(or.calls[0]!.body.model).toBe("pinned/model");
  });
});
