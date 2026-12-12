import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Scope } from "@scout/contracts";
import { compileRules } from "@scout/compiler";
import { checkApplicability } from "@scout/rewind";
import { ReplayProvider, TregProvider, knownBrandIn, normaliseTrends, queriesFor, trimForFixture, tregRequest, type ReplayFixture } from "@scout/research";

const load = (p: string): ReplayFixture => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const captured = load("../../../evals/fixtures/captured-sunscreen.json");
const cafe = load("../fixtures/synthetic-cafe.json");
const scope = (category: string, extra: Partial<Scope> = {}) =>
  Scope.parse({ objective: category, market: "IN", category, topics: [], brandOrigin: "any", currency: "INR", exclude: [], ...extra });
const ctx = { provider: "treg", endpoint: "serpapi.x.google-trends", mode: "live" as const, retrievedAt: "2026-12-13T00:00:00.000Z" };

describe("search trends request (TREND-01)", () => {
  it("asks Google Trends for related queries on the product word alone, country-wide, over three months", () => {
    const s = scope("Mithai", { topics: ["diwali gifting"] });
    expect(queriesFor("search_trends", s)).toBe("mithai");
    expect(tregRequest("search_trends", s)).toEqual({
      endpoint: "serpapi.x.google-trends",
      method: "GET",
      query: { engine: "google_trends", q: "mithai", data_type: "RELATED_QUERIES", geo: "IN", date: "today 3-m" },
    });
  });

  it("sends that request through Treg and turns the answer into cards with the call's receipt", async () => {
    const seen: string[] = [];
    const fetchImpl = (async (url: string) => {
      seen.push(url);
      return new Response(JSON.stringify(captured.tasks.search_trends), { status: 200, headers: { "x-treg-cost-micro": "15000", "x-treg-call-id": "call_1" } });
    }) as unknown as typeof fetch;
    const r = await new TregProvider({ token: "t", fetchImpl }).run("search_trends", scope("sunscreen"), new AbortController().signal);
    expect(seen[0]).toBe("https://treg.to/call/serpapi.x.google-trends?engine=google_trends&q=sunscreen&data_type=RELATED_QUERIES&geo=IN&date=today+3-m");
    expect(r.costMicroUsd).toBe(15000);
    expect(r.evidence.length).toBeGreaterThan(0);
    expect(r.evidence.every((e) => e.taskKind === "search_trends" && e.provenance.callId === "call_1" && e.provenance.mode === "live")).toBe(true);
  });
});

describe("search trends cards", () => {
  const cards = normaliseTrends(captured.tasks.search_trends, ctx, [], { seed: "sunscreen", geo: "IN" });

  it("quotes Google's own number for a rising search, with a link to the same chart", () => {
    const noocsy = cards.find((e) => e.title.includes("noocsy sunscreen"))!;
    expect(noocsy.title).toBe('Rising search in India: "noocsy sunscreen"');
    expect(noocsy.snippet).toBe('Google Trends, India, the last 3 months: searches for "noocsy sunscreen" are up 250%, among searches related to "sunscreen".');
    expect(noocsy.claimType).toBe("observation");
    expect(noocsy.url).toBe("https://trends.google.com/trends/explore?q=noocsy+sunscreen&date=today+3-m&geo=IN");
    expect(noocsy.attributes).toMatchObject({ platform: "Google Trends", country: "IN", engagement: 250 });
  });

  it("marks a rising search that names a known brand, so the writer never names it", () => {
    const derma = cards.find((e) => e.title.includes("the derma co"))!;
    expect(derma.attributes.brand).toBe("the derma co");
    expect(derma.attributes.brandOrigin).toBe("indian");
    expect(knownBrandIn("dr. sheth's ceramide & vitamin c sunscreen")).toBe("dr. sheth's");
  });

  it("keeps at most six rising searches, then the buyers' own most-searched words without brands", () => {
    const rising = cards.filter((e) => e.title.startsWith("Rising"));
    const top = cards.filter((e) => e.title.startsWith("Often searched"));
    expect(rising).toHaveLength(6);
    expect(rising[0]!.title).toBe('Rising search in India: "the derma co 1% hyaluronic spf 50 sunscreen aqua gel"');
    expect(top.map((e) => e.title)).toEqual([
      'Often searched in India: "best sunscreen"',
      'Often searched in India: "sunscreen spf 50"',
      'Often searched in India: "moisturizer"',
      'Often searched in India: "sunscreen cream"',
    ]);
    expect(top[0]!.snippet).toBe('Google Trends, India, the last 3 months: "best sunscreen" is one of the most searched phrases related to "sunscreen" (100 on Google\'s 0 to 100 scale).');
  });

  it("drops job searches, sentence-long queries, excluded terms and the seed itself", () => {
    const body = {
      related_queries: {
        rising: [
          { query: "Mithai", value: "+10%", extracted_value: 10 },
          { query: "mithai shop jobs", value: "+400%", extracted_value: 400 },
          { query: "when my friend says he will bring mithai but brings nothing", value: "Breakout", extracted_value: 9000 },
          { query: "haldiram mithai", value: "+300%", extracted_value: 300 },
          { query: "gulkand mithai", value: "Breakout", extracted_value: 29000 },
          { query: "gulkand mithai", value: "+20%", extracted_value: 20 },
        ],
        top: [{ query: "mithai near me", value: "100", extracted_value: 100 }],
      },
    };
    const out = normaliseTrends(body, ctx, [], { seed: "mithai", geo: "in-up", exclude: ["Haldiram"] });
    expect(out.map((e) => e.title)).toEqual(['Rising search in India: "gulkand mithai"', 'Often searched in India: "mithai near me"']);
    expect(out[0]!.snippet).toContain('searches for "gulkand mithai" are a breakout search (up more than 5,000%)');
    expect(out[0]!.url).toContain("geo=IN-UP");
  });

  it("returns nothing, not an error, when Google has too little data", () => {
    expect(normaliseTrends({ related_queries: { rising: [], top: [] } }, ctx, [], { seed: "sanganeri", geo: "IN" })).toEqual([]);
    expect(normaliseTrends({}, ctx, [], { seed: "sanganeri", geo: "IN" })).toEqual([]);
    expect(normaliseTrends(null, ctx, [], { seed: "sanganeri", geo: "IN" })).toEqual([]);
  });

  it("trims a raw answer to what the cards read, and the cards come out the same", () => {
    const raw = { search_metadata: { id: "x" }, related_queries: { rising: [{ query: "cold brew", value: "+90%", extracted_value: 90, link: "https://trends.google.com/x", serpapi_link: "https://serpapi.com/x" }], top: [] } };
    const trimmed = trimForFixture("search_trends", raw);
    expect(trimmed).toEqual({ related_queries: { rising: [{ query: "cold brew", value: "+90%", extracted_value: 90 }], top: [] } });
    expect(normaliseTrends(trimmed, ctx, [], { seed: "coffee", geo: "IN" })).toEqual(normaliseTrends(raw, ctx, [], { seed: "coffee", geo: "IN" }));
  });
});

describe("search trends in replay and in the default plan", () => {
  it("replays recorded trends, labelled replay, with job searches filtered out", async () => {
    const r = await new ReplayProvider(cafe).run("search_trends", scope("cafe"), new AbortController().signal);
    expect(r.evidence.length).toBeGreaterThan(0);
    expect(r.evidence.every((e) => e.provenance.mode === "replay")).toBe(true);
    expect(r.evidence.some((e) => e.title.includes("cafe jobs"))).toBe(false);
    expect(r.evidence.some((e) => e.title.includes("cold brew near me"))).toBe(true);
  });

  it("runs by default, and when someone asks what buyers are searching for", () => {
    const op = (t: string) => compileRules(t);
    const tasks = (t: string) => {
      const o = op(t);
      return o.operation === "create_investigation" ? o.requestedTasks : [];
    };
    expect(tasks("Find sunscreen ads")).toEqual(["comparable_ads", "consumer_discussions", "search_trends"]);
    expect(tasks("what are people searching for in sunscreen")).toContain("search_trends");
    expect(tasks("sunscreen trends this month")).toEqual(["search_trends"]);
    expect(tasks("sunscreen mein log kya dhoond rahe hain")).toContain("search_trends");
    // asking only for prices stays only prices; "research" is not a search cue
    expect(tasks("sunscreen prices under 500")).toEqual(["price_check"]);
    expect(tasks("find customer research on sunscreen complaints")).not.toContain("search_trends");
  });
});

describe("search trends under a scope, and over time (review of #297)", () => {
  const cards = normaliseTrends(captured.tasks.search_trends, ctx, [], { seed: "sunscreen", geo: "IN" });
  const unbranded = cards.find((e) => e.title.includes("noocsy sunscreen"))!;
  const indianBrand = cards.find((e) => e.title.includes("the derma co"))!;

  it("stays usable when the scope has a price bound: a search phrase has no price", () => {
    const capped = scope("sunscreen", { priceMax: 500 });
    expect(checkApplicability(unbranded, capped).applicability).toBe("active");
    expect(checkApplicability(indianBrand, capped).applicability).toBe("active");
  });

  it("under Indian brands only, keeps unbranded demand and Indian brands, and sets aside a brand from abroad", () => {
    const indian = scope("sunscreen", { brandOrigin: "indian" });
    const abroad = normaliseTrends({ related_queries: { rising: [{ query: "cetaphil sunscreen", value: "+80%", extracted_value: 80 }], top: [] } }, ctx, [], { seed: "sunscreen", geo: "IN" })[0]!;
    expect(abroad.attributes.brandOrigin).toBe("international");
    expect(checkApplicability(unbranded, indian).applicability).toBe("active");
    expect(checkApplicability(indianBrand, indian).applicability).toBe("active");
    expect(checkApplicability(abroad, indian).applicability).toBe("excluded");
    // an excluded term still wins
    expect(checkApplicability(unbranded, scope("sunscreen", { exclude: ["noocsy"] })).applicability).toBe("excluded");
  });

  it("gives a new reading of the same search its own identity, and the same reading the same one", () => {
    const read = (value: string, retrievedAt: string) =>
      normaliseTrends({ related_queries: { rising: [{ query: "cold brew", value, extracted_value: 1 }], top: [] } }, { ...ctx, retrievedAt }, [], { seed: "coffee", geo: "IN" })[0]!;
    const first = read("+90%", "2026-12-13T08:00:00.000Z");
    expect(read("+90%", "2026-12-13T20:00:00.000Z").contentHash).toBe(first.contentHash);
    expect(read("+140%", "2026-12-13T20:00:00.000Z").contentHash).not.toBe(first.contentHash);
    expect(read("+90%", "2026-12-20T08:00:00.000Z").contentHash).not.toBe(first.contentHash);
    expect(read("+90%", "2026-12-20T08:00:00.000Z").id).not.toBe(first.id);
  });
});
