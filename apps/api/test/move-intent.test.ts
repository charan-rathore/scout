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

  it("keeps the selected move's hook when a newer move exists", async () => {
    const rewind = new Rewind(new MemoryStore());
    const profiles = new MemoryProfiles();
    await profiles.put(BusinessProfile.parse({ id: "bp_1", projectId: "biz-a", name: "Masala & Co. Café", category: "cafe", location: { city: "Indiranagar" }, createdAt: "2026-12-05T01:00:00Z", updatedAt: "2026-12-05T01:00:00Z" }));
    const app = await make({ profiles, ai: fake, rewind });
    const first = (await say(app, "What should I promote this week?", "reel-pinned-move")).json();
    await rewind.recordMove("biz-a", {
      category: "cafe",
      move: { ...first.move, promote: { what: "Masala chai", hook: "Fresh masala chai", basis: "occasion" } },
    });
    const res = await app.inject({
      method: "POST", url: `/v1/investigations/${first.investigation.id}/storyboard`,
      headers: A, payload: { fromMove: true, revision: first.revision.number },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      revision: first.revision.number,
      idea: first.move.promote.what,
      shots: [expect.objectContaining({ voiceover: first.move.promote.hook }), expect.anything(), expect.anything(), expect.anything()],
    });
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

describe("the street research kept with the move (STREET-03)", () => {
  /** The replay tools, counting every provider call the street report makes. */
  const counted = () => {
    const tools = createReplayTools(sample);
    let calls = 0;
    const proxy = new Proxy(tools, {
      get(target, key, receiver) {
        const v = Reflect.get(target, key, receiver);
        return typeof v === "function" ? (...args: unknown[]) => ((calls += 1), (v as (...a: unknown[]) => unknown).apply(target, args)) : v;
      },
    });
    return { tools: proxy, calls: () => calls };
  };
  const seen: Array<Record<string, unknown>> = [];
  const shots = [
    { beat: "hook", seconds: 3, visual: "A cup of filter coffee", voiceover: "Line for hook", claims: [] },
    { beat: "problem", seconds: 4, visual: "A queue", voiceover: "Unlike Kaapi Katte, we brew every cup to order.", claims: [] },
    { beat: "product", seconds: 4, visual: "Coffee poured", voiceover: "Line for product", claims: [] },
    { beat: "proof", seconds: 4, visual: "Regulars smiling", voiceover: "Line for proof", claims: [] },
    { beat: "cta", seconds: 3, visual: "Shop front", voiceover: "Line for cta", claims: [] },
  ];
  const ai = { intentModel: () => undefined, structured: async (_task: string, input: Record<string, unknown>) => (seen.push(input), { value: { title: "t", shots }, tier: "direct" as const }) } as unknown as Ai;
  const setup = async () => {
    const profiles = new MemoryProfiles();
    await profiles.put(BusinessProfile.parse({ id: "bp_1", projectId: "biz-a", name: "Masala & Co. Café", category: "cafe", location: { city: "Indiranagar" }, createdAt: "2026-12-05T01:00:00Z", updatedAt: "2026-12-05T01:00:00Z" }));
    const counter = counted();
    return { app: await make({ profiles, ai, onboardingTools: counter.tools }), calls: counter.calls };
  };

  it("keeps the street report with the move, and a second ask the same day reuses it with no provider calls", async () => {
    const { app, calls } = await setup();
    const first = await say(app, "Iss hafte kya promote karu?", "street-1");
    expect(first.statusCode).toBe(201);
    expect(first.headers["x-scout-street"]).toBe("fresh");
    const paid = calls();
    expect(paid).toBeGreaterThan(0);
    expect(first.json().revision.street.query).toBe("Masala & Co. Café, Indiranagar");

    const second = await say(app, "What should I promote this week?", "street-2");
    expect(second.headers["x-scout-street"]).toBe("reused");
    expect(calls()).toBe(paid);
    expect(second.json().revision.street.report.id).toBe(first.json().revision.street.report.id);
    expect(second.json().revision.summary[1]).toMatch(/^Street research reused from .* no new provider calls$/);
  });

  it("writes the reel with the hook backed by the real review, rivals as context only, and no shot naming one", async () => {
    const { app } = await setup();
    seen.length = 0;
    const moved = (await say(app, "Iss hafte kya promote karu?", "street-reel-1")).json();
    const calls = (await app.inject({ method: "POST", url: "/v1/investigations", headers: A, payload: { text: "find similar cafe ads", idempotencyKey: "street-inv-1" } })).json();
    const res = await app.inject({ method: "POST", url: `/v1/investigations/${calls.investigation.id}/storyboard`, headers: A, payload: { fromMove: true } });
    expect(res.statusCode).toBe(201);
    const sb = res.json();
    const phrase = moved.revision.street.report.phrases.find((p: { phrase: string }) => p.phrase === moved.move.promote.hook);
    expect(sb.shots[0]).toMatchObject({ beat: "hook", voiceover: "filter coffee", claims: [{ source: "customer_voice", quote: phrase.example }] });
    expect(seen.at(-1)!.avoid).toEqual(expect.arrayContaining(["Kaapi Katte Café", "Nimbu Café"]));
    expect(sb.shots.map((s: { beat: string }) => s.beat)).toEqual(["hook", "product", "proof", "cta"]);
    expect(JSON.stringify(sb.shots)).not.toMatch(/Kaapi Katte/);
  });
});

describe("a reel like another brand's is researched for the owner's own shop (RES-BIZ)", () => {
  const said = "मुझे Cadbury की reels अच्छी लगी, जब वो रक्षाबंधन और दिवाली पर family को gift दे रहे थे, तो क्या वैसी reel बना सकते हैं?";

  it("reads the business from the profile, so the search is the shop's category and the festivals in English", async () => {
    expect((await say(await make(), said, "res-02-none")).statusCode).toBe(422); // no business: Scout asks what it is about
    const profiles = new MemoryProfiles();
    await profiles.put(BusinessProfile.parse({ id: "bp_1", projectId: "biz-a", name: "Ajanta Sweets", category: "sweet shop", location: { city: "Bareilly" }, createdAt: "2026-12-13T01:00:00Z", updatedAt: "2026-12-13T01:00:00Z" }));
    const res = await say(await make({ profiles }), said, "res-02-shop");
    expect(res.statusCode).toBe(201);
    expect(res.json().revision.scope).toMatchObject({ category: "sweet shop", topics: ["diwali gifting", "raksha bandhan gifting"] });
    expect(res.json().investigation.title).toMatch(/^Sweet shop ads and /i);
  });
});
