import { describe, expect, it } from "vitest";
import { confirmAnswer, confirmLines, spokenLanguage } from "./voice-confirm";

describe("confirmAnswer: the owner's reply to “Shall I start the research?”", () => {
  it("takes every ordinary go-ahead as yes, including the one that looped forever", () => {
    for (const said of [
      "Start the research.",
      "start the research",
      "Yes, start the research please",
      "Shall I start the research", // the owner repeating Scout's own words back
      "Go ahead",
      "ok",
      "Okay, do it.",
      "haan",
      "Haan ji, shuru karo",
      "research shuru kar do",
      "हाँ जी",
      "हां, रिसर्च शुरू करो",
      "ठीक है",
      "chalo",
      "bilkul",
      "Yes please start the research for Ajanta Sweets",
    ]) expect(confirmAnswer(said), said).toBe("yes");
  });

  it("takes a short no as no", () => {
    for (const said of ["No", "nahi", "Nahin, ruko", "cancel", "stop", "not now", "नहीं", "रुको"]) expect(confirmAnswer(said), said).toBe("no");
  });

  it("asks again on a few unclear words, and never mistakes a mixed answer for a go-ahead", () => {
    for (const said of ["hmm", "kya?", "sorry what", "", "haan nahi"]) expect(confirmAnswer(said), said).toBe("unclear");
  });

  it("does not take the tail of Scout's own question, leaking from a speaker, as a yes", () => {
    expect(confirmAnswer("Say yes, or tell me what to change.")).toBe("unclear");
    expect(confirmAnswer("say yes or no")).toBe("unclear");
    expect(confirmAnswer("हाँ बोलिए, या बताइए क्या बदलना है।")).toBe("unclear");
    expect(confirmAnswer("Say yes or no. Haan, start karo")).toBe("yes");
  });

  it("treats a longer sentence as the new or corrected request", () => {
    expect(confirmAnswer("Actually make it a Raksha Bandhan gifting reel for my sweet shop instead")).toBe("new");
    expect(confirmAnswer("Haan but make it about kaju katli boxes for corporate Diwali gifting")).toBe("new");
    expect(confirmAnswer("I saw Cadbury ads where people gift sweets to family at Diwali, I want a similar reel")).toBe("new");
  });

  it("never treats short substantive requests or corrections as yes/no", () => {
    for (const said of [
      "Please research Ajanta Sweets in Jaipur",
      "Yes but use Mumbai instead",
      "No, use Mumbai instead",
      "Start sunscreen ads in Jaipur",
      "Use Mumbai instead",
      "Not good, make it Mumbai",
      "Haan par Mumbai ke liye",
      "Do not promote cake",
    ]) expect(confirmAnswer(said), said).toBe("new");
    expect(confirmAnswer("please")).toBe("unclear");
    expect(confirmAnswer("Not good")).toBe("unclear");
  });
});

describe("spokenLanguage: reply in the language the owner spoke", () => {
  it("is Hindi for Devanagari, whatever the picker says", () => {
    expect(spokenLanguage("मुझे दिवाली के लिए एक रील चाहिए", undefined, "en-IN")).toBe("hi-IN");
  });
  it("is Hindi for Hinglish in Roman script", () => {
    expect(spokenLanguage("Maine Cadbury ka ad dekha tha, mujhe waisa reel chahiye", undefined, "en-IN")).toBe("hi-IN");
    expect(spokenLanguage("haan shuru karo", undefined, "en-IN")).toBe("hi-IN");
  });
  it("is English for a plain English sentence, even with Diwali or mithai in it", () => {
    expect(spokenLanguage("I want a similar reel for my business Ajanta Sweets", undefined, "hi-IN")).toBe("en-IN");
    expect(spokenLanguage("A Diwali gifting reel for my mithai shop", undefined, "hi-IN")).toBe("en-IN");
  });
  it("uses what the speech service detected when the words alone can't tell", () => {
    expect(spokenLanguage("ok", "hi-IN", "en-IN")).toBe("hi-IN");
    expect(spokenLanguage("ok", "en-IN", "hi-IN")).toBe("en-IN");
    expect(spokenLanguage("ok", undefined, "hi-IN")).toBe("hi-IN");
  });
});

describe("confirmLines", () => {
  it("never reads the owner's sentence back aloud; it only shows it", () => {
    const said = "I want a similar reel for my business Ajanta Sweets";
    expect(confirmLines.ask("en-IN")).not.toContain(said);
    expect(confirmLines.ask("hi-IN")).toMatch(/रिसर्च शुरू करूँ/);
    expect(confirmLines.heard("en-IN", said)).toContain(said);
  });
});

it("cannot approve the previous terms while supplying a new amount", () => {
  expect(confirmAnswer("Yes start the research for ₹900")).toBe("new");
});
