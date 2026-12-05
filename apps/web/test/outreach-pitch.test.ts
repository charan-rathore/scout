import { describe, expect, it } from "vitest";
import { Pitch } from "@scout/contracts";
import { cleanAnswers, cleanPitch } from "../src/lib/outreach-pitch";

const basePitch: Pitch = {
  callerBusiness: "Masala & Co.",
  offer: "A free sample of our spice blends.",
  nextStep: "Our team will call you back.",
  language: "hi-IN",
};

describe("cleanPitch and cleanAnswers", () => {
  it("preserves an explicit empty answers object when pre-filled answers are cleared", () => {
    const cleared = cleanPitch({ ...basePitch, answers: { prices: "   ", terms: "", faqs: [{ question: "ab", answer: "incomplete" }] } });
    expect(cleared).toBeDefined();
    expect(cleared?.answers).toEqual({ faqs: [] });
    expect(Pitch.parse(cleared).answers).toEqual({ faqs: [] });
  });

  it("omits answers when the pitch never had an answers object", () => {
    const untouched = cleanPitch(basePitch);
    expect(untouched).toBeDefined();
    expect("answers" in untouched!).toBe(false);
  });

  it("trims valid fields and drops incomplete FAQs", () => {
    expect(cleanAnswers({ prices: " ₹450/kg ", terms: "   ", faqs: [{ question: " Min? ", answer: " 5 kg " }, { question: "No", answer: "ignored" }] })).toEqual({
      prices: "₹450/kg",
      terms: undefined,
      faqs: [{ question: "Min?", answer: "5 kg" }],
    });
  });
});
