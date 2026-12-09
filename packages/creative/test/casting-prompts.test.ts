import { describe, expect, it } from "vitest";
import { CASTING_LINE, geminiImageProvider, shotPrompt } from "@scout/creative";

describe("every picture and video request carries the Indian casting rule", () => {
  it("the still-image prompt", async () => {
    let sent = "";
    const fetchStub = (async (_url: unknown, init: { body: string }) => {
      sent = JSON.parse(init.body).contents[0].parts[0].text;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: Buffer.from("x").toString("base64") } }] } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    await geminiImageProvider("key", fetchStub).generate("A cafe owner pours filter coffee", new AbortController().signal);
    expect(sent).toContain(CASTING_LINE);
    expect(sent).toContain("wheatish to deep brown");
    expect(sent).toContain("A cafe owner pours filter coffee");
    expect(sent).not.toMatch(/neutral depiction/);
  });

  it("the video prompt, on every beat", () => {
    for (const beat of ["hook", "problem", "product", "proof", "offer", "cta"] as const) {
      expect(shotPrompt({ n: 2, beat, visual: "v", seconds: 3 })).toContain(CASTING_LINE);
    }
  });

  it("the rule never asks for lighter skin itself", async () => {
    const { castingProblems } = await import("@scout/creative");
    expect(castingProblems(CASTING_LINE)).toEqual([]);
  });
});
