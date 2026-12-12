import { describe, expect, it } from "vitest";
import { BusinessProfile, type InvestigationView } from "@scout/contracts";
import { COPY_HOOKS, FACT_HOOKS, STORY_FORMATS, buildStoryboard, checkStoryboard, chooseHook, renderCraftRules, sparks, storyboardInput, type StoryboardModel } from "@scout/creative";

const profile = BusinessProfile.parse({
  id: "bp_1", projectId: "p", name: "Masala & Co. Café", category: "cafe", offerings: ["filter coffee", "masala chai"], languages: ["English"],
  customerVoice: [{ theme: "coffee", sentiment: "positive", quotes: [{ text: "The filter coffee here is the best I have had", source: "Google review" }] }],
  createdAt: "2026-11-30T00:00:00Z", updatedAt: "2026-11-30T00:00:00Z",
});
const view = {
  investigation: { id: "inv_1", projectId: "p", title: "Cafe ads", activeRevision: 1, createdAt: "", updatedAt: "" },
  revision: { number: 1, parentNumber: null, summary: [], plan: [], scope: { objective: "cafe ads", market: "IN", category: "cafe", topics: [], brandOrigin: "any", currency: "INR", exclude: [] } },
  revisions: [], evidence: [], insights: [],
} as unknown as InvestigationView;

const shot = (beat: string, over: Record<string, unknown> = {}) => ({ beat, seconds: 3, visual: `A ${beat} frame`, voiceover: `Line for ${beat}`, claims: [], ...over });
const hook = (voiceover: string, over: Record<string, unknown> = {}) => ({ lever: "a guess", voiceover, visual: "A closed tin on the counter.", onScreenText: null, ...over });
const proposal = (over: Record<string, unknown> = {}) => ({
  title: "First pour",
  concept: "Guess what goes into the cup first.",
  shots: [shot("hook", { voiceover: "Which goes in first?" }), shot("product"), shot("proof"), shot("cta")],
  ...over,
});
const model = (p: unknown): StoryboardModel => ({ name: "stub", async write() { return p; } });
const build = (p: unknown, extra: Record<string, unknown> = {}) => buildStoryboard({ projectId: "p", profile, view, model: model(p), ...extra });

/** A repeatable stand-in for Math.random. */
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe("sparks: what keeps two reels from coming out alike", () => {
  it("draws three different formats, each with a different opening that needs no evidence", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const drawn = sparks(seeded(seed));
      expect(new Set(drawn.map((s) => s.format)).size).toBe(3);
      expect(new Set(drawn.map((s) => s.hook)).size).toBe(3);
      for (const s of drawn) {
        expect(STORY_FORMATS).toContain(s.format);
        expect(COPY_HOOKS).toContain(s.hook);
        expect(FACT_HOOKS).not.toContain(s.hook);
      }
    }
  });
  it("reaches every format and opening, and survives a random of exactly 0 or 1", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 400; seed++) for (const s of sparks(seeded(seed))) seen.add(s.format).add(s.hook);
    expect(seen.size).toBe(STORY_FORMATS.length + COPY_HOOKS.length);
    expect(sparks(() => 0)).toHaveLength(3);
    expect(sparks(() => 1).every((s) => s.format && s.hook)).toBe(true);
  });
  it("travels with every request, beside rules that name the same formats and openings", () => {
    const input = storyboardInput(profile, view, { language: "en-IN", random: seeded(7) });
    expect(input.sparks).toEqual(sparks(seeded(7)));
    const rules = renderCraftRules();
    for (const item of [...STORY_FORMATS, ...COPY_HOOKS, ...FACT_HOOKS]) expect(rules).toContain(item);
  });
});

describe("other openings and other ideas", () => {
  it("keeps up to two clean openings and two ideas", async () => {
    const sb = await build(proposal({
      hookOptions: [hook("Smell that?"), hook("What is in this tin?", { onScreenText: "Guess" }), hook("A third one?")],
      otherIdeas: ["Follow one cup to its table.", "Two friends argue at the door.", "A third idea."],
    }));
    expect(sb.hookOptions?.map((h) => h.voiceover)).toEqual(["Smell that?", "What is in this tin?"]);
    expect(sb.otherIdeas).toEqual(["Follow one cup to its table.", "Two friends argue at the door."]);
  });

  it("leaves out anything a source does not back or the reel rules forbid, without failing the reel", async () => {
    const sb = await build(
      proposal({
        hookOptions: [
          hook("Only 20 rupees today?"),
          hook("Want a free cup?"),
          hook("Better than Rival Roasters?"),
          hook("Want glowing fair skin?"),
          hook("Like and share if you agree"),
          hook("This opening line is far too long to be said inside three seconds flat"),
          hook("Which goes in first?"), // the same as the reel's own
          hook("Heard this one before?"), // used in an earlier reel
          { lever: "broken" },
          "not an object",
        ],
        otherIdeas: ["A Sunday with 50% off everything.", "A free cup for every student.", "Rival Roasters queue gives up.", "Guess what goes into the cup first.", 7],
      }),
      { avoidNames: ["Rival Roasters"], memory: { told: [], avoid: [], asked: [], usedHooks: ["Heard this one before?"], results: [] } },
    );
    expect(sb.hookOptions).toBeUndefined();
    expect(sb.otherIdeas).toBeUndefined();
    expect(sb.shots).toHaveLength(4);
  });

  it("offers no other opening when this week's move fixed the first line", async () => {
    const sb = await build(proposal({ hookOptions: [hook("Smell that?")] }), { hook: "The filter coffee is the best" });
    expect(sb.hookOptions).toBeUndefined();
  });
});

describe("chooseHook: swapping the opening", () => {
  const withClaim = proposal({
    shots: [shot("hook", { voiceover: "Best filter coffee?", claims: [{ text: "Customers praise the coffee", source: "customer_voice", quote: "The filter coffee here is the best" }] }), shot("product"), shot("proof"), shot("cta")],
    hookOptions: [hook("Smell that?"), hook("What is in this tin, do you think?", { onScreenText: "Guess" })],
  });

  it("changes the first shot only, and lists the opening it replaced", async () => {
    const before = await build(withClaim);
    const after = chooseHook(before, 1)!;
    expect(after.shots[0]).toMatchObject({ n: 1, beat: "hook", voiceover: "What is in this tin, do you think?", onScreenText: "Guess", visual: "A closed tin on the counter.", claims: [] });
    expect(after.shots.slice(1)).toEqual(before.shots.slice(1));
    expect(after.hookOptions![0]).toEqual(before.hookOptions![0]);
    expect(after.hookOptions![1]).toMatchObject({ lever: "the opening you had", voiceover: "Best filter coffee?" });
    expect(after.grounding.verified).toBe(before.grounding.verified - 1);
    expect(checkStoryboard(after).checks.find((c) => c.id === "pace")?.level).toBe("pass");
  });

  it("restores the first opening exactly, claims and timing included, when swapped back", async () => {
    const before = await build(withClaim);
    const back = chooseHook(chooseHook(before, 1)!, 1)!;
    expect(back.shots).toEqual(before.shots);
    expect(back.grounding).toEqual(before.grounding);
  });

  it("is null for an option that is not there", async () => {
    const before = await build(withClaim);
    expect(chooseHook(before, 2)).toBeNull();
    expect(chooseHook({ ...before, hookOptions: undefined }, 0)).toBeNull();
  });
});
