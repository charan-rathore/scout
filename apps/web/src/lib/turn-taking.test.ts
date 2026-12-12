import { describe, expect, it } from "vitest";
import { endOfTurnDelay, keepsListening, NORMAL_END_MS, PATIENT_END_MS, QUICK_END_MS, quickIntent, quickReply } from "./turn-taking";

describe("endOfTurnDelay", () => {
  it("ends quickly after a finished sentence or a question", () => {
    expect(endOfTurnDelay("Find bakery ads near me.")).toBe(QUICK_END_MS);
    expect(endOfTurnDelay("kya aap madad kar sakte ho?")).toBe(QUICK_END_MS);
    expect(endOfTurnDelay("यह अच्छा है।")).toBe(QUICK_END_MS);
  });
  it("waits longer when the owner trails off on a joining word or filler", () => {
    expect(endOfTurnDelay("mujhe diwali ke liye mithai aur")).toBe(PATIENT_END_MS);
    expect(endOfTurnDelay("I want an ad for my")).toBe(PATIENT_END_MS);
    expect(endOfTurnDelay("मुझे रील चाहिए जो")).toBe(PATIENT_END_MS);
    expect(endOfTurnDelay("matlab")).toBe(PATIENT_END_MS);
  });
  it("answers greetings at once", () => {
    expect(endOfTurnDelay("hi")).toBe(QUICK_END_MS);
    expect(endOfTurnDelay("namaste")).toBe(QUICK_END_MS);
  });
  it("treats a complete Hindi sentence ending in hai as complete enough", () => {
    expect(endOfTurnDelay("is hafte paneer zyada bechna hai")).toBe(NORMAL_END_MS);
  });
  it("keeps waiting when nothing was said", () => {
    expect(endOfTurnDelay("")).toBe(PATIENT_END_MS);
  });
});

describe("quickIntent and quickReply", () => {
  it("recognises greetings in English, Hinglish and Hindi", () => {
    for (const s of ["hi", "Hello Scout", "hey there", "Namaste", "नमस्ते", "ram ram ji"]) expect(quickIntent(s)).toBe("greeting");
  });
  it("answers 'what can you do for me' in the owner's language, even after a greeting", () => {
    expect(quickIntent("Namaste, aap mere liye kya kar sakte ho?")).toBe("capabilities");
    expect(quickIntent("नमस्ते, आप मेरे लिए क्या कर सकते हो?")).toBe("capabilities");
    expect(quickIntent("hi, what can you do?")).toBe("capabilities");
    expect(quickReply("नमस्ते, आप मेरे लिए क्या कर सकते हो?", "en-IN")).toMatch(/मार्केटिंग/);
    expect(quickReply("what can you do", "en-IN")).toMatch(/marketing/);
  });
  it("leaves real requests to research, even when they open with a greeting", () => {
    expect(quickIntent("hi, find bakery ads in Jaipur under 500 rupees for Diwali please")).toBeNull();
    expect(quickIntent("show me sweet shop reels near Raja Park")).toBeNull();
    expect(quickReply("compare paneer prices nearby", "hi-IN")).toBeNull();
  });
  it("knows thanks, identity, how-are-you and goodbye", () => {
    expect(quickIntent("thank you")).toBe("thanks");
    expect(quickIntent("aap kaun ho")).toBe("identity");
    expect(quickIntent("kaise ho")).toBe("how-are-you");
    expect(quickIntent("ok bye")).toBe("bye");
    expect(keepsListening("bye")).toBe(false);
    expect(keepsListening("greeting")).toBe(true);
  });
  it("replies in Hindi for hi-IN and in English for en-IN", () => {
    expect(quickReply("hello", "hi-IN")).toMatch(/नमस्ते/);
    expect(quickReply("hello", "en-IN")).toMatch(/^Hi!/);
  });
});

describe("Scout's own words, misheard", () => {
  it("fixes ads and reel only where the context makes them certain", async () => {
    const { fixScoutWords } = await import("./turn-taking");
    expect(fixScoutWords("Ajanta Sweets के reviews दिखाओ और बताओ कौन Arts चला रहा है?")).toBe("Ajanta Sweets के reviews दिखाओ और बताओ कौन ads चला रहा है?");
    expect(fixScoutWords("who adds running near me")).toBe("who ads running near me");
    expect(fixScoutWords("gift box ka rail bana do")).toBe("gift box ka reel bana do");
    expect(fixScoutWords("arts and crafts shop")).toBe("arts and crafts shop");
    expect(fixScoutWords("real estate")).toBe("real estate");
  });
});

it.each(["mithai aur.", "दुकान और।", "mera matlab..."])("waits through dictated punctuation in %s", text => {
  expect(endOfTurnDelay(text)).toBe(PATIENT_END_MS);
});
