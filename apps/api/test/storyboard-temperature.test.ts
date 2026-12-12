import { describe, expect, it, vi } from "vitest";
import { openrouterProviders } from "../src/ai/openrouter.js";
import { sarvamProviders, type SarvamLike } from "../src/ai/sarvam.js";

/** The fallback writers ran every task at temperature 0, so each reel for a shop came out as the same idea. */
describe("writing tasks are not run at temperature 0", () => {
  it("on Sarvam: the storyboard is written warm, facts are still extracted cold", async () => {
    const completions = vi.fn(async (_req: { temperature?: number }) => ({ choices: [{ message: { content: "{}" } }] }));
    const run = sarvamProviders({ chat: { completions } } as unknown as SarvamLike).structured!.run;
    await run("storyboard", {});
    await run("business_profile", {});
    expect(completions.mock.calls.map(([req]) => req.temperature)).toEqual([0.9, 0]);
  });

  it("on OpenRouter: the same", async () => {
    const send = vi.fn<typeof fetch>(async () => Response.json({ choices: [{ message: { content: "{}" } }] }));
    const run = openrouterProviders({ apiKey: "test-key", fetch: send }).structured!.run;
    await run("storyboard", {});
    await run("interview_profile", {});
    expect(send.mock.calls.map(([, init]) => (JSON.parse(String(init?.body)) as { temperature: number }).temperature)).toEqual([0.9, 0]);
  });
});
