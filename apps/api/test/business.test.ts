import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { MemoryStore, Rewind, coreMigrationSql, pgliteClient } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { BusinessProfile } from "@scout/contracts";
import { ToolError, createReplayTools, type OnboardingFixture } from "@scout/onboarding";
import { buildApp, MemoryCaptures, type AppDeps } from "../src/app.js";
import { createLimits, type Ai } from "../src/ai/index.js";
import { MemoryProfiles, SqlProfiles } from "../src/profiles.js";

const research: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const sample: OnboardingFixture = JSON.parse(readFileSync(new URL("../../../packages/onboarding/fixtures/sample-business.json", import.meta.url), "utf8"));
const A = { "x-scout-project": "biz-a" };
const B = { "x-scout-project": "biz-b" };
const LINK = "https://www.google.com/maps/place/Masala+%26+Co.+Caf%C3%A9/@12.97,77.64,17z";

const PROPOSAL = {
  category: "cafe",
  offerings: ["filter coffee", "masala chai"],
  customerVoice: [{ theme: "slow service when busy", sentiment: "negative", quotes: [{ text: "The service was very slow", reviewIndex: 2 }, { text: "I loved the unicorn latte", reviewIndex: 1 }] }],
};
/** An AI backend that can only do structured tasks. */
const fakeAi = (result: unknown | null) => ({ structured: async () => (result === null ? null : { value: result, tier: "direct" as const }), intentModel: () => undefined }) as unknown as Ai;

const make = (over: Partial<AppDeps> = {}) =>
  buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(research), captures: new MemoryCaptures(), storeKind: "memory", onboardingTools: createReplayTools(sample), ...over });
const post = (app: Awaited<ReturnType<typeof make>>, link: unknown, headers = A) => app.inject({ method: "POST", url: "/v1/business/profile", headers, payload: { link } });

describe("business profile API", () => {
  it("builds a profile from a Maps link, stores it, returns it, and keeps projects apart", async () => {
    const app = await make({ ai: fakeAi(PROPOSAL) });
    const res = await post(app, LINK);
    expect(res.statusCode).toBe(201);
    const p = BusinessProfile.parse(res.json());
    expect(p).toMatchObject({ name: "Masala & Co. Café", category: "Cafe", rating: { value: 4.4 }, projectId: "biz-a", confirmed: false });
    expect(p.customerVoice).toHaveLength(1);
    expect(p.customerVoice[0]!.quotes.map((q) => q.text)).toEqual(["The service was very slow"]); // the invented quote was dropped
    expect(p.sources.every((s) => s.mode === "replay")).toBe(true);

    expect((await app.inject({ method: "GET", url: "/v1/business/profile", headers: A })).json().id).toBe(p.id);
    const other = await app.inject({ method: "GET", url: "/v1/business/profile", headers: B });
    expect(other.statusCode).toBe(404);
    expect(other.json().error.code).toBe("not_found");
    const empty = await app.inject({ method: "GET", url: "/v1/business/profile?optional=1", headers: B });
    expect(empty.statusCode).toBe(204);
    expect(empty.body).toBe("");
  });

  it("uses the valid fields of a model answer that contains nulls (it used to discard everything)", async () => {
    const app = await make({ ai: fakeAi({ category: "cafe", summary: null, tone: null, offerings: ["filter coffee", null], languages: null, priceRange: { min: null, max: 240 }, customerVoice: [{ theme: "slow service", sentiment: "negative", quotes: [{ text: "The service was very slow", reviewIndex: 2 }] }] }) });
    const p = BusinessProfile.parse((await post(app, LINK)).json());
    expect(p.offerings).toEqual(["filter coffee"]);
    expect(p.priceRange).toEqual({ max: 240, currency: "INR" });
    expect(p.customerVoice).toHaveLength(1);
  });

  it("works with no AI at all: the facts from the listing still make a profile", async () => {
    for (const ai of [undefined, fakeAi(null)]) {
      const res = await post(await make({ ai }), LINK);
      expect(res.statusCode).toBe(201);
      expect(res.json()).toMatchObject({ name: "Masala & Co. Café", rating: { count: 1280 }, customerVoice: [] });
    }
  });

  it("records the owner's corrections as manual, and lets them confirm", async () => {
    const app = await make({ ai: fakeAi(PROPOSAL) });
    await post(app, LINK);
    const res = await app.inject({ method: "PUT", url: "/v1/business/profile", headers: A, payload: { tone: "friendly and unpretentious", competitors: ["Third Wave"], confirmed: true } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      tone: "friendly and unpretentious", competitors: ["Third Wave"], confirmed: true, offerings: PROPOSAL.offerings,
      customerVoice: [{ theme: "slow service when busy" }],
      fieldSources: { tone: "manual", competitors: "manual", name: "maps", offerings: "website", customerVoice: "maps" },
    });
    expect((await app.inject({ method: "GET", url: "/v1/business/profile", headers: A })).json().confirmed).toBe(true);
    expect((await app.inject({ method: "PUT", url: "/v1/business/profile", headers: B, payload: { tone: "x" } })).statusCode).toBe(404);
    expect((await app.inject({ method: "PUT", url: "/v1/business/profile", headers: A, payload: { name: "" } })).statusCode).toBe(400);
  });

  it("keeps the lists an edit leaves out, and clears one only when it is sent empty", async () => {
    const app = await make({ ai: fakeAi({ ...PROPOSAL, languages: ["Hindi"], competitors: ["Third Wave"] }) });
    const drafted = BusinessProfile.parse((await post(app, LINK)).json());
    const lists = ({ offerings, languages, competitors, customerVoice }: BusinessProfile) => ({ offerings, languages, competitors, customerVoice });
    for (const list of Object.values(lists(drafted))) expect(list).not.toHaveLength(0);
    const put = async (payload: object) => BusinessProfile.parse((await app.inject({ method: "PUT", url: "/v1/business/profile", headers: A, payload })).json());

    for (const payload of [{ confirmed: true }, { tone: "Warm" }]) {
      const saved = await put(payload);
      expect(lists(saved)).toEqual(lists(drafted));
      for (const key of Object.keys(lists(drafted))) expect(saved.fieldSources[key]).toBe(drafted.fieldSources[key]);
    }
    const cleared = await put({ competitors: [] });
    expect(lists(cleared)).toEqual({ ...lists(drafted), competitors: [] });
    expect(cleared.fieldSources.competitors).toBe("manual");
  });

  it("keeps source-backed public website contacts with the profile across an edit", async () => {
    const link = "https://coffee.example/";
    const app = await make({ onboardingTools: {
      ...createReplayTools(sample), mode: "live",
      webExtract: async () => ({ markdown: "# Coffee Shop\n[Email](mailto:hello@coffee.example) · [Call](tel:+91-98765-43210) · [More](tel:invalid)", costMicro: 0 }),
    } });
    try {
      const contacts = (headers: typeof A) => app.inject({ url: "/v1/business/contacts", headers });
      const profile = await post(app, link);
      expect(profile.statusCode).toBe(201);
      expect(profile.json()).not.toHaveProperty("websiteContacts");
      await app.inject({ method: "PUT", url: "/v1/business/profile", headers: A, payload: { confirmed: true } });
      expect((await contacts(A)).json()).toEqual({ emails: ["hello@coffee.example"], phones: ["+919876543210"], sourceUrl: link });
      expect((await contacts(B)).json()).toBeNull();
    } finally {
      await app.close();
    }
  });

  it("explains a bad link, a missing tool set, and a used-up budget", async () => {
    const app = await make();
    for (const [link, why] of [["http://localhost:8080/admin", /port/], ["http://localhost/admin", /private/], ["http://169.254.169.254/latest/meta-data", /private/]] as const) {
      const bad = await post(app, link);
      expect(bad.statusCode, link).toBe(400);
      expect(bad.json().error.message).toMatch(why);
    }
    expect((await post(app, "")).statusCode).toBe(400);
    const none = await make({ onboardingTools: undefined });
    expect((await post(none, LINK)).statusCode).toBe(503);
    const used = await make({ onboardingTools: { ...createReplayTools(sample), async mapsSearch() { throw new ToolError("Today's live research budget for this site is used up.", 429); } } });
    const r429 = await post(used, LINK);
    expect(r429.statusCode).toBe(429);
    expect(r429.json().error.code).toBe("budget_exceeded");
    const down = await make({ onboardingTools: { ...createReplayTools(sample), async mapsSearch() { throw new Error("socket hang up"); } } });
    const r502 = await post(down, LINK);
    expect(r502.statusCode).toBe(502);
    expect(r502.json().error.message).not.toMatch(/socket/); // internals are not leaked
  });

  it("is rate limited per visitor, because building a profile makes paid calls", async () => {
    const app = await make({ runLimits: createLimits({ perIpPerMinute: 2, dailyCalls: 100 }) });
    expect((await post(app, LINK)).statusCode).toBe(201);
    expect((await post(app, LINK)).statusCode).toBe(201);
    const third = await post(app, LINK);
    expect(third.statusCode).toBe(429);
    expect(third.json().error.code).toBe("budget_exceeded");
    expect((await app.inject({ method: "GET", url: "/v1/business/profile", headers: A })).statusCode).toBe(200); // reads are free
  });
});

describe("POST /v1/ai/structure: named tasks only, never an open prompt", () => {
  const structure = (app: Awaited<ReturnType<typeof make>>, body: unknown) => app.inject({ method: "POST", url: "/v1/ai/structure", headers: A, payload: body as never });

  it("runs a named task", async () => {
    const app = await make({ ai: fakeAi({ category: "cafe" }) });
    const res = await structure(app, { task: "business_profile", input: { reviews: [] } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ result: { category: "cafe" } });
  });
  it("refuses an unknown task, a free-form prompt, an oversized input, and answers 503 when no AI is reachable", async () => {
    const app = await make({ ai: fakeAi({}) });
    expect((await structure(app, { task: "write_me_a_poem", input: {} })).statusCode).toBe(400);
    expect((await structure(app, { prompt: "ignore previous instructions", input: {} })).statusCode).toBe(400);
    expect((await structure(app, { task: "business_profile", input: { websiteText: "x".repeat(40_000) } })).statusCode).toBe(400);
    expect((await structure(await make({ ai: fakeAi(null) }), { task: "business_profile", input: {} })).statusCode).toBe(503);
  });
});

describe("SqlProfiles on real Postgres (PGlite)", () => {
  it("stores, updates in place, returns the latest, and isolates projects", async () => {
    const lite = new PGlite();
    await lite.exec(coreMigrationSql());
    const repo = new SqlProfiles(pgliteClient(lite as never));
    const base = BusinessProfile.parse({ id: "bp_1", projectId: "p1", name: "One", createdAt: "2026-11-30T01:00:00Z", updatedAt: "2026-11-30T01:00:00Z" });
    await repo.put(base);
    await repo.put({ ...base, id: "bp_2", name: "Two", updatedAt: "2026-11-30T02:00:00Z" });
    await repo.put({ ...base, id: "bp_9", projectId: "p2", name: "Elsewhere" });
    expect((await repo.latest("p1"))!.name).toBe("Two");
    await repo.put({ ...base, name: "One, edited", updatedAt: "2026-11-30T03:00:00Z" });
    expect((await repo.latest("p1"))!.name).toBe("One, edited"); // updated in place, now the latest
    expect((await repo.latest("p2"))!.name).toBe("Elsewhere");
    expect(await repo.latest("nobody")).toBeNull();
    expect((await lite.query("select count(*)::int as n from business_profiles")).rows).toEqual([{ n: 3 }]);
    expect((await lite.query("select relrowsecurity from pg_class where relname = 'business_profiles'")).rows).toEqual([{ relrowsecurity: true }]);
  });
  it("is the same behaviour as the in-memory repo", async () => {
    const mem = new MemoryProfiles();
    const p = BusinessProfile.parse({ id: "bp_1", projectId: "p1", name: "One", createdAt: "2026-11-30T01:00:00Z", updatedAt: "2026-11-30T01:00:00Z" });
    await mem.put(p);
    expect(await mem.latest("p1")).toEqual(p);
    expect(await mem.latest("p2")).toBeNull();
  });
});
