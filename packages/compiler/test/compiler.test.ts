import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { compile, compileRules, extract, guardModelOp, normalizeSpeech, occasionTopics, subjectFrom, tidySubject, type CompileContext, type IntentModel } from "@scout/compiler";
import { Scope, type ResearchOp } from "@scout/contracts";

const suite = JSON.parse(readFileSync(new URL("../../../evals/intent/cases.json", import.meta.url), "utf8"));
const current = { ...suite.current, scope: Scope.parse(suite.current.scope) };

function check(op: ResearchOp, exp: Record<string, unknown>) {
  expect(op.operation).toBe(exp.operation);
  if (op.operation === "create_investigation") {
    if (exp.category) expect(op.scope.category).toBe(exp.category);
    if (exp.topics) expect(op.scope.topics).toEqual(exp.topics);
    if (exp.tasks) expect([...op.requestedTasks].sort()).toEqual([...(exp.tasks as string[])].sort());
    if (exp.exclude) expect(op.scope.exclude).toEqual(exp.exclude);
  }
  if (op.operation === "revise_investigation") {
    if ("priceMax" in exp) expect(op.scopePatch.priceMax).toBe(exp.priceMax);
    if (exp.brandOrigin) expect(op.scopePatch.brandOrigin).toBe(exp.brandOrigin);
    if (exp.preserve) expect(op.preserve).toEqual(exp.preserve);
  }
  if (op.operation === "restore_revision") expect(op.targetRevision).toBe(exp.targetRevision);
  if (op.operation === "clarify") expect(op.reason).toBe(exp.reason);
  if (op.operation === "export_investigation") expect(op.format).toBe(exp.format);
}

describe("Benchmark A: intent fidelity (rules)", () => {
  for (const c of suite.cases) {
    it(c.id, () => {
      const ctx = c.withCurrent ? { current: { ...current, revision: c.currentRevision ?? 1, parentRevision: c.currentRevision ? c.currentRevision - 1 : null } } : {};
      check(compileRules(c.text, ctx), c.expect);
    });
  }
});

describe("model guard", () => {
  it("puts back a constraint the model dropped", async () => {
    const lazy: IntentModel = {
      name: "lazy",
      propose: async () => ({
        operation: "create_investigation",
        scope: { objective: "x", category: "sunscreen", topics: [], brandOrigin: "any", currency: "INR", exclude: [], market: "IN" },
        requestedTasks: ["comparable_ads"],
      }),
    };
    // a phrasing the rules can't place a category for, so the model is consulted
    const r = await compile("ads for SPF-ish stuff under ₹500 from Indian brands, not Lakmé, for the gel thing", {}, lazy);
    const g = guardModelOp("under ₹500 Indian brands not Lakmé", r.op);
    expect(g.op.operation).toBe("create_investigation");
    if (g.op.operation === "create_investigation") {
      expect(g.op.scope.priceMax).toBe(500);
      expect(g.op.scope.brandOrigin).toBe("indian");
      expect(g.op.scope.exclude).toContain("Lakmé");
    }
  });

  it("falls back to rules when the model returns junk", async () => {
    const junk: IntentModel = { name: "junk", propose: async () => ({ hello: "world" }) };
    const r = await compile("find more like this", {}, junk);
    expect(r.source).toBe("rules");
    expect(r.op.operation).toBe("clarify");
  });
});

describe("weekly move intent (MOVE-02)", () => {
  it("rules catch the spoken ask in Hinglish, English and Devanagari", () => {
    expect(compileRules("Iss hafte kya promote karu?").operation).toBe("weekly_move");
    expect(compileRules("Is hafte dukaan mein kya chalega?").operation).toBe("weekly_move");
    expect(compileRules("इस हफ्ते दुकान में क्या चलेगा?").operation).toBe("weekly_move");
    expect(compileRules("kya chalega yeh ad?").operation).not.toBe("weekly_move");
    expect(compileRules("What should I promote this week for my salon?").operation).toBe("weekly_move");
    expect(compileRules("इस हफ़्ते क्या बढ़ाना चाहिए?").operation).toBe("weekly_move");
  });

  it("needs a promote cue and a week cue together", () => {
    expect(compileRules("Promote the reel").operation).not.toBe("weekly_move");
    expect(compileRules("Is hafte ke ads dikhao").operation).not.toBe("weekly_move");
    expect(compileRules("find more like this", { capture: { id: "cap_1", title: "t", selectedText: "s" } }).operation).not.toBe("weekly_move");
  });

  it("a model may not invent the weekly move", async () => {
    const keen: IntentModel = { name: "keen", propose: async () => ({ operation: "weekly_move" }) };
    const r = await compile("Show me shampoo ads under ₹500", {}, keen);
    expect(r.op.operation).toBe("create_investigation");
    expect(r.source).toBe("rules");
  });

  it("a model may not turn the weekly move into something else", async () => {
    const off: IntentModel = {
      name: "off",
      propose: async () => ({
        operation: "create_investigation",
        scope: { objective: "x", category: "sunscreen", topics: [], brandOrigin: "any", currency: "INR", exclude: [], market: "IN" },
        requestedTasks: ["comparable_ads"],
      }),
    };
    const r = await compile("Iss hafte kya promote karu?", {}, off);
    expect(r.op.operation).toBe("weekly_move");
    expect(r.source).toBe("model+guard");
  });

  it("agreement is still the rules' op", async () => {
    const same: IntentModel = { name: "same", propose: async () => ({ operation: "weekly_move" }) };
    const r = await compile("iss hafte kya promote karein", {}, same);
    expect(r.op.operation).toBe("weekly_move");
    expect(r.source).toBe("model+guard");
    expect(r.repairs).toEqual([]);
  });
});

describe("speech normalisation (Hindi / Devanagari)", () => {
  it("leaves English and Roman Hinglish untouched", () => {
    for (const s of ["only show things under 1.5k", "500 rupees se kam wale products dikhao", ""]) expect(normalizeSpeech(s)).toBe(s);
  });
  it("converts Devanagari digits and Hindi number words", () => {
    expect(normalizeSpeech("₹५०० से कम")).toContain("500");
    expect(normalizeSpeech("पाँच सौ रुपये")).toContain("500 rupees");
    expect(normalizeSpeech("डेढ़ हज़ार रुपये")).toContain("1500 rupees");
    expect(normalizeSpeech("ढाई सौ रुपये")).toContain("250 rupees");
    expect(normalizeSpeech("एक हज़ार पाँच सौ रुपये")).toContain("1500 rupees");
    expect(normalizeSpeech("सौ रुपये")).toContain("100 rupees");
  });
  it("does not read the verb 'दो' (give) as the number two", () => {
    expect(normalizeSpeech("कस्टमर रिसर्च रहने दो")).not.toMatch(/\b2\b/);
    expect(normalizeSpeech("कीमत की सीमा हटा दो")).not.toMatch(/\b2\b/);
  });
  it("tells 'से कम' (under) from 'कम से कम' (at least)", () => {
    expect(normalizeSpeech("कम से कम ५०० रुपये")).toContain("at least");
    expect(normalizeSpeech("५०० रुपये से कम")).toContain("se kam");
  });
  it("does not trust inherited object keys as number words", () => {
    expect(normalizeSpeech("constructor toString सौ")).toContain("100");
  });
});

describe("AI-native compile: the model proposes, the rules verify", () => {
  const rev2 = { current: { ...current, revision: 2, parentRevision: 1 } };
  const stub = (proposal: unknown): IntentModel => ({ name: "stub", propose: async () => proposal });
  const scope = (over: Record<string, unknown> = {}) => ({ objective: "x", market: "IN", category: "sunscreen", topics: [], brandOrigin: "any", currency: "INR", exclude: [], ...over });

  it("uses the model's operation when rules could not place the request", async () => {
    const r = await compile("ads for SPF-ish stuff for the gel thing", {}, stub({ operation: "create_investigation", scope: scope({ category: "sunscreen gel" }), requestedTasks: ["comparable_ads"] }));
    expect(r.source).toMatch(/model/);
    expect(r.op.operation).toBe("create_investigation");
  });

  it("asks the model first even when the rules could answer, then verifies the result", async () => {
    const r = await compile("only show things under 1.5k", rev2, stub({ operation: "revise_investigation", baseRevision: 2, scopePatch: { priceMax: 1500 }, preserve: [], requestedTasks: [] }));
    expect(r.source).toBe("model");
    expect(r.op.operation === "revise_investigation" && r.op.scopePatch.priceMax).toBe(1500);
  });

  it("puts back a price the model got wrong, and the revision the conversation is on", async () => {
    const r = await compile("only show things under 1.5k", rev2, stub({ operation: "revise_investigation", baseRevision: 7, scopePatch: { priceMax: 150 }, preserve: [], requestedTasks: [] }));
    expect(r.source).toBe("model+guard");
    expect(r.repairs.join(",")).toMatch(/priceMax=1500/);
    expect(r.repairs.join(",")).toMatch(/baseRevision=2/);
    if (r.op.operation === "revise_investigation") expect(r.op.baseRevision).toBe(2);
  });

  it("restores 'keep the customer research' if the model dropped it, and does not also re-run it", async () => {
    const r = await compile("Actually, focus on products below ₹500, but keep the earlier customer research.", rev2, stub({ operation: "revise_investigation", baseRevision: 2, scopePatch: { priceMax: 500 }, preserve: [], requestedTasks: ["consumer_discussions", "price_check"] }));
    if (r.op.operation !== "revise_investigation") throw new Error("expected revise");
    expect(r.op.preserve).toEqual(["consumer_discussions"]);
    expect(r.op.requestedTasks).toEqual(["price_check"]);
  });

  it("does not let the model turn a restore into something else", async () => {
    const r = await compile("go back to the original investigation", rev2, stub({ operation: "create_investigation", scope: scope(), requestedTasks: ["comparable_ads"] }));
    expect(r.op.operation).toBe("restore_revision");
    expect(r.repairs.join(",")).toMatch(/operation=restore_revision/);
  });

  it("does not let the model turn an export into something else", async () => {
    const r = await compile("send the brief to Google Docs", rev2, stub({ operation: "revise_investigation", baseRevision: 2, scopePatch: {}, preserve: [], requestedTasks: [] }));
    expect(r.op.operation).toBe("export_investigation");
  });

  it("keeps the rules' category name when the model words it differently", async () => {
    const r = await compile("Find sunscreen ads for white cast", {}, stub({ operation: "create_investigation", scope: scope({ category: "sun cream" }), requestedTasks: ["comparable_ads"] }));
    if (r.op.operation !== "create_investigation") throw new Error("expected create");
    expect(r.op.scope.category).toBe("sunscreen");
  });

  it("will not create while an investigation is open, nor revise when none is", async () => {
    const create = stub({ operation: "create_investigation", scope: scope(), requestedTasks: ["comparable_ads"] });
    expect((await compile("only under 500", rev2, create)).source).toBe("rules");
    const revise = stub({ operation: "revise_investigation", baseRevision: 1, scopePatch: { priceMax: 500 }, preserve: [], requestedTasks: [] });
    expect((await compile("find sunscreen ads", {}, revise)).source).toBe("rules");
  });

  it("prefers a concrete rules operation over a model 'clarify'", async () => {
    const r = await compile("Find sunscreen ads for white cast", {}, stub({ operation: "clarify", reason: "unsupported", question: "What?", options: [] }));
    expect(r.op.operation).toBe("create_investigation");
  });

  it("takes the model's question when both cannot proceed (it is worded in the user's language)", async () => {
    const q = "आप किस प्रोडक्ट की बात कर रहे हैं?";
    const r = await compile("find more like this", {}, stub({ operation: "clarify", reason: "ambiguous_reference", question: q, options: [] }));
    expect(r.op.operation === "clarify" && r.op.question).toBe(q);
  });

  it("keeps conflicting constraints under the rules' control", async () => {
    const r = await compile("show sunscreens above ₹800 and under ₹500", {}, stub({ operation: "create_investigation", scope: scope({ priceMax: 500 }), requestedTasks: ["comparable_ads"] }));
    expect(r.op.operation === "clarify" && r.op.reason).toBe("conflicting_constraints");
  });

  it("falls back to the rules when the model throws or returns junk", async () => {
    const boom: IntentModel = { name: "boom", propose: async () => { throw new Error("down"); } };
    expect((await compile("Find sunscreen ads for white cast", {}, boom)).source).toBe("rules");
    expect((await compile("Find sunscreen ads for white cast", {}, stub("not json"))).source).toBe("rules");
  });
});

describe("AI-native guard: what the user said outranks what the model inferred", () => {
  const rev2 = { current: { ...current, revision: 2, parentRevision: 1 } };
  const stub = (proposal: unknown): IntentModel => ({ name: "stub", propose: async () => proposal });

  it("drops a model-invented 'preserve' when the user never said to keep anything", async () => {
    const r = await compile("ab sirf sticky feel ke complaints dekho", rev2, stub({ operation: "revise_investigation", baseRevision: 2, scopePatch: { topics: ["sticky feel"] }, preserve: ["comparable_ads", "consumer_discussions"], requestedTasks: [] }));
    if (r.op.operation !== "revise_investigation") throw new Error("expected revise");
    expect(r.op.preserve).toEqual([]);
    expect(r.op.requestedTasks).toContain("consumer_discussions");
    expect(r.repairs.join(",")).toMatch(/preserve dropped/);
  });

  it("puts back an exclusion and a topic the model missed", async () => {
    const r = await compile("Lakmé ko hata do aur sticky feel dekho", rev2, stub({ operation: "revise_investigation", baseRevision: 2, scopePatch: {}, preserve: [], requestedTasks: [] }));
    if (r.op.operation !== "revise_investigation") throw new Error("expected revise");
    expect(r.op.scopePatch.exclude).toEqual(["Lakmé"]);
    expect(r.op.scopePatch.topics).toEqual(["sticky feel"]);
  });

  it("does not duplicate a topic the model already phrased more fully", async () => {
    const r = await compile("sticky feel dekho", rev2, stub({ operation: "revise_investigation", baseRevision: 2, scopePatch: { topics: ["sticky feel complaints"] }, preserve: [], requestedTasks: [] }));
    if (r.op.operation !== "revise_investigation") throw new Error("expected revise");
    expect(r.op.scopePatch.topics).toEqual(["sticky feel complaints"]);
  });

  it("honours 'keep' when the user did say it, and keeps already-excluded brands when adding one", async () => {
    const withExcl = { current: { ...rev2.current, scope: { ...rev2.current.scope, exclude: ["Neutrogena"] } } };
    const r = await compile("Lakmé hatao, customer research rehne do", withExcl, stub({ operation: "revise_investigation", baseRevision: 2, scopePatch: { exclude: ["Lakmé"] }, preserve: ["consumer_discussions"], requestedTasks: [] }));
    if (r.op.operation !== "revise_investigation") throw new Error("expected revise");
    expect(r.op.preserve).toEqual(["consumer_discussions"]);
    expect(r.op.scopePatch.exclude?.sort()).toEqual(["Lakmé", "Neutrogena"]);
  });

  it("the rules alone understand 'X ko hata do' as an exclusion", () => {
    const op = compileRules("Lakmé ko hata do", rev2);
    expect(op.operation).toBe("revise_investigation");
    if (op.operation === "revise_investigation") expect(op.scopePatch.exclude).toEqual(["Lakmé"]);
  });
});

describe("amounts: a comma and a following word are not 'thousands'", () => {
  const rev1 = { current: { ...current, revision: 1, parentRevision: null } };
  it("the guard no longer overrides a correct model price with a misread one", async () => {
    const m: IntentModel = { name: "m", propose: async () => ({ operation: "revise_investigation", baseRevision: 1, scopePatch: { priceMax: 500 }, preserve: ["consumer_discussions"], requestedTasks: ["price_check"] }) };
    const r = await compile("Actually, only under ₹500, keep the customer research", rev1, m);
    expect(r.source).toBe("model");
    expect(r.op.operation === "revise_investigation" && r.op.scopePatch.priceMax).toBe(500);
  });
  it("still reads real thousands suffixes", () => {
    for (const [said, n] of [["only under 1.5k", 1500], ["below 2k", 2000], ["under 2 k", 2000], ["under ₹750", 750]] as const) {
      const op = compileRules(said, rev1);
      expect(op.operation === "revise_investigation" && op.scopePatch.priceMax, said).toBe(n);
    }
  });
});

describe("any subject, not just beauty: the user's words name it, the attached capture only answers \"this\"", () => {
  const sunscreenCapture = { id: "cap_sample", title: "Kesari Skin sunscreen ad (sample)", selectedText: "Tired of the white cast? Invisible in 10 seconds." };
  const create = (text: string, ctx: CompileContext = {}) => {
    const op = compileRules(text, ctx);
    if (op.operation !== "create_investigation") throw new Error(`expected create, got ${op.operation}`);
    return op;
  };

  it("a CRED-style ad is not turned into sunscreen by the attached sample (the reported bug)", () => {
    const op = create("I really like the Indiranagar का गुंडा है credit ad. Can you see if there are similar ads?", { capture: sunscreenCapture });
    expect(op.scope.category).toBe("credit");
    expect(op.scope.topics).toEqual([]); // "white cast" came from the capture, not from the user
    expect(op.scope.captureId).toBe("cap_sample"); // the link to the capture is kept
    expect(op.requestedTasks).toContain("comparable_ads");
  });

  it("\"like this\" does use the capture", () => {
    expect(create("find more like this", { capture: sunscreenCapture }).scope.category).toBe("sunscreen");
    expect(create("Yeh opening interesting hai. Find similar ads.", { capture: sunscreenCapture }).scope.category).toBe("sunscreen");
    expect(create("find ads like this one", { capture: { id: "c2", title: "Zepto 10-minute delivery ad" } }).scope.category).toBe("zepto 10-minute delivery");
  });

  it("the demo sentence still works", () => {
    const op = create("Yeh opening interesting hai. Find similar Indian sunscreen ads and check whether customers actually complain about white cast.", { capture: sunscreenCapture });
    expect(op.scope).toMatchObject({ category: "sunscreen", topics: ["white cast"], captureId: "cap_sample" });
  });

  it.each([
    ["show me ads for running shoes and what customers say about sizing", "running shoes"],
    ["Find similar food delivery app ads", "food delivery app"],
    ["ads about project management software and check complaints", "project management software"],
    ["I liked the Zomato ad, find similar ads", "zomato"],
    ["find electric scooter ads and see what customers complain about", "electric scooter"],
    ["any good ads for a home loan?", "home loan"],
  ])("%s -> %s", (text, subject) => {
    expect(create(text, { capture: sunscreenCapture }).scope.category).toBe(subject);
    expect(create(text).scope.category).toBe(subject);
  });

  it("asks, in general terms, when there is no subject to find", () => {
    for (const text of ["find similar ads", "can you check this for me", "what do customers say"]) {
      const op = compileRules(text);
      expect(op.operation).toBe("clarify");
      if (op.operation === "clarify") {
        expect(op.question).not.toMatch(/sunscreen|moisturi|face wash|serum/i);
        expect(op.options).toEqual([]);
      }
    }
  });

  it("recognises when the user points at the capture, and when they do not", () => {
    for (const yes of ["find more like this", "yeh opening interesting hai", "isi jaisa ad dikhao", "what is this?", "similar to this ad", "is video jaise ads"]) {
      expect(extract(yes).refersToCapture, yes).toBe(true);
    }
    for (const no of ["I really like the Indiranagar ka gunda hai credit ad", "find ads for running shoes", "this credit card ad is great, find similar", "show me sunscreen ads"]) {
      expect(extract(no).refersToCapture, no).toBe(false);
    }
  });

  it("subjectFrom gives up rather than invent a subject", () => {
    expect(subjectFrom("find similar ads")).toBeUndefined();
    expect(subjectFrom("ads for")).toBeUndefined();
    expect(subjectFrom("the ad")).toBeUndefined();
  });

  describe("the model never sees the capture's words unless the user points at it", () => {
    const recorder = () => {
      const seen: CompileContext[] = [];
      const m: IntentModel = {
        name: "rec",
        propose: async (_t, ctx) => {
          seen.push(ctx);
          return { operation: "create_investigation", scope: { objective: "x", market: "IN", category: ctx.capture?.title ? "sunscreen" : "credit card app", topics: ctx.capture?.selectedText ? ["white cast"] : [], brandOrigin: "any", currency: "INR", exclude: [] }, requestedTasks: ["comparable_ads"] };
        },
      };
      return { m, seen };
    };

    it("naming its own subject: the capture text is withheld, so nothing is copied from it", async () => {
      const { m, seen } = recorder();
      const r = await compile("I really like the Indiranagar का गुंडा है credit ad. Can you see if there are similar ads?", { capture: sunscreenCapture }, m);
      expect(seen[0]!.capture).toEqual({ id: "cap_sample" });
      expect(r.op.operation).toBe("create_investigation");
      if (r.op.operation === "create_investigation") {
        expect(r.op.scope.category).toBe("credit card app");
        expect(r.op.scope.topics).toEqual([]);
        expect(r.op.scope.captureId).toBe("cap_sample");
      }
    });

    it("pointing at the capture: the model gets all of it", async () => {
      const { m, seen } = recorder();
      await compile("find more like this", { capture: sunscreenCapture }, m);
      expect(seen[0]!.capture).toEqual(sunscreenCapture);
    });
  });
});

describe("the subject is what the user asks about, not the word \"ad\"", () => {
  it.each([
    ["credit card ad", "credit card"],
    ["running shoes ads", "running shoes"],
    ["home loan advertisements", "home loan"],
    ["food delivery app creatives", "food delivery app"],
    ["ads", "ads"],
    ["adidas", "adidas"],
    ["address book app", "address book app"],
    ["sunscreen", "sunscreen"],
  ])("%s -> %s", (given, want) => expect(tidySubject(given)).toBe(want));

  it("applies to a model's proposal, for a new investigation and for a change of subject", async () => {
    const create: IntentModel = { name: "m", propose: async () => ({ operation: "create_investigation", scope: { objective: "x", market: "IN", category: "credit card ad", topics: [], brandOrigin: "any", currency: "INR", exclude: [] }, requestedTasks: ["comparable_ads"] }) };
    const r = await compile("I like the credit card ad, find similar", {}, create);
    expect(r.op.operation === "create_investigation" && r.op.scope.category).toBe("credit card");

    const revise: IntentModel = { name: "m", propose: async () => ({ operation: "revise_investigation", baseRevision: 1, scopePatch: { category: "running shoes ads" }, preserve: [], requestedTasks: ["comparable_ads"] }) };
    const r2 = await compile("actually look at running shoes ads", { current: { revision: 1, parentRevision: null, scope: Scope.parse({ objective: "x", category: "sunscreen" }) } }, revise);
    expect(r2.op.operation === "revise_investigation" && r2.op.scopePatch.category).toBe("running shoes");
  });

  it("applies to the rules alone too", async () => {
    const r = await compile("show me ads for the credit card ad category and what customers say", {});
    expect(r.op.operation === "create_investigation" && r.op.scope.category).not.toMatch(/\bads?$/i);
  });
});

describe("spoken restore targets", () => {
  const rev2 = { current: { ...current, revision: 2, parentRevision: 1 } };
  const guessed: IntentModel = { name: "stub", propose: async () => ({ operation: "restore_revision", baseRevision: 2, targetRevision: 1 }) };

  const branched = { current: { ...current, revision: 5, parentRevision: 2 } };
  it.each([
    ["Rewind to version two.", 2], ["Go back to version three", 3],
    ["वर्ज़न दो पर वापस जाओ।", 2], ["version teen par wapas jao", 3],
    ["पिछले प्लान पर वापस जाओ", 2], ["pichle plan pe wapas jao", 2],
    ["rewind to the original plan", 1], ["पहले वाले प्लान पर वापस जाओ।", 1],
  ] as const)("resolves a whole spoken rewind command %s", async (text, targetRevision) => {
    const op = { operation: "restore_revision", baseRevision: 5, targetRevision };
    expect(compileRules(text, branched)).toMatchObject(op);
    expect((await compile(text, branched, guessed)).op).toMatchObject(op);
  });
  it.each(["don't rewind", "rewind to version two and export to Google Docs", "rewind to version six",
    "version two par wapas mat jao", "rewind to the original but under ₹500", "rewind to version 5"])(
    "does not guess a revision or export on %s", async text => {
      expect((await compile(text, branched, guessed)).op.operation).toBe("clarify");
    },
  );
  it.each(["go back to the version with the higher price", "undo two", "restore revision 0", "don't undo"])(
    "asks before applying an ambiguous or unsafe restore: %s",
    async (text) => {
      expect(compileRules(text, rev2)).toMatchObject({ operation: "clarify", reason: "ambiguous_reference" });
      expect((await compile(text, rev2, guessed)).op).toMatchObject({ operation: "clarify", reason: "ambiguous_reference" });
    },
  );

  it("does not let a model invent a restore from an ordinary request", async () => {
    expect((await compile("only show things under ₹500", rev2, guessed)).op.operation).toBe("revise_investigation");
  });

  it.each(["Go back to the original", "go back to the original.", "restore the original", "revert to original"])(
    "brings back revision 1 for the sentence the app itself suggests: %s",
    async (text) => {
      const rev3 = { current: { ...current, revision: 3, parentRevision: 2 } };
      expect(compileRules(text, rev3)).toMatchObject({ operation: "restore_revision", baseRevision: 3, targetRevision: 1 });
      const wrong: IntentModel = { name: "stub", propose: async () => ({ operation: "restore_revision", baseRevision: 3, targetRevision: 2 }) };
      expect((await compile(text, rev3, wrong)).op).toMatchObject({ operation: "restore_revision", targetRevision: 1 });
    },
  );

  it("offers earlier revisions, each a sentence that restores it, when it has to ask which one", () => {
    const asked = (revision: number) => compileRules("go back to the version with the higher price", { current: { ...current, revision, parentRevision: revision - 1 } });
    expect(asked(3)).toMatchObject({ operation: "clarify", options: ["Restore revision 1", "Restore revision 2"] });
    const many = asked(9);
    expect(many).toMatchObject({ options: ["Restore revision 1", "Restore revision 6", "Restore revision 7", "Restore revision 8"] });
    for (const option of many.operation === "clarify" ? many.options : []) {
      expect(compileRules(option, { current: { ...current, revision: 9, parentRevision: 8 } }).operation).toBe("restore_revision");
    }
  });

  it.each(["go back to the original price", "don't go back to the original", "go back to the original but under ₹500"])(
    "still asks when the sentence says more than that: %s",
    (text) => expect(compileRules(text, rev2).operation).not.toBe("restore_revision"),
  );

  it.each(["restore revision 1", "undo", "go back to the original investigation", "go back to the first version", "पहले वाले पर वापस जाओ"])(
    "keeps deterministic targets: %s",
    (text) => expect(compileRules(text, rev2)).toMatchObject({ operation: "restore_revision", targetRevision: 1 }),
  );

  it("lets the model identify a new research topic containing restore vocabulary", async () => {
    const model: IntentModel = {
      name: "stub",
      propose: async () => ({
        operation: "create_investigation",
        scope: { ...current.scope, category: "backup and restore software" },
        requestedTasks: ["comparable_ads"],
      }),
    };
    expect((await compile("Research backup and restore software", {}, model)).op).toMatchObject({
      operation: "create_investigation",
      scope: { category: "backup and restore software" },
    });
  });
});

describe("Indian amount words", () => {
  it.each([
    ["sunscreen ads under 1.5 lakh", { priceMax: 150000 }],
    ["moisturiser ads under 2 lakhs", { priceMax: 200000 }],
    ["above 3 lac", { priceMin: 300000 }],
    ["cars under 1 crore", { priceMax: 10000000 }],
    ["500 se kam 2 lakh nahi", { priceMax: 500 }],
    ["under 1.5k", { priceMax: 1500 }],
    ["under 500 rupees", { priceMax: 500 }],
  ])("%s", (text, want) => {
    expect(extract(text)).toMatchObject(want);
  });
});

describe("Hinglish subjects (grocery, sweet shop, bakery)", () => {
  it("reads the shop kind before 'ke ads' and ignores 'liye' and other glue", () => {
    expect(subjectFrom("Kirana store ke ads dhundo aur dekho customers kya shikayat karte hain.")).toBe("kirana store");
    expect(subjectFrom("Bakery ke liye cake ads dikhao, price ki shikayat check karo.")).toBe("cake");
    expect(subjectFrom("sweet shop ke liye ads dhundo")).toBe("sweet shop");
    expect(subjectFrom("General store ke ads batao")).toBe("general store");
  });
  it("still gives up when there is no subject", () => {
    expect(subjectFrom("ke ads dikhao")).toBeUndefined();
    expect(subjectFrom("liye ads")).toBeUndefined();
  });
  it("compiles the Hinglish kirana and bakery asks into investigations with a readable subject", () => {
    for (const [text, subject] of [["Kirana store ke ads dhundo aur dekho customers kya shikayat karte hain.", "kirana store"], ["Bakery ke liye cake ads dikhao, price ki shikayat check karo.", "cake"]] as const) {
      const op = compileRules(text, {} as CompileContext) as { operation: string; scope?: { category: string } };
      expect(op.operation, text).toBe("create_investigation");
      expect(op.scope?.category.toLowerCase(), text).toContain(subject);
    }
  });
});

describe("a revision that names something to model the work on", () => {
  const rev1 = { current: { ...current, revision: 1, parentRevision: null } };
  const angleOf = (op: ResearchOp) => (op.operation === "revise_investigation" ? op.scopePatch.topics : undefined);

  it("reads 'Make it similar to X' as a revision whose angle is X, instead of asking what should change", () => {
    const op = compileRules("Make it similar to Cadbury Diwali gifting.", rev1);
    expect(op.operation).toBe("revise_investigation");
    expect(angleOf(op)).toEqual(["Cadbury Diwali gifting", "white cast"]);
  });

  it.each([
    ["Make it like Cadbury Diwali gifting", "Cadbury Diwali gifting"],
    ["something similar to the Cadbury Diwali gifting ads, but keep the customer research", "Cadbury Diwali gifting"],
    ["inspired by Tanishq wedding films", "Tanishq wedding films"],
    ["Cadbury Diwali gifting jaisa banao", "Cadbury Diwali gifting"],
  ])("%s -> %s", (text, ref) => {
    expect(extract(text).reference).toBe(ref);
    expect(angleOf(compileRules(text, rev1))?.[0]).toBe(ref);
  });

  it("does not take a pointer or a plain 'similar ads' for a name", () => {
    for (const text of ["similar to this ad", "make it like this", "yeh jaisa banao", "show similar ads under ₹500", "I like it"]) expect(extract(text).reference).toBeUndefined();
    expect(compileRules("similar to this", rev1).operation).toBe("clarify");
  });

  it("leaves a new investigation alone: there the words name the subject, not a reference to add", () => {
    const op = compileRules("find sunscreen ads similar to Cadbury Diwali gifting", {});
    expect(op.operation).toBe("create_investigation");
    if (op.operation === "create_investigation") expect(op.scope.topics).toEqual([]);
  });

  it("puts the reference back when a model proposes a revision without it", async () => {
    const m: IntentModel = { name: "m", propose: async () => ({ operation: "revise_investigation", baseRevision: 1, scopePatch: {}, preserve: [], requestedTasks: [] }) };
    const r = await compile("Make it similar to Cadbury Diwali gifting.", rev1, m);
    expect(r.source).toBe("model+guard");
    expect(r.repairs).toContain("reference=Cadbury Diwali gifting");
    expect(r.op.operation === "revise_investigation" && r.op.scopePatch.topics).toEqual(["Cadbury Diwali gifting", "white cast"]);
  });

  it("moves a model's own wording of the reference to the front when it left an older angle first", async () => {
    const m: IntentModel = { name: "m", propose: async () => ({ operation: "revise_investigation", baseRevision: 1, scopePatch: { topics: ["white cast", "Cadbury Diwali gifting campaign"] }, preserve: [], requestedTasks: [] }) };
    const r = await compile("Make it similar to Cadbury Diwali gifting.", rev1, m);
    expect(r.source).toBe("model+guard");
    expect(r.op.operation === "revise_investigation" && r.op.scopePatch.topics).toEqual(["Cadbury Diwali gifting campaign", "white cast"]);
  });

  it("keeps a model's own wording of the reference", async () => {
    const m: IntentModel = { name: "m", propose: async () => ({ operation: "revise_investigation", baseRevision: 1, scopePatch: { topics: ["Cadbury Diwali gifting campaign"] }, preserve: [], requestedTasks: [] }) };
    const r = await compile("Make it similar to Cadbury Diwali gifting.", rev1, m);
    expect(r.source).toBe("model");
  });
});

describe("a reel like another brand's, for the owner's own shop (RES-BIZ)", () => {
  // The owner's words from a live run: the research searched "cadbury की ad reels" with the Hindi sentence as its angle and found nothing.
  const said = "मुझे Cadbury की reels अच्छी लगी, ads उसके, जब वो अपना रक्षाबंधन और दिवाली के time family girlfriend को gift दे रहे थे, तो क्या वैसी reel बना सकते हैं?";
  const business = { name: "Ajanta Sweets", category: "sweet shop", offerings: ["kaju katli"], city: "Bareilly" };

  it("reads festivals in either script as English search angles", () => {
    expect(occasionTopics(said)).toEqual(["Diwali gifting", "Raksha Bandhan gifting"]);
    expect(occasionTopics("rakhi pe kya bechein")).toEqual(["Raksha Bandhan"]);
    expect(occasionTopics("summer sale")).toEqual([]);
  });

  it("researches the owner's business with the occasion as the angle, and every task a reel needs", () => {
    const op = compileRules(said, { business });
    expect(op).toMatchObject({
      operation: "create_investigation",
      scope: { category: "sweet shop", topics: ["Diwali gifting", "Raksha Bandhan gifting"], objective: said },
      requestedTasks: ["comparable_ads", "consumer_discussions", "search_trends"],
    });
    // Without a business there is nothing to research it for, so Scout still asks.
    expect(compileRules(said).operation).toBe("clarify");
  });

  it("never lets a model's Hindi phrase become the search, and adds the customer and trend research a reel needs", async () => {
    const model: IntentModel = {
      name: "live-like",
      async propose() {
        return {
          operation: "create_investigation",
          scope: { objective: said, market: "IN", category: "cadbury की ad reels", topics: ["रक्षाबंधन और दिवाली पर family और girlfriend को gifts देना"], brandOrigin: "any", currency: "INR", exclude: [] },
          requestedTasks: ["comparable_ads"],
        };
      },
    };
    const { op, repairs } = await compile(said, { business }, model);
    expect(op).toMatchObject({ scope: { category: "sweet shop", topics: ["Diwali gifting", "Raksha Bandhan gifting"] } });
    expect(op.operation === "create_investigation" && op.requestedTasks).toEqual(["comparable_ads", "consumer_discussions", "search_trends"]);
    expect(repairs).toContain("topics in Devanagari dropped");
  });

  it("keeps a model's English subject and angle as they are", async () => {
    const model: IntentModel = {
      name: "good",
      async propose() {
        return { operation: "create_investigation", scope: { objective: said, market: "IN", category: "sweets", topics: ["Cadbury festive gifting"], brandOrigin: "any", currency: "INR", exclude: [] }, requestedTasks: ["comparable_ads", "consumer_discussions", "search_trends"] };
      },
    };
    const { op } = await compile(said, { business }, model);
    expect(op).toMatchObject({ scope: { category: "sweets", topics: ["Cadbury festive gifting", "Diwali gifting", "Raksha Bandhan gifting"] } });
  });

  it("still asks which ad when the owner points at one Scout has not been shown, with or without a model", async () => {
    for (const text of ["find more like this ad", "make a reel like this", "is ad jaisa reel banao"]) {
      expect(compileRules(text, { business })).toMatchObject({ operation: "clarify", reason: "ambiguous_reference" });
      const guesser: IntentModel = {
        name: "guesser",
        async propose() {
          return { operation: "create_investigation", scope: { objective: text, market: "IN", category: "sweet shop", topics: [], brandOrigin: "any", currency: "INR", exclude: [] }, requestedTasks: ["comparable_ads"] };
        },
      };
      expect((await compile(text, { business }, guesser)).op).toMatchObject({ operation: "clarify", reason: "ambiguous_reference" });
    }
    // with the ad captured, "like this" is the capture's subject, not a question
    expect(compileRules("make a reel like this", { business, capture: { id: "cap_1", title: "Kaju katli Diwali box ad" } }).operation).toBe("create_investigation");
  });
});
