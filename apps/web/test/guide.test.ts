import { describe, expect, it } from "vitest";
import { boxText, formState, guideBox, guideCaption, guideRole, indianMobile, nextBox, readingNote, readyToRead, setupOpening, stepKey, stepNote, type StepFacts } from "../src/lib/guide";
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

  it("presses the form's button only when it would be accepted", () => {
    expect(readyToRead({ name: "", website: "babaitiffins.com", maps: "" })).toBe(true);
    expect(readyToRead({ name: "", website: "", maps: "https://maps.app.goo.gl/abc" })).toBe(true);
    expect(readyToRead({ name: "Babai", website: "", maps: "" })).toBe(false);
    expect(readyToRead({ name: "Babai", website: "my shop", maps: "" })).toBe(false);
    expect(readyToRead({ name: "Babai", website: "babaitiffins.com", maps: "hello" })).toBe(false);
    expect(readyToRead({ agency: "", name: "", website: "babaitiffins.com", maps: "" })).toBe(false);
    expect(readingNote("maps")).toMatch(/reading their Google Maps listing.*takes a little while/);
  });

  it("takes an Indian mobile number however it is written, and nothing else", () => {
    for (const number of ["9876543210", "98765 43210", "+91 98765-43210", "919876543210", "09876543210"]) expect(indianMobile(number)).toBe("+919876543210");
    expect(indianMobile("9198765432")).toBe("+919198765432"); // ten digits that start with 91 are not a country code
    for (const bad of ["12345", "5876543210", "98765432100", "nau aath saat", "", 9876543210]) expect(indianMobile(bad)).toBeUndefined();
  });

  it("describes a setup step in our words and numbers only", () => {
    const facts: StepFacts = {
      photos: { website: 4, maps: 9, search: 0, picked: 3, looking: false },
      call: { available: true, sample: false, done: false },
      map: true,
      rating: { value: 4.4, count: 1200 },
      street: { reviewsRead: 48, nearby: 8, middle: 4.2 },
    };
    expect(stepNote("photos", facts)).toBe("Step on screen: Photos. You took these photos from their website (4), their Google Maps listing (9). Picked for the reel: 3 of 3. 'Add more photos' and 'Next' are on screen.");
    expect(stepNote("call", facts)).toMatch(/'Call my phone'.*from 48 reviews/);
    expect(stepNote("details", facts)).toMatch(/map below the table.*4\.4 stars from 1200 reviews.*8 similar shops.*middle rating is 4\.2/);
    expect(stepNote("details", { map: false })).not.toMatch(/map|rating|shop/i);
    expect(stepNote("photos", { map: false })).toBeUndefined(); // still loading
    expect(stepNote("call", { map: false })).toBeUndefined();
    expect(stepNote("photos", { map: false, photos: { website: 0, maps: 0, search: 0, picked: 0, looking: true } })).toMatch(/still looking/);
    expect(stepNote("call", { map: false, call: { available: true, sample: true, done: false } })).toMatch(/no phone is called/);
  });

  it("has news for a step only when something arrives, not when a photo is picked", () => {
    const photos = { website: 4, maps: 9, search: 0, picked: 3, looking: false };
    expect(stepKey("photos", { map: false, photos })).toBe(stepKey("photos", { map: false, photos: { ...photos, picked: 2 } }));
    expect(stepKey("photos", { map: false, photos })).not.toBe(stepKey("photos", { map: false, photos: { ...photos, looking: true } }));
    expect(stepKey("details", { map: true })).not.toBe(stepKey("details", { map: true, street: { reviewsRead: 0, nearby: 3 } }));
  });

  it("still picks a card from Hindi without live voice", () => {
    expect(roleFromSpeech("मेरा खुद का है")).toBe("business");
    expect(roleFromSpeech("mera khud ka kaam hai")).toBe("business");
    expect(roleFromSpeech("मैं एक ब्रांड को मार्केट करता हूँ")).toBe("freelancer");
    expect(roleFromSpeech("मेरा खुद का ब्रांड है")).toBe("business");
    expect(roleFromSpeech("हमारी एजेंसी है")).toBe("agency");
  });
});
