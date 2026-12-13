import { describe, expect, it, vi } from "vitest";
import { BusinessProfile, Storyboard, type EvidenceView, type InvestigationView } from "@scout/contracts";
import { castingProblems, StoryboardError, buildStoryboard, hookInReview, namedRival, readProposal, rivalNames, storyboardInput, verifyClaim, withBusinessName, type StoryboardInput, type StoryboardModel } from "@scout/creative";

const profile = BusinessProfile.parse({
  id: "bp_1", projectId: "p", name: "Masala & Co. Café", category: "cafe", summary: "Small-batch filter coffee in Indiranagar.", offerings: ["filter coffee", "masala chai"], tone: "warm and local", languages: ["English", "Hindi"],
  customerVoice: [
    { theme: "slow service when busy", sentiment: "negative", quotes: [{ text: "The service was very slow", source: "Google review, 2026-11-26, 2★" }] },
    { theme: "loved for filter coffee", sentiment: "positive", quotes: [{ text: "The filter coffee here is the best I have had in Bangalore", source: "Google review" }] },
  ],
  createdAt: "2026-11-30T00:00:00Z", updatedAt: "2026-11-30T00:00:00Z",
});

const ev = (id: string, title: string, snippet: string, over: Partial<EvidenceView> = {}): EvidenceView =>
  ({ id, taskKind: "comparable_ads", claimType: "observation", title, snippet, url: `https://example.org/${id}`, attributes: { brand: "Rival Roasters", platform: "Meta" }, provenance: { provider: "t", endpoint: "e", retrievedAt: "2026-11-30T00:00:00Z", mode: "live" }, contentHash: id, applicability: "active", ...over }) as EvidenceView;

const view = {
  investigation: { id: "inv_1", projectId: "p", title: "Cafe ads", activeRevision: 1, createdAt: "", updatedAt: "" },
  revision: { number: 1, parentNumber: null, summary: [], plan: [], scope: { objective: "find cafe ads that lead with a story", market: "IN", category: "cafe", topics: [], brandOrigin: "any", currency: "INR", exclude: [] } },
  revisions: [],
  evidence: [
    ev("ev_1", "Rival Roasters: Brewed slow, served fast", "Our cold brew is steeped for 18 hours. Taste the difference."),
    ev("ev_2", "Bean There: Monday is for oat lattes", "Free oat milk every Monday for students."),
    ev("ev_3", "Excluded Ad: Over budget", "Premium single-origin at ₹900 a cup.", { applicability: "excluded" }),
  ],
  insights: [{ claimType: "inferred_pattern", text: "2 comparable ads come from 2 advertisers; none appears more than once.", basis: ["ev_1", "ev_2"] }],
} as unknown as InvestigationView;

const shot = (beat: string, over: Record<string, unknown> = {}) => ({ beat, seconds: 4, visual: `A ${beat} frame`, voiceover: `Line for ${beat}`, claims: [], ...over });
const GOOD = {
  title: "The slow-service fix",
  shots: [
    shot("hook", { voiceover: "Busy Sunday? We saw you waiting.", claims: [{ text: "Customers say service is slow when busy", source: "customer_voice", quote: "The service was very slow" }] }),
    shot("problem", { claims: [{ text: "A rival leans on an 18-hour cold brew story", source: "evidence", evidenceId: "ev_1", quote: "steeped for 18 hours" }] }),
    shot("product", { claims: [{ text: "Customers love the filter coffee", source: "customer_voice", quote: "The filter coffee here is the best I have had in Bangalore" }] }),
    shot("cta", { onScreenText: "Order ahead on WhatsApp" }),
  ],
};
const model = (proposal: unknown): StoryboardModel & { seen: StoryboardInput[] } => {
  const seen: StoryboardInput[] = [];
  return { name: "stub", seen, async write(i) { seen.push(i); return proposal; } };
};
const build = (proposal: unknown, extra: Record<string, unknown> = {}) => buildStoryboard({ projectId: "p", profile, view, model: model(proposal), now: () => new Date("2026-11-30T05:00:00Z"), ...extra });

describe("storyboardInput: what the model is shown", () => {
  it("is the business, the visible research and the idea, and nothing the user excluded", () => {
    const i = storyboardInput(profile, view, { language: "hi-IN", idea: "  an ad that starts with a story  " });
    expect(i.idea).toBe("an ad that starts with a story");
    expect(i.language).toBe("hi-IN");
    expect(i.business.customerVoice.map((t) => t.theme)).toEqual(["slow service when busy", "loved for filter coffee"]);
    expect(i.research.evidence.map((e) => e.id)).toEqual(["ev_1", "ev_2"]); // ev_3 is excluded
    expect(i.research.insights).toHaveLength(1);
    // With nothing asked for, there is no idea to promote: the research question goes along for the writer to read.
    const open = storyboardInput(profile, view, { language: "en-IN" });
    expect(open).not.toHaveProperty("idea");
    expect(open.research.question).toBe("find cafe ads that lead with a story");
  });
});

describe("storyboardInput: rising searches reach the writer (TREND-01)", () => {
  it("keeps up to six search-trend cards even when ads and posts fill the 24 places, in the original order", () => {
    const ads = Array.from({ length: 30 }, (_, n) => ev(`ev_a${n}`, `Ad ${n}`, "copy"));
    const trend = (n: number) =>
      ev(`ev_t${n}`, `Rising search in India: "cold brew ${n}"`, `Google Trends, India, the last 3 months: searches for "cold brew ${n}" are up 90%, among searches related to "cafe".`, {
        taskKind: "search_trends",
        attributes: { platform: "Google Trends", country: "IN" },
      });
    const many = { ...view, evidence: [...ads, ...Array.from({ length: 8 }, (_, n) => trend(n))] } as unknown as InvestigationView;
    const shown = storyboardInput(profile, many, { language: "en-IN" }).research.evidence;
    expect(shown).toHaveLength(24);
    expect(shown.filter((e) => e.kind === "search_trends").map((e) => e.id)).toEqual(["ev_t0", "ev_t1", "ev_t2", "ev_t3", "ev_t4", "ev_t5"]);
    expect(shown.slice(0, 18).every((e) => e.kind === "comparable_ads")).toBe(true);
    expect(shown[18]).toMatchObject({ kind: "search_trends", platform: "Google Trends" });
    // a hook that quotes the rising search verifies against its card
    const byId = new Map(many.evidence.map((e) => [e.id, e]));
    expect(verifyClaim({ text: "Cold brew searches are rising", source: "evidence", evidenceId: "ev_t0", quote: 'searches for "cold brew 0" are up 90%' }, byId, profile)).toMatchObject({ evidenceId: "ev_t0" });
  });
});

describe("verifyClaim: a claim is kept only if its words are in what it cites", () => {
  const byId = new Map(view.evidence.map((e) => [e.id, e]));
  it("accepts evidence and customer-voice quotes that are really there", () => {
    expect(verifyClaim({ text: "t", source: "evidence", evidenceId: "ev_2", quote: "Free oat milk every Monday" }, byId, profile)).toMatchObject({ source: "evidence", evidenceId: "ev_2" });
    expect(verifyClaim({ text: "t", source: "customer_voice", quote: "the SERVICE was very slow!" }, byId, profile)).toMatchObject({ source: "customer_voice" });
  });
  it("rejects invented words, a quote from a different card, a missing card, a quote that is only in a review the profile did not keep, and unknown sources", () => {
    expect(verifyClaim({ text: "t", source: "evidence", evidenceId: "ev_1", quote: "free oat milk every Monday" }, byId, profile)).toBeUndefined(); // that is ev_2
    expect(verifyClaim({ text: "t", source: "evidence", evidenceId: "ev_1", quote: "steeped for 48 hours" }, byId, profile)).toBeUndefined();
    expect(verifyClaim({ text: "t", source: "evidence", evidenceId: "ev_404", quote: "steeped for 18 hours" }, byId, profile)).toBeUndefined();
    expect(verifyClaim({ text: "t", source: "evidence", quote: "steeped for 18 hours" }, byId, profile)).toBeUndefined();
    expect(verifyClaim({ text: "t", source: "customer_voice", quote: "Best parking in the whole city, hands down" }, byId, profile)).toBeUndefined();
    expect(verifyClaim({ text: "t", source: "wikipedia", quote: "steeped for 18 hours" }, byId, profile)).toBeUndefined();
  });
});

describe("buildStoryboard", () => {
  it("keeps Scout's own concept when the owner asked for nothing, and the owner's words when they did", async () => {
    const proposal = { ...GOOD, concept: "A regular bets the coffee can't beat home." };
    expect((await build(proposal)).idea).toBe("A regular bets the coffee can't beat home.");
    expect((await build(proposal, { idea: "winter menu" })).idea).toBe("winter menu");
    expect((await build(GOOD)).idea).toBe("find cafe ads that lead with a story");
    expect((await build({ ...GOOD, concept: "Get fair skin with coffee" })).idea).toBe("find cafe ads that lead with a story");
  });

  it("hands the business's photos to the writer", async () => {
    const write = vi.fn(async () => GOOD);
    const photos = [{ mimeType: "image/jpeg" as const, bytes: Buffer.from("shop") }];
    await build(GOOD, { model: { name: "stub", write }, photos });
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ language: "en-IN" }), photos);
  });

  it("makes the move's hook the first line, shows it to the model, and drops the claims hung on the replaced line", async () => {
    const m = model(GOOD);
    const sb = await buildStoryboard({ projectId: "p", profile, view, model: m, hook: "  best filter coffee  ", now: () => new Date("2026-11-30T05:00:00Z") });
    expect(m.seen[0]!.hook).toBe("best filter coffee");
    expect(sb.shots[0]).toMatchObject({ n: 1, beat: "hook", voiceover: "best filter coffee", claims: [] });
    expect(sb.shots[1]!.voiceover).toBe("Line for problem"); // the rest is the model's
    expect(sb.grounding.verified).toBe(2); // the hook line's claim left with the replaced line
  });

  it("without a hook the model's opening stands", async () => {
    const sb = await build(GOOD);
    expect(sb.shots[0]!.voiceover).toBe("Busy Sunday? We saw you waiting.");
  });

  it("with no language picked, writes in the language the owner asked for the research in", async () => {
    const asked = { ...view, revision: { ...view.revision, said: { text: "Diwali gift hamper reel", lang: "hi-IN", channel: "unknown" } } } as InvestigationView;
    const m = model(GOOD);
    const sb = await buildStoryboard({ projectId: "p", profile, view: asked, model: m, now: () => new Date("2026-11-30T05:00:00Z") });
    expect(sb.language).toBe("hi-IN");
    expect(m.seen[0]!.language).toBe("hi-IN");
    // an explicit choice still wins, and with nothing known it stays English
    expect((await buildStoryboard({ projectId: "p", profile, view: asked, model: model(GOOD), language: "en-IN" })).language).toBe("en-IN");
    expect((await build(GOOD)).language).toBe("en-IN");
  });

  it("builds a valid storyboard and counts the claims that survived", async () => {
    const m = model(GOOD);
    const sb = await buildStoryboard({ projectId: "p", profile, view, model: m, language: "hi-IN", idea: "fix the Sunday wait", now: () => new Date("2026-11-30T05:00:00Z") });
    expect(Storyboard.safeParse(sb).success).toBe(true);
    expect(sb).toMatchObject({ projectId: "p", investigationId: "inv_1", revision: 1, profileId: "bp_1", title: "The slow-service fix", language: "hi-IN", idea: "fix the Sunday wait", grounding: { verified: 3, dropped: 0 } });
    expect(sb.shots.map((s) => [s.n, s.beat])).toEqual([[1, "hook"], [2, "problem"], [3, "product"], [4, "cta"]]);
    // The closing band always names the business, so a muted viewer knows whom to visit.
    expect(sb.shots[3]!.onScreenText).toBe("Masala & Co. Café · Order ahead on WhatsApp");
    expect(m.seen[0]!.language).toBe("hi-IN");
  });

  it("puts the business name on the closing band only when the writer left it out", () => {
    const shots = [
      { n: 1, beat: "hook" as const, seconds: 3, visual: "v", voiceover: "a", claims: [] },
      { n: 2, beat: "cta" as const, seconds: 5, visual: "v", voiceover: "b", claims: [], onScreenText: "MASALA & CO. CAFE, Indiranagar" },
    ];
    expect(withBusinessName(shots, "Masala & Co. Cafe")).toBe(shots);
    expect(withBusinessName([shots[0]!, { ...shots[1]!, onScreenText: undefined }], "Masala & Co. Cafe").at(-1)!.onScreenText).toBe("Masala & Co. Cafe");
    expect(withBusinessName([shots[0]!, { ...shots[1]!, onScreenText: "x".repeat(70) }], "Masala & Co. Cafe").at(-1)!.onScreenText).toBe("Masala & Co. Cafe");
    expect(withBusinessName(shots, "  ")).toBe(shots);
  });

  it("throws away a claim it cannot verify, and says so", async () => {
    const sb = await build({
      shots: [
        shot("hook", { claims: [{ text: "Customers say the coffee is cold", source: "customer_voice", quote: "The coffee arrived cold" }, { text: "Slow service", source: "customer_voice", quote: "The service was very slow" }] }),
        shot("problem", { claims: [{ text: "A rival gives free coffee", source: "evidence", evidenceId: "ev_1", quote: "free coffee for everyone" }] }),
        shot("product"),
        shot("cta"),
      ],
    });
    expect(sb.grounding).toEqual({ verified: 1, dropped: 2 });
    expect(sb.shots[0]!.claims.map((c) => c.quote)).toEqual(["The service was very slow"]);
    expect(sb.shots[1]!.claims).toEqual([]); // the shot stays: its creative copy was never a claim
  });

  it("cannot be grounded in a card the investigation excluded", async () => {
    const sb = await build({ shots: [shot("hook", { claims: [{ text: "A premium rival", source: "evidence", evidenceId: "ev_3", quote: "Premium single-origin at ₹900 a cup" }] }), shot("problem"), shot("cta")] });
    expect(sb.grounding).toEqual({ verified: 0, dropped: 1 });
  });

  it("renumbers, clamps seconds, skips unusable shots, caps at 8 shots, and falls back to a title", async () => {
    const sb = await build({ shots: [shot("hook", { seconds: 99 }), { beat: "problem", visual: "", voiceover: "" }, shot("product", { seconds: 0 }), shot("cta", { seconds: undefined }), ...Array.from({ length: 9 }, () => shot("proof"))] }, { idea: "winter menu" });
    expect(sb.shots).toHaveLength(8);
    expect(sb.shots.map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(sb.shots.map((s) => s.seconds).slice(0, 4)).toEqual([15, 1, 4, 4]);
    expect(sb.title).toBe("Masala & Co. Café: winter menu");
  });

  it("refuses to pretend: too few usable shots, junk output, or an unreachable model is an error", async () => {
    await expect(build({ shots: [shot("hook"), shot("cta")] })).rejects.toBeInstanceOf(StoryboardError);
    await expect(build({ shots: [{ beat: "hook" }, { beat: "problem" }, { beat: "cta" }] })).rejects.toThrow(/usable/);
    await expect(build("not json")).rejects.toThrow(/did not return/);
    await expect(build({ shots: "no" })).rejects.toThrow(/did not return/);
    await expect(buildStoryboard({ projectId: "p", profile, view, model: { name: "boom", write: async () => { throw new Error("down"); } } })).rejects.toThrow(/could not be reached/);
  });
});

describe("readProposal and buildStoryboard tolerate sloppy model output", () => {
  it("a storyboard with nulls and malformed claims is read shot by shot, never rejected whole", async () => {
    const sb = await build({
      title: null,
      shots: [
        shot("hook", { onScreenText: null, seconds: "4", claims: [{ text: "Slow when busy", source: "customer_voice", quote: "The service was very slow" }, { text: "no quote", source: "evidence" }, "garbage", null] }),
        shot("problem", { visual: "A busy café", seconds: null }),
        shot("product"),
        { beat: null, voiceover: "no beat" },
        shot("cta", { claims: null }),
      ],
    });
    expect(sb.shots).toHaveLength(4);
    expect(sb.shots[0]!.seconds).toBe(4);
    expect(sb.grounding).toEqual({ verified: 1, dropped: 3 }); // the three malformed claims count as dropped
    expect(sb.title).toBe("Masala & Co. Café: find cafe ads that lead with a story");
  });

  it("returns undefined for an answer that is not a storyboard", () => {
    for (const raw of [null, "text", 5, [], {}, { shots: "no" }]) expect(readProposal(raw)).toBeUndefined();
  });
});

describe("repair pass: a dropped claim must not leave the line that asserted it", () => {
  /** A model that answers from a list, in order, and records every input it was shown. */
  const sequence = (...answers: unknown[]): StoryboardModel & { seen: StoryboardInput[] } => {
    const seen: StoryboardInput[] = [];
    return { name: "seq", seen, async write(i) { seen.push(i); const a = answers[Math.min(seen.length - 1, answers.length - 1)]; if (a instanceof Error) throw a; return a; } };
  };
  const bad = { text: "Customers come back for the food", source: "customer_voice", quote: "They said the food is why they return" }; // not in the reviews
  const good = { text: "Customers find service slow when busy", source: "customer_voice", quote: "The service was very slow" };
  const first = { title: "v1", shots: [shot("hook", { claims: [bad] }), shot("problem"), shot("cta")] };
  const fixed = { title: "v2", shots: [shot("hook", { claims: [good] }), shot("problem"), shot("cta")] };

  it("asks once with the unverified claims and the previous draft, and keeps the corrected storyboard", async () => {
    const m = sequence(first, fixed);
    const sb = await buildStoryboard({ projectId: "p", profile, view, model: m });
    expect(m.seen).toHaveLength(2);
    expect(m.seen[0]!.repair).toBeUndefined();
    expect(m.seen[1]!.repair).toEqual({
      dropped: [{ shot: 1, claim: "Customers come back for the food" }],
      previous: [{ n: 1, beat: "hook", visual: "A hook frame", voiceover: "Line for hook" }, { n: 2, beat: "problem", visual: "A problem frame", voiceover: "Line for problem" }, { n: 3, beat: "cta", visual: "A cta frame", voiceover: "Line for cta" }],
    });
    expect(sb.title).toBe("v2");
    expect(sb.grounding).toEqual({ verified: 1, dropped: 0 });
  });

  it("keeps the first draft, and says so, when the repair is no better or fails", async () => {
    const warnings: string[] = [];
    const worse = sequence(first, first);
    expect((await buildStoryboard({ projectId: "p", profile, view, model: worse, onWarn: (w) => warnings.push(w) })).title).toBe("v1");
    const down = sequence(first, new Error("gateway down"));
    expect((await buildStoryboard({ projectId: "p", profile, view, model: down, onWarn: (w) => warnings.push(w) })).grounding).toEqual({ verified: 0, dropped: 1 });
    expect(warnings).toEqual(["storyboard repair did not reduce unverified claims (1 -> 1); kept the first draft", "storyboard repair failed: The writing model could not be reached."]);
  });

  it("does not ask again when everything verified, and can be switched off", async () => {
    const clean = sequence(fixed);
    await buildStoryboard({ projectId: "p", profile, view, model: clean });
    expect(clean.seen).toHaveLength(1);
    const off = sequence(first, fixed);
    expect((await buildStoryboard({ projectId: "p", profile, view, model: off, repair: false })).title).toBe("v1");
    expect(off.seen).toHaveLength(1);
  });
});

describe("the reel from the Gali Report (STREET-03)", () => {
  const review = "Staff were warm, the filter coffee was perfect and the music was not too loud.";
  const rivals = ["Kaapi Katte Café", "Nimbu Café", "Filter House Indiranagar"];
  const sequence = (...answers: unknown[]): StoryboardModel & { seen: StoryboardInput[] } => {
    const seen: StoryboardInput[] = [];
    return { name: "seq", seen, async write(i) { seen.push(i); return answers[Math.min(seen.length - 1, answers.length - 1)]; } };
  };
  const reel = (m: StoryboardModel, extra: Record<string, unknown> = {}) =>
    buildStoryboard({ projectId: "p", profile, view, model: m, hook: "filter coffee", now: () => new Date("2026-12-05T05:00:00Z"), ...extra });

  it("hookInReview: the hook's words are in the review, in order, even with filler words between them", () => {
    expect(hookInReview("filter coffee", review)).toBe(true);
    expect(hookInReview("service slow", "Too crowded on weekends and the service is slow when it is busy.")).toBe(true);
    expect(hookInReview("coffee filter", review)).toBe(false);
    expect(hookInReview("plum cake", review)).toBe(false);
  });

  it("rivalNames: what a script could call each rival, without generic names, one-word leftovers or the shop itself", () => {
    expect(rivalNames(["Kaapi Katte Café", "Nimbu Café", "Filter House Indiranagar", "The Ragi Room", "Glen's Bakehouse - HSR Layout", "Bakery", "The Cake Shop", "Masala & Co. Café, Indiranagar", "Abc"], "Masala & Co. Café", "100 Feet Road, Indiranagar, Bengaluru"))
      .toEqual(["kaapi katte café", "kaapi katte", "nimbu café", "filter house indiranagar", "filter house", "the ragi room", "ragi room", "glen s bakehouse", "glen s"]);
    const names = rivalNames(rivals, "Masala & Co. Café", "Indiranagar");
    expect(namedRival(["Unlike Kaapi Katte, we brew to order."], names)).toBe("kaapi katte");
    expect(namedRival(["Nimbu chai, fresh every morning"], names)).toBeUndefined(); // "nimbu" alone is lemon, not the rival
  });

  it("the hook keeps the real review its words come from, as a customer_voice claim", async () => {
    const sb = await reel(model(GOOD), { hookQuote: review });
    expect(sb.shots[0]).toMatchObject({ beat: "hook", voiceover: "filter coffee", claims: [{ source: "customer_voice", quote: review }] });
    expect(sb.grounding.verified).toBe(3); // the replaced line's claim left, the review's came in
    expect(Storyboard.safeParse(sb).success).toBe(true);
  });

  it("a hook not found in its review keeps no claim, and says so", async () => {
    const warnings: string[] = [];
    const sb = await reel(model(GOOD), { hook: "plum cake", hookQuote: review, onWarn: (w: string) => warnings.push(w) });
    expect(sb.shots[0]!.claims).toEqual([]);
    expect(warnings).toContain("the move's hook was not found in its review excerpt; kept the hook without a claim");
  });

  it("tells the model which shops not to name, sends a shot that names one back, and keeps the rewrite", async () => {
    const named = { title: "v1", shots: [shot("hook"), shot("problem", { voiceover: "Unlike Kaapi Katte, we brew to order." }), shot("product"), shot("cta")] };
    const clean = { title: "v2", shots: [shot("hook"), shot("problem", { voiceover: "We brew every cup to order." }), shot("product"), shot("cta")] };
    const m = sequence(named, clean);
    const sb = await reel(m, { avoidNames: rivals });
    expect(m.seen[0]!.avoid).toEqual(rivals);
    expect(m.seen[1]!.repair!.dropped).toEqual([{ shot: 2, claim: 'names another business ("kaapi katte"): rewrite the shot without naming it' }]);
    expect(sb.title).toBe("v2");
  });

  it("drops a shot that still names a rival after the rewrite, and the hook shot only loses its on-screen text", async () => {
    const stubborn = { title: "v1", shots: [shot("hook", { onScreenText: "Better than Nimbu Café" }), shot("problem", { voiceover: "Unlike Kaapi Katte, we brew to order.", claims: [{ text: "Slow service", source: "customer_voice", quote: "The service was very slow" }] }), shot("product"), shot("proof"), shot("cta")] };
    const sb = await reel(sequence(stubborn, stubborn), { avoidNames: rivals });
    expect(sb.shots.map((s) => [s.n, s.beat])).toEqual([[1, "hook"], [2, "product"], [3, "proof"], [4, "cta"]]);
    expect(sb.shots[0]!.onScreenText).toBeUndefined();
    expect(sb.grounding).toEqual({ verified: 0, dropped: 1 }); // the dropped shot's claim is counted as dropped
    expect(JSON.stringify(sb.shots)).not.toMatch(/Kaapi|Nimbu/);
  });

  it("keeps the move's hook first when its visual names a rival: the picture is replaced, the shot and its review stay", async () => {
    const outside = { title: "v1", shots: [shot("hook", { visual: "A cup of coffee outside Kaapi Katte" }), shot("problem"), shot("product"), shot("proof"), shot("cta")] };
    const sb = await reel(sequence(outside, outside), { avoidNames: rivals, hookQuote: review, idea: "filter coffee for Christmas" });
    expect(sb.shots.map((s) => s.beat)).toEqual(["hook", "problem", "product", "proof", "cta"]);
    expect(sb.shots[0]).toMatchObject({ voiceover: "filter coffee", visual: "A close-up of filter coffee for Christmas, served in the shop, warm natural light", claims: [{ source: "customer_voice", quote: review }] });
    expect(JSON.stringify(sb.shots)).not.toMatch(/Kaapi/);
  });

  it("refuses a hook that itself names a rival instead of shipping a reel without its opening", async () => {
    const plain = { shots: [shot("hook"), shot("problem"), shot("product"), shot("cta")] };
    await expect(reel(model(plain), { hook: "better than kaapi katte", avoidNames: rivals })).rejects.toThrow(/hook names another shop/);
  });

  it("refuses rather than ship fewer than 3 shots once rival-naming shots are gone", async () => {
    const all = { shots: [shot("hook"), shot("problem", { voiceover: "Kaapi Katte is slow" }), shot("cta", { voiceover: "Skip Kaapi Katte" })] };
    await expect(reel(sequence(all, all), { avoidNames: rivals })).rejects.toThrow(/naming another shop/);
  });
});

describe("buildStoryboard: Indian casting", () => {
  const reel = (m: StoryboardModel, over: Record<string, unknown> = {}) => buildStoryboard({ projectId: "p", profile, view, model: m, ...over });
  const seq = (...proposals: unknown[]): StoryboardModel & { seen: StoryboardInput[] } => {
    const seen: StoryboardInput[] = [];
    let i = 0;
    return { name: "seq", seen, async write(input) { seen.push(input); return proposals[Math.min(i++, proposals.length - 1)]; } };
  };
  const clean = { title: "ok", shots: [shot("hook"), shot("problem"), shot("product"), shot("cta")] };

  it("sends every request the direction: Indian cast, the shop's city, the pace", async () => {
    const m = seq(clean);
    await reel(m);
    expect(m.seen[0]!.direction.cast).toMatch(/Indian people .* wheatish to deep brown, never lightened/);
    expect(m.seen[0]!.direction.pace).toMatch(/2\.6 spoken words a second/);
    const withCity = storyboardInput({ ...profile, location: { city: "Jaipur" } } as typeof profile, view, { language: "en-IN" });
    expect(withCity.direction.place).toBe("Jaipur, India");
    expect(storyboardInput(profile, view, { language: "en-IN" }).direction.place).toBe("an Indian city");
  });

  it("sends a draft that asks for fair skin back for a rewrite, with its visual, and keeps the rewrite", async () => {
    const fair = { title: "fair", shots: [shot("hook"), shot("problem", { visual: "A woman with glowing fair skin holds the cream" }), shot("product"), shot("cta")] };
    const fixed = { title: "fixed", shots: [shot("hook"), shot("problem", { visual: "A woman with wheatish skin holds the cream" }), shot("product"), shot("cta")] };
    const m = seq(fair, fixed);
    const sb = await reel(m);
    expect(m.seen).toHaveLength(2);
    expect(m.seen[1]!.repair!.dropped[0]).toMatchObject({ shot: 2 });
    expect(m.seen[1]!.repair!.dropped[0]!.claim).toMatch(/fair or lighter skin \("glowing fair"\)/);
    expect(m.seen[1]!.repair!.previous[1]!.visual).toMatch(/glowing fair skin/);
    expect(sb.title).toBe("fixed");
  });

  it("neutralises a visual and drops an on-screen text that still ask for lighter skin after the rewrite", async () => {
    const stubborn = { title: "s", shots: [shot("hook"), shot("problem", { visual: "Close-up of fair-skinned hands", onScreenText: "Skin whitening in 7 days" }), shot("product"), shot("cta")] };
    const sb = await reel(seq(stubborn, stubborn), { idea: "a face cream" });
    expect(sb.shots[1]!.visual).toBe("People of different Indian skin tones, natural light, in the shop: a face cream");
    expect(sb.shots[1]!.onScreenText).toBeUndefined();
  });

  it("never copies casting-failing wording from the owner's idea into the replacement picture", async () => {
    const stubborn = { title: "s", shots: [shot("hook"), shot("problem", { visual: "A woman with lighter skin holds the cream" }), shot("product"), shot("cta")] };
    const sb = await reel(seq(stubborn, stubborn), { idea: "skin whitening cream for summer" });
    expect(sb.shots[1]!.visual).toBe("People of different Indian skin tones, natural light, in the shop: the offering in use");
    expect(castingProblems(...sb.shots.flatMap((s) => [s.visual, s.voiceover, s.onScreenText]))).toEqual([]);
  });

  it("keeps a clean idea in the replacement picture, and keeps the hook's neutral picture clean too", async () => {
    const stubborn = { title: "s", shots: [shot("hook"), shot("problem", { visual: "Fair-skinned hands" }), shot("product"), shot("cta")] };
    expect((await reel(seq(stubborn, stubborn), { idea: "filter coffee" })).shots[1]!.visual).toBe("People of different Indian skin tones, natural light, in the shop: filter coffee");
    const outside = { title: "o", shots: [shot("hook", { visual: "Outside Kaapi Katte Café" }), shot("problem"), shot("product"), shot("cta")] };
    const sb = await reel(seq(outside, outside), { idea: "whitening cream for the face", hook: "Busy Sunday?", avoidNames: ["Kaapi Katte Café"] });
    expect(sb.shots[0]!.visual).toBe("A close-up of the offering, served in the shop, warm natural light");
  });

  it("does not mistake clothing or décor lighter than the skin for a skin-lightening request", async () => {
    const ok = { title: "ok", shots: [shot("hook"), shot("problem", { visual: "An Indian owner with deep brown skin wears a lighter kurta" }), shot("product"), shot("cta")] };
    const m = seq(ok);
    const sb = await reel(m);
    expect(m.seen).toHaveLength(1); // no repair pass
    expect(sb.shots[1]!.visual).toBe("An Indian owner with deep brown skin wears a lighter kurta");
    await expect(reel(seq(clean), { hook: "Her skin wears a lighter kurta" })).resolves.toBeTruthy();
  });

  it("refuses a comparative hook too", async () => {
    await expect(reel(seq(clean), { hook: "Get lighter skin in seven days" })).rejects.toThrow(/won't put it in a reel/);
  });

  it("drops a shot whose voice-over asks for fairness, renumbering the rest", async () => {
    const stubborn = { title: "s", shots: [shot("hook"), shot("problem", { voiceover: "गोरापन पाइए" }), shot("product"), shot("proof"), shot("cta")] };
    const sb = await reel(seq(stubborn, stubborn));
    expect(sb.shots.map((s) => s.n)).toEqual([1, 2, 3, 4]);
    expect(sb.shots.map((s) => s.beat)).toEqual(["hook", "product", "proof", "cta"]);
  });

  it("refuses a hook that itself asks for fair skin", async () => {
    await expect(reel(seq(clean), { hook: "Get fair skin in seven days" })).rejects.toThrow(/won't put it in a reel/);
  });
});


describe("cast: one presenter, written once (0.27.0)", () => {
  const cast = { presenter: "a woman of about 32, medium build, wheatish skin, hair in a low bun, a mustard cotton kurta, a steel watch", voice: "warm Indian woman, early 30s, brisk and friendly, light Bengaluru accent" };

  it("keeps the writer's cast on the board, and reads none from a half-written one", async () => {
    expect((await build({ ...GOOD, cast })).cast).toEqual(cast);
    expect((await build({ ...GOOD, cast: { presenter: cast.presenter } })).cast).toBeUndefined();
    expect(readProposal({ ...GOOD, cast: "a woman" })?.cast).toBeUndefined();
  });

  it("drops a cast that asks for lighter skin, rather than repeating it in every shot", async () => {
    const sb = await build({ ...GOOD, cast: { ...cast, presenter: "a woman of about 30 with fair skin and a red saree" } });
    expect(sb.cast).toBeUndefined();
  });
});
