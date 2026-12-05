import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { BusinessProfile } from "@scout/contracts";
import type { Ai } from "../src/ai/index.js";
import { createReplayTools, type OnboardingFixture } from "@scout/onboarding";
import { buildApp, MemoryCaptures, type AppDeps } from "../src/app.js";
import { MemoryProfiles } from "../src/profiles.js";

const research: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const sample: OnboardingFixture = JSON.parse(readFileSync(new URL("../../../packages/onboarding/fixtures/sample-business.json", import.meta.url), "utf8"));
const A = { "x-scout-project": "biz-a" };

const make = (over: Partial<AppDeps> = {}) =>
  buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(research), captures: new MemoryCaptures(), storeKind: "memory", onboardingTools: createReplayTools(sample), ...over });
const say = (app: Awaited<ReturnType<typeof make>>, text: string, key: string) =>
  app.inject({ method: "POST", url: "/v1/investigations", headers: A, payload: { text, idempotencyKey: key, channel: "phone" } });

describe("spoken weekly move (MOVE-02)", () => {
  it("asks for the profile first when the owner has none", async () => {
    const res = await say(await make(), "Iss hafte kya promote karu?", "move-key-1");
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe("clarification_needed");
  });

  it("answers the spoken ask with the move and keeps it as a revision with the words", async () => {
    const profiles = new MemoryProfiles();
    await profiles.put(BusinessProfile.parse({ id: "bp_1", projectId: "biz-a", name: "Masala & Co. Café", category: "cafe", location: { city: "Indiranagar" }, createdAt: "2026-12-05T01:00:00Z", updatedAt: "2026-12-05T01:00:00Z" }));
    const app = await make({ profiles });
    const first = await say(app, "Iss hafte kya promote karu?", "move-key-2");
    expect(first.statusCode).toBe(201);
    const body = first.json();
    expect(body.move.promote.hook).toBe("filter coffee");
    expect(body.revision.move.promote.hook).toBe("filter coffee");
    expect(body.revision.said).toMatchObject({ text: "Iss hafte kya promote karu?", channel: "phone" });
    expect(body.revision.operation).toEqual({ operation: "weekly_move" });
    expect(body.run).toBeUndefined();

    const again = await say(app, "Iss hafte kya promote karu?", "move-key-2");
    expect(again.statusCode).toBe(200);
    const second = await say(app, "What should I promote this week?", "move-key-3");
    expect(second.json().investigation.id).toBe(body.investigation.id);
    expect(second.json().revision.number).toBe(2);
  });
});

describe("the reel for this week's move (MOVE-02)", () => {
  const fake = { intentModel: () => undefined, structured: async () => ({ value: { title: "t", shots: ["hook", "problem", "product", "cta"].map((beat) => ({ beat, seconds: 4, visual: `A ${beat} frame`, voiceover: `Line for ${beat}`, claims: [] })) }, tier: "direct" as const }) } as unknown as Ai;
  const setup = async () => {
    const profiles = new MemoryProfiles();
    await profiles.put(BusinessProfile.parse({ id: "bp_1", projectId: "biz-a", name: "Masala & Co. Café", category: "cafe", location: { city: "Indiranagar" }, createdAt: "2026-12-05T01:00:00Z", updatedAt: "2026-12-05T01:00:00Z" }));
    const app = await make({ profiles, ai: fake });
    const inv = (await app.inject({ method: "POST", url: "/v1/investigations", headers: A, payload: { text: "find similar cafe ads", idempotencyKey: "reel-inv-1" } })).json().investigation.id as string;
    return { app, inv };
  };
  const reel = (app: Awaited<ReturnType<typeof make>>, inv: string) => app.inject({ method: "POST", url: `/v1/investigations/${inv}/storyboard`, headers: A, payload: { fromMove: true } });

  it("asks for the move first when there is none", async () => {
    const { app, inv } = await setup();
    const res = await reel(app, inv);
    expect(res.statusCode).toBe(422);
    expect(res.json().error.message).toMatch(/promote this week/);
  });

  it("opens the reel with the move's hook once the move has been asked for", async () => {
    const { app, inv } = await setup();
    const moved = await say(app, "Iss hafte kya promote karu?", "reel-move-1");
    const res = await reel(app, inv);
    expect(res.statusCode).toBe(201);
    const sb = res.json();
    expect(sb.shots[0]).toMatchObject({ beat: "hook", voiceover: moved.json().move.promote.hook });
    expect(sb.idea).toBe(moved.json().move.promote.what);
  });
});
