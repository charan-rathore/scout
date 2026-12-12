import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { createReplayTools, type OnboardingFixture } from "@scout/onboarding";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { MemoryStore, Rewind, pgliteClient } from "@scout/rewind";
import { describe, expect, it } from "vitest";
import { buildApp, MemoryCaptures, type AppDeps } from "../src/app.js";
import { replayStoryboard } from "../src/creative-replay.js";
import { replayCalls } from "../src/interview.js";
import { callEntry } from "../src/memory-capture.js";
import { InProcessMemoryLog, SqlMemoryLog, redact } from "../src/memory-log.js";
import { MemoryProfiles } from "../src/profiles.js";
import { memoryStore, sqlStore } from "../src/shop-memory.js";

const fixture = (path: string) => JSON.parse(readFileSync(new URL(`../../../packages/${path}`, import.meta.url), "utf8"));

async function make(extra: Partial<AppDeps> = {}) {
  const facts = memoryStore();
  const log = new InProcessMemoryLog();
  const app = await buildApp({
    rewind: new Rewind(new MemoryStore()), captures: new MemoryCaptures(), storeKind: "memory",
    provider: new ReplayProvider(fixture("research/fixtures/synthetic-sunscreen.json") as ReplayFixture),
    onboardingTools: createReplayTools(fixture("onboarding/fixtures/sample-business.json") as OnboardingFixture),
    replayCreativeSample: true, profiles: new MemoryProfiles(), interview: replayCalls,
    memory: async () => facts, memoryLog: log, ...extra,
  });
  return { app, facts, log };
}
const H = (p = "ajanta") => ({ "x-scout-project": p });
const ASK = "Show me sunscreen ads for Indian brands. Diwali pe gift box ka offer denge, call me on 98765 43210";

describe("what the owner does ends up in their memory (MEM-01)", () => {
  it("keeps the request, the profile, the ad and the call, links them, and hands the ad writer a digest", async () => {
    const seen: unknown[] = [];
    const { app } = await make({ creativePrompting: { storyboard: { name: "spy", write: async (input) => { seen.push(input); return replayStoryboard.write(input); } }, writeShot: async () => "" } });
    expect((await app.inject({ method: "POST", url: "/v1/business/profile", headers: H(), payload: { link: "https://masalaandco.example/" } })).statusCode).toBe(201);
    await app.inject({ method: "POST", url: "/v1/memory/said", headers: H(), payload: { text: "Kaju katli 900 rupaye kilo hai" } });
    const asked = await app.inject({ method: "POST", url: "/v1/investigations", headers: H(), payload: { text: ASK, idempotencyKey: "memory-ask-1", channel: "keyboard" } });
    expect(asked.statusCode).toBe(201);
    const inv = asked.json().investigation.id as string;
    // a retried request is the same request
    await app.inject({ method: "POST", url: "/v1/investigations", headers: H(), payload: { text: ASK, idempotencyKey: "memory-ask-1", channel: "keyboard" } });
    const board = await app.inject({ method: "POST", url: `/v1/investigations/${inv}/storyboard`, headers: H(), payload: { idea: "Diwali gift box" } });
    expect(board.statusCode).toBe(201);
    await app.inject({ method: "POST", url: "/v1/memory/did", headers: H(), payload: { action: "shared", what: "a reel on WhatsApp" } });

    const res = await app.inject({ method: "GET", url: "/v1/memory/pages", headers: H() });
    expect(res.headers["cache-control"]).toContain("no-store");
    const book = res.json() as { pages: Array<{ slug: string; markdown: string }>; events: number };
    const all = book.pages.map((p) => p.markdown).join("\n");
    expect(book.events).toBe(5);
    expect(all).toContain("Set up the business profile");
    expect(all).toContain("Show me sunscreen ads");
    expect(all).toContain("(number removed)");
    expect(all).not.toContain("98765 43210");
    expect(all).toContain("Wrote an ad script");
    expect(all).toContain("Shared a reel on WhatsApp");
    expect(all).toContain("Kaju katli: ₹900 per kilo");
    const ad = book.pages.find((p) => p.slug.startsWith("ad-"))!;
    expect(ad.markdown).toContain("[[research-");

    expect((seen[0] as { memory: { told: string[]; asked: string[] } }).memory.told).toEqual(expect.arrayContaining(["Kaju katli: ₹900 per kilo"]));
    expect((seen[0] as { memory: { asked: string[] } }).memory.asked.join(" ")).toContain("Show me sunscreen ads");
    // the next script is told which opening line is taken
    await app.inject({ method: "POST", url: `/v1/investigations/${inv}/storyboard`, headers: H(), payload: {} });
    expect((seen.at(-1) as { memory: { usedHooks: string[] } }).memory.usedHooks).toContain(board.json().shots[0].voiceover);

    // another shop sees none of it
    const other = (await app.inject({ method: "GET", url: "/v1/memory/pages", headers: H("other-shop") })).json();
    expect(other.events).toBe(0);
    expect(JSON.stringify(other)).not.toContain("Kaju");
    await app.close();
  });

  it("keeps the onboarding call, and never passes a recorded sample off as the owner's words", async () => {
    const { app, log, facts } = await make();
    await app.inject({ method: "POST", url: "/v1/business/profile", headers: H(), payload: { link: "https://masalaandco.example/" } });
    const call = (await app.inject({ method: "POST", url: "/v1/onboarding/call/phone", headers: H(), payload: { phone: "+919876543210", consent: true } })).json();
    await app.inject({ method: "GET", url: `/v1/onboarding/call/${call.id}`, headers: H() });
    const kept = (await log.list("ajanta")).find((e) => e.kind === "call")!;
    expect(kept.replay).toBe(true);
    expect(kept.words).toBeUndefined();
    expect(kept.detail!.join(" ")).toContain("filter coffee");
    expect(await facts.list("ajanta")).toEqual([]);
    await app.close();
  });

  it("keeps a live call's own lines as the owner's words", () => {
    const { event } = callEntry({ id: "call_1", channel: "phone" }, "assistant: Aap kya bechte hain?\nuser: Hum besan ke laddoo banate hain,\n400 rupaye kilo", "live");
    expect(event.words).toBe("Hum besan ke laddoo banate hain, 400 rupaye kilo");
    expect(event.detail).toEqual(["Scout: Aap kya bechte hain?", "You: Hum besan ke laddoo banate hain, 400 rupaye kilo"]);
  });

  it("forgets a page, a fact with the sentence it came from, and everything", async () => {
    const { app, log, facts } = await make();
    await app.inject({ method: "POST", url: "/v1/memory/said", headers: H(), payload: { text: "Kaju katli 900 rupaye kilo hai" } });
    const inv = (await app.inject({ method: "POST", url: "/v1/investigations", headers: H(), payload: { text: "Show me sunscreen ads for Indian brands", idempotencyKey: "memory-forget" } })).json().investigation.id as string;

    const [fact] = await facts.list("ajanta");
    expect((await app.inject({ method: "DELETE", url: `/v1/memory/${fact!.id}`, headers: H() })).statusCode).toBe(204);
    expect(JSON.stringify(await log.list("ajanta"))).not.toMatch(/Kaju|rupaye/);

    const slug = `research-${inv.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    expect((await app.inject({ method: "DELETE", url: `/v1/memory/pages/${slug}`, headers: H("other-shop") })).statusCode).toBe(404);
    expect((await app.inject({ method: "DELETE", url: `/v1/memory/pages/${slug}`, headers: H() })).json()).toEqual({ removed: 1 });
    expect((await app.inject({ method: "DELETE", url: "/v1/memory/pages/index", headers: H() })).statusCode).toBe(400);

    expect((await app.inject({ method: "DELETE", url: "/v1/memory", headers: H() })).json()).toMatchObject({ forgotten: 1 });
    expect(await log.list("ajanta")).toEqual([]);
    await app.close();
  });

  it("forgets the facts a page taught, its spoken twin included, and nothing said elsewhere", async () => {
    const calls: Record<string, string> = {
      one: "assistant: Kya bechte hain?\nuser: Kaju katli 900 rupaye kilo hai\nuser: Mangalvaar ko band",
    };
    const { app, facts, log } = await make({ interview: {
      provider: { mode: "live", startPhone: async () => ({ executionId: "one" }), startWeb: async () => ({ session: {}, executionId: "one" }), execution: async (id) => ({ status: "completed", transcript: calls[id] }) },
      model: { extract: async () => ({}) },
      limits: { perProjectPerDay: 0, perDay: 0 },
    } });
    const slugOf = (type: string, id: string) => `${type}-${id.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    const forget = (slug: string) => app.inject({ method: "DELETE", url: `/v1/memory/pages/${slug}`, headers: H() });
    const ask = async (text: string, key: string) => (await app.inject({ method: "POST", url: "/v1/investigations", headers: H(), payload: { text, idempotencyKey: key } })).json().investigation.id as string;
    const texts = async () => (await facts.list("ajanta")).map((f) => f.text).sort();

    await app.inject({ method: "POST", url: "/v1/business/profile", headers: H(), payload: { link: "https://masalaandco.example/" } });
    const call = (await app.inject({ method: "POST", url: "/v1/onboarding/call/web", headers: H(), payload: { consent: true } })).json();
    await app.inject({ method: "POST", url: `/v1/onboarding/call/${call.id}/session`, headers: H() });
    await app.inject({ method: "GET", url: `/v1/onboarding/call/${call.id}`, headers: H() });
    // a newer price from a voice line, and a fact the owner typed in themselves
    await app.inject({ method: "POST", url: "/v1/memory/said", headers: H(), payload: { text: "Kaju katli ab 950 rupaye kilo" } });
    await app.inject({ method: "POST", url: "/v1/memory", headers: H(), payload: { kind: "note", text: "Gift boxes on order" } });
    expect(await texts()).toContain("Kaju katli: ₹900 per kilo");

    expect((await forget(slugOf("call", call.id))).statusCode).toBe(200);
    expect(await texts()).not.toContain("Kaju katli: ₹900 per kilo");
    expect(await texts()).not.toContain("closed on Mangalvaar");
    expect(await texts()).toContain("Gift boxes on order");
    expect(await texts()).toHaveLength(2);

    // said aloud, then sent as a request: one thing to the owner, so forgetting the page forgets both
    const spoken = "Sunscreen ads dikhao, hum herbal sunscreen bechte hain";
    await app.inject({ method: "POST", url: "/v1/memory/said", headers: H(), payload: { text: spoken } });
    const inv = await ask(spoken, "forget-twin");
    expect((await forget(slugOf("research", inv))).json()).toEqual({ removed: 2 });
    expect(JSON.stringify(await log.list("ajanta"))).not.toContain("herbal");
    expect((await texts()).join()).not.toContain("herbal");

    // the same thing also said in another request stays, quoting the words that are still there
    const first = await ask("Show sunscreen ads. Sunday ko band rehta hai", "forget-kept-1");
    const second = await ask("Sunscreen ads again, and Sunday ko chutti", "forget-kept-2");
    expect(second).not.toBe(first);
    await forget(slugOf("research", second));
    const kept = (await facts.list("ajanta")).find((f) => f.text === "closed on Sunday")!;
    expect(kept.said).toContain("Sunday ko band rehta hai");
    expect(JSON.stringify(await facts.list("ajanta"))).not.toContain("chutti");
    await app.close();
  });

  it("forgets a fact however its sentence was spaced or long, and from every other fact that carries it", async () => {
    const { app, facts, log } = await make();
    const ask = (text: string, key: string) => app.inject({ method: "POST", url: "/v1/investigations", headers: H(), payload: { text, idempotencyKey: key } });
    const forget = async (text: string) => {
      const fact = (await facts.list("ajanta")).find((f) => f.text === text)!;
      expect((await app.inject({ method: "DELETE", url: `/v1/memory/${fact.id}`, headers: H() })).statusCode).toBe(204);
    };
    // An event UUID containing “900” tripped CI. Keep all owner content and rendered
    // Markdown in the check, excluding only generated row IDs and timestamps.
    const everything = async () => {
      const pages = await app.inject({ method: "GET", url: "/v1/memory/pages", headers: H() });
      expect(pages.statusCode).toBe(200);
      return JSON.stringify([
        (await log.list("ajanta")).map(({ id, at, ...event }) => event),
        (await facts.list("ajanta")).map(({ id, at, ...fact }) => fact),
        pages.json(),
      ]);
    };

    await ask("Show sunscreen ads. Kaju  katli\t900 rupaye   kilo hai", "forget-spaced");
    expect(await everything()).toContain("₹900");
    await forget("Kaju katli: ₹900 per kilo");
    expect(await everything()).not.toMatch(/900/);

    // the plan read from the same sentence is the sentence, so it goes; the closing day only loses its quote
    await ask("Show sunscreen ads. Diwali pe besan laddoo 455 rupaye kilo ka offer denge, Sunday ko band", "forget-sibling");
    expect((await facts.list("ajanta")).map((f) => f.kind).sort()).toEqual(["plan", "price", "timing"]);
    const price = (await facts.list("ajanta")).find((f) => f.kind === "price")!.text;
    await forget(price);
    expect((await facts.list("ajanta")).map((f) => f.text)).toEqual(["closed on Sunday"]);
    expect(await everything()).not.toMatch(/laddoo/);

    // a price further into a line than the quote reaches
    await ask(`Show sunscreen ads. ${"and more of them ".repeat(40)}, peda 777 rupaye kilo`, "forget-long");
    await forget((await facts.list("ajanta")).find((f) => f.kind === "price")!.text);
    expect(await everything()).not.toMatch(/peda 777/);
    await app.close();
  });

  it("does not fail the request when the memory cannot be written", async () => {
    const broken = new InProcessMemoryLog();
    broken.add = async () => { throw new Error("database is gone"); };
    const { app } = await make({ memoryLog: broken });
    const res = await app.inject({ method: "POST", url: "/v1/investigations", headers: H(), payload: { text: "Show me sunscreen ads", idempotencyKey: "memory-broken" } });
    expect(res.statusCode).toBe(201);
    await app.close();
  });

  it("removes phone numbers and emails, and leaves prices and counts alone", () => {
    expect(redact("ring +91 98765-43210 or ram@example.com")).toBe("ring (number removed) or (email removed)");
    expect(redact("९८७६५४३२१० pe call karo")).toBe("(number removed) pe call karo");
    expect(redact("2,869 reviews, ₹95 vada, 12 Dec 2026")).toBe("2,869 reviews, ₹95 vada, 12 Dec 2026");
  });
});

describe("the memory in Postgres", () => {
  it("keeps, replaces, rewrites and forgets per workspace", async () => {
    const pg = new PGlite();
    await pg.exec("create table projects (id text primary key, name text not null)");
    for (const sql of [readFileSync(new URL("../../../supabase/migrations/0015_memory_events.sql", import.meta.url), "utf8")]) await pg.exec(sql);
    const db = pgliteClient(pg);
    const log = new SqlMemoryLog(db);
    await log.add("a", { kind: "did", title: "first" }, "k");
    await log.add("a", { kind: "did", title: "first, again" }, "k");
    await log.add("a", { kind: "said", title: "second", words: "my number is 9876543210" });
    await log.add("b", { kind: "did", title: "theirs" });
    const mine = await log.list("a");
    expect(mine.map((e) => e.title)).toEqual(["first, again", "second"]);
    expect(mine[1]!.words).toBe("my number is (number removed)");
    await log.replace("b", mine[0]!.id, { kind: "did", title: "not yours" });
    await log.replace("a", mine[0]!.id, { kind: "did", title: "rewritten" });
    expect((await log.list("a"))[0]!.title).toBe("rewritten");
    expect(await log.remove("b", [mine[0]!.id])).toBe(0);
    expect(await log.remove("a", [mine[0]!.id])).toBe(1);
    expect(await log.clear("a")).toBe(1);
    expect(await log.list("b")).toHaveLength(1);

    const facts = sqlStore(db);
    await facts.add("a", { kind: "price", text: "Kaju katli: ₹900 per kilo" });
    const newer = await facts.add("a", { kind: "price", text: "kaju katli ₹900 per kilo", said: "again" });
    expect(await facts.list("a")).toEqual([newer]);
    expect(await facts.list("b")).toEqual([]);
    expect(await facts.remove("b", newer.id)).toBe(false);
    const dated = await facts.add("a", { kind: "price", text: "Kaju katli: ₹900 per kilo", said: "first time" }, "2026-12-01T00:00:00.000Z");
    expect((await facts.list("a"))[0]).toEqual(dated);
    expect(await facts.clear("a")).toBe(1);
    await pg.close();
  }, 60_000);
});
