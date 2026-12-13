import { describe, expect, it } from "vitest";
import { boxText, formState, guideBox, guideCaption, guideRole, nextBox, setupOpening } from "../src/lib/guide";
import { roleFromSpeech } from "../src/lib/onboarding-intent";

describe("the setup screens' voice guide (VOICE-ONB)", () => {
  it("taps only the three cards there are", () => {
    expect(guideRole("business")).toBe("business");
    expect(guideRole("brand")).toBe("freelancer");
    expect(guideRole("agency")).toBe("agency");
    expect(guideRole("freelancer")).toBeNull();
    expect(guideRole(undefined)).toBeNull();
    expect(guideBox("maps")).toBe("maps");
    expect(guideBox("password")).toBeNull();
  });

  it("types a clear name or website, and nothing else", () => {
    expect(boxText("name", " Babai Tiffins। ")).toEqual({ box: "name", text: "Babai Tiffins" });
    expect(boxText("website", "BabaiTiffins.com")).toEqual({ box: "website", text: "babaitiffins.com" });
    expect(boxText("website", "babai tiffins dot com")).toBeNull();
    expect(boxText("website", "maps.app.goo.gl/abc")).toBeNull();
    expect(boxText("maps", "https://maps.app.goo.gl/abc")).toBeNull(); // a Maps link is pasted, never dictated
    expect(boxText("name", "  ")).toBeNull();
    expect(boxText("name", "x".repeat(101))).toBeNull();
    expect(boxText("name", 4)).toBeNull();
  });

  it("describes the form without quoting links", () => {
    const state = formState({ name: "Babai Tiffins", website: "", maps: "https://maps.app.goo.gl/abc" });
    expect(state).toBe('Name box: "Babai Tiffins". Website box: empty. Google Maps link box: has a Google Maps link.');
    expect(formState({ agency: "", name: "", website: "babaitiffins.com", maps: "hello" }))
      .toBe("Agency name box: empty. Name box: empty. Website box: has a website link. Google Maps link box: has something that is not a Google Maps link.");
  });

  it("lights the next empty box, then the button", () => {
    expect(nextBox({ name: "", website: "", maps: "" })).toBe("name");
    expect(nextBox({ agency: "", name: "", website: "", maps: "" })).toBe("agency");
    expect(nextBox({ name: "Babai Tiffins", website: "", maps: "" })).toBe("website");
    expect(nextBox({ name: "Babai Tiffins", website: "", maps: "maps.app.goo.gl/a" })).toBe("start");
  });

  it("carries on where it was after a trip to Google Maps, without asking about the website again", () => {
    const state = formState({ name: "Babai Tiffins", website: "", maps: "" });
    const back = setupOpening("back", state, "maps");
    expect(back).toContain(state);
    expect(back).toMatch(/already answered about the website, so do not ask about it again/);
    expect(setupOpening("arrive", state, "website")).toMatch(/You were on the website box\. Do not go back/);
    expect(setupOpening("arrive", state, "website")).not.toMatch(/just arrived/);
    expect(setupOpening("arrive", state, null)).toMatch(/just arrived.*first empty box/);
  });

  it("captions Scout's words, and the owner's while Scout is thinking", () => {
    const view = { phase: "speaking" as const, heard: "मेरी दुकान", said: "बढ़िया" };
    expect(guideCaption(view, "hi-IN")).toBe("बढ़िया");
    expect(guideCaption({ ...view, phase: "thinking" }, "hi-IN")).toBe("“मेरी दुकान”");
    expect(guideCaption({ phase: "listening", heard: "", said: "" }, "hi-IN")).toMatch(/सुन रही हूँ/);
    expect(guideCaption({ phase: "connecting", heard: "", said: "" }, "en-IN")).toBe("One second…");
  });

  it("still picks a card from Hindi without live voice", () => {
    expect(roleFromSpeech("मेरा खुद का है")).toBe("business");
    expect(roleFromSpeech("mera khud ka kaam hai")).toBe("business");
    expect(roleFromSpeech("मैं एक ब्रांड को मार्केट करता हूँ")).toBe("freelancer");
    expect(roleFromSpeech("मेरा खुद का ब्रांड है")).toBe("business");
    expect(roleFromSpeech("हमारी एजेंसी है")).toBe("agency");
  });
});
