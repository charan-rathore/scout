import { describe, expect, it } from "vitest";
import type { StoryShot } from "@scout/contracts";
import { castingProblems, checkStoryboard, namesBusiness, spokenWords } from "@scout/creative";

const shot = (n: number, beat: StoryShot["beat"], seconds: number, voiceover: string, over: Partial<StoryShot> = {}): StoryShot =>
  ({ n, beat, seconds, visual: "a frame", voiceover, claims: [], ...over });
const claim = { text: "t", source: "customer_voice" as const, quote: "q" };

const GOOD = [
  shot(1, "hook", 3, "Busy Sunday? We saw you waiting."),
  shot(2, "problem", 5, "Two chairs, one queue, and the coffee goes cold."),
  shot(3, "product", 6, "Filter coffee, made fresh while you stand there."),
  shot(4, "proof", 6, "Customers say it is the best in the city.", { claims: [claim] }),
  shot(5, "cta", 5, "Filter coffee or masala chai first? Order on WhatsApp."),
];
const level = (r: ReturnType<typeof checkStoryboard>, id: string) => r.checks.find((c) => c.id === id)!.level;

describe("spokenWords", () => {
  it("counts Latin and Devanagari words and ignores bare punctuation", () => {
    expect(spokenWords("Busy Sunday? We saw you waiting.")).toBe(6);
    expect(spokenWords("आज की भीड़ देखी — ₹500 में")).toBe(6);
    expect(spokenWords("  … ")).toBe(0);
  });
});

describe("checkStoryboard", () => {
  it("passes a tight reel", () => {
    const r = checkStoryboard({ shots: GOOD });
    expect(r.clean).toBe(true);
    expect(r.totalSeconds).toBe(25);
  });

  it("flags a hook that is too long, too wordy or not a hook", () => {
    const r = checkStoryboard({ shots: [shot(1, "problem", 5, "one two three four five six seven eight nine ten"), ...GOOD.slice(1)] });
    expect(level(r, "hook")).toBe("warn");
    expect(r.checks.find((c) => c.id === "hook")!.text).toMatch(/does not open with a hook.*runs 5 s.*10 words/);
  });

  it("flags lines that cannot be said in their shot, and reports the room", () => {
    const wordy = "this line has far too many words to be spoken inside a shot this short";
    const r = checkStoryboard({ shots: [GOOD[0]!, shot(2, "problem", 2, wordy), ...GOOD.slice(2)] });
    expect(level(r, "pace")).toBe("warn");
    expect(r.pace[1]).toMatchObject({ n: 2, words: 15, room: 5, fast: true });
    expect(r.checks.find((c) => c.id === "pace")!.shots).toEqual([2]);
  });

  it("flags reels that are too long or too short", () => {
    expect(level(checkStoryboard({ shots: GOOD.map((s) => ({ ...s, seconds: 8 })) }), "length")).toBe("warn");
    expect(level(checkStoryboard({ shots: GOOD.map((s) => ({ ...s, seconds: 2 })) }), "length")).toBe("warn");
    expect(checkStoryboard({ shots: GOOD.map((s) => ({ ...s, seconds: 10 })) }).checks.find((c) => c.id === "length")!.text).toMatch(/past the 44 s/);
  });

  it("never wants engagement bait, and does not insist on a question", () => {
    const quiet = GOOD.map((s) => ({ ...s, voiceover: s.voiceover.replace(/\?/g, ".") }));
    expect(level(checkStoryboard({ shots: quiet }), "engage")).toBe("pass");
    for (const line of ["Like and share this reel?", "Tag 3 friends who love coffee", "Comment YES for the menu", "वीडियो को लाइक करें"]) {
      const r = checkStoryboard({ shots: [...GOOD.slice(0, 4), shot(5, "cta", 5, line)] });
      expect(r.checks.find((c) => c.id === "engage"), line).toMatchObject({ level: "warn", shots: [5] });
    }
    for (const line of ["Which would you pick, filter coffee or chai?", "Share a table with us, or follow the smell?"]) {
      expect(level(checkStoryboard({ shots: [...GOOD.slice(0, 4), shot(5, "cta", 5, line)] }), "engage"), line).toBe("pass");
    }
  });

  it("flags a shot that asks the same question or shows the same label again", () => {
    // The Babai Tiffins reel: one chutney question asked in three shots, a label held across two.
    const loop = [
      shot(1, "hook", 3, "एचएसआर में डोसा, पहले कौन-सी चटनी?", { onScreenText: "पहले कौन-सी चटनी?" }),
      shot(2, "product", 5, "आज कुछ नया चखते हैं, रवा मसाला डोसा", { onScreenText: "रवा मसाला डोसा" }),
      shot(3, "proof", 6, "बबाई टिफिन्स की प्लेट सामने है, अंदाज़ा लगाओ, कौर किधर जाएगा?", { onScreenText: "रवा मसाला डोसा" }),
      shot(4, "cta", 6, "बबाई टिफिन्स आओ, तुम पहले कौन सी चटनी चुनोगे? पहले कौन सी चटनी?", { onScreenText: "Babai Tiffins, HSR Layout" }),
    ];
    const r = checkStoryboard({ shots: loop });
    expect(r.checks.find((c) => c.id === "repeat")).toMatchObject({ level: "warn", shots: [3, 4] });
    expect(level(checkStoryboard({ shots: GOOD }), "repeat")).toBe("pass");
  });

  it("flags a reel that does not end on a call to action", () => {
    expect(level(checkStoryboard({ shots: [...GOOD.slice(0, 4)] }), "cta")).toBe("warn");
  });

  it("flags a number with no claim behind it, in either script", () => {
    const r = checkStoryboard({ shots: [GOOD[0]!, shot(2, "offer", 5, "Sirf ₹150 mein"), shot(3, "product", 5, "सिर्फ़ पचास रुपये में"), shot(4, "proof", 5, "Rated 4.5 stars", { claims: [claim] }), GOOD[4]!] });
    const numbers = r.checks.find((c) => c.id === "numbers")!;
    expect(numbers.level).toBe("warn");
    expect(numbers.shots).toEqual([2, 3]);
    expect(numbers.text).toMatch(/shots 2 and 3 mention/);
  });

  it("flags shots too short for an action to finish, and too many shots", () => {
    const choppy = [GOOD[0]!, { ...GOOD[1]!, seconds: 3, voiceover: "Two chairs, one queue." }, ...GOOD.slice(2)];
    const flow = checkStoryboard({ shots: choppy }).checks.find((c) => c.id === "flow")!;
    expect(flow.level).toBe("warn");
    expect(flow.shots).toEqual([2]);
    // The hook is meant to be short; it is not a fragment.
    expect(level(checkStoryboard({ shots: GOOD }), "flow")).toBe("pass");
    const seven = [...GOOD, shot(6, "offer", 5, "Order now."), shot(7, "cta", 5, "Which first?")].map((s, i) => ({ ...s, n: i + 1 }));
    expect(checkStoryboard({ shots: seven }).checks.find((c) => c.id === "flow")!.text).toMatch(/slideshow/);
  });

  it("checks that the closing band names the business, only when the name is known", () => {
    expect(checkStoryboard({ shots: GOOD }).checks.some((c) => c.id === "brand")).toBe(false);
    expect(level(checkStoryboard({ shots: GOOD }, { business: "Masala & Co." }), "brand")).toBe("warn");
    const named = [...GOOD.slice(0, 4), { ...GOOD[4]!, onScreenText: "masala & co. · Indiranagar" }];
    expect(level(checkStoryboard({ shots: named }, { business: "Masala & Co." }), "brand")).toBe("pass");
    expect(namesBusiness("Ajanta  SWEETS, Civil Lines", "Ajanta Sweets")).toBe(true);
    expect(namesBusiness("अजंता स्वीट्स", "Ajanta Sweets")).toBe(false);
    expect(namesBusiness(undefined, "Ajanta Sweets")).toBe(false);
  });

  it("reads shots in order even when they arrive shuffled", () => {
    expect(checkStoryboard({ shots: [...GOOD].reverse() }).clean).toBe(true);
  });
});

describe("castingProblems", () => {
  it("catches skin-colour wording in English, Hinglish and Devanagari", () => {
    expect(castingProblems("a glowing fair face")).toEqual(["glowing fair"]);
    expect(castingProblems("Fair-skinned owner", "skin whitening cream")).toEqual(["fair-skinned", "skin whitening"]);
    expect(castingProblems("Pale skin, porcelain complexion")).toEqual(["pale skin", "porcelain complexion"]);
    expect(castingProblems("gori ladki ka gorapan")).toEqual(["gori", "gorapan"]);
    expect(castingProblems("A woman with lighter skin holds the cream")).toEqual(["lighter skin"]);
    expect(castingProblems("Get lighter skin in seven days")).toEqual(["lighter skin"]);
    expect(castingProblems("fairer skin", "whiter skin and paler skin", "lighter-skinned owner")).toEqual(["fairer skin", "whiter skin", "paler skin", "lighter-skinned"]);
    expect(castingProblems("make her skin look lighter", "this cream lightens the skin", "skin to get fairer", "skin becomes a shade lighter")).toEqual(["make her skin look lighter", "lightens the skin", "skin to get fairer", "skin becomes a shade lighter"]);
    expect(castingProblems("गोरापन और गोरी त्वचा")).toEqual(["गोरापन", "गोरी"]);
  });

  it("leaves ordinary words alone", () => {
    expect(castingProblems("a fair price", "pale yellow walls", "teeth whitening", "Gorai beach", "गोराई", undefined)).toEqual([]);
    expect(castingProblems("wheatish and deep brown skin in warm light")).toEqual([]);
    expect(castingProblems("An Indian owner with deep brown skin wears a lighter kurta")).toEqual([]);
    expect(castingProblems("Wheatish skin, and a paler shirt", "warm brown skin next to a lighter wall", "skin tone suits a lighter shade")).toEqual([]);
    expect(castingProblems("fairer prices", "a lighter lunch", "lighter fabric on warm skin")).toEqual([]);
  });

  it("is a check on the storyboard, naming the shots", () => {
    const r = checkStoryboard({ shots: [GOOD[0]!, { ...GOOD[1]!, visual: "A fair-skinned woman smiles" }, ...GOOD.slice(2)] });
    const c = r.checks.find((x) => x.id === "casting")!;
    expect(c).toMatchObject({ level: "warn", shots: [2] });
    expect(c.text).toMatch(/shot 2 asks for fair or lighter skin/);
    expect(r.clean).toBe(false);
    expect(checkStoryboard({ shots: GOOD }).checks.find((x) => x.id === "casting")!.level).toBe("pass");
  });
});
