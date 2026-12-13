import { describe, expect, it } from "vitest";
import { clipPrompt } from "../src/render-routes.js";

const cast = { presenter: "a man of about 35, slim, deep brown skin, short black hair, a charcoal linen shirt", voice: "warm Indian man, mid 30s, brisk and friendly, light UP accent" };

describe("clipPrompt: who speaks, and who is on camera", () => {
  it("has the presenter say the hook and the sign-off to the lens, in the cast's voice", () => {
    for (const beat of ["hook", "cta"] as const) {
      const p = clipPrompt("He turns to the camera at the counter.", "Bareilly walo, yeh dekho", 0, 1, {}, { cast, beat });
      expect(p).toContain(cast.presenter);
      expect(p).toMatch(/says the line below to the camera, lip-synced/);
      expect(p).toContain(cast.voice);
      expect(p).not.toMatch(/Nobody on screen speaks/);
    }
  });

  it("narrates the shots between from off screen, in the same voice", () => {
    const p = clipPrompt("Ghee pours into the kadhai.", "Shuddh desi ghee, roz taaza", 0, 3, {}, { cast, beat: "proof" });
    expect(p).toMatch(/Nobody on screen speaks/);
    expect(p).toMatch(/narrates from off screen/);
    expect(p).toContain(cast.voice);
    expect(p).not.toMatch(/Indian woman about 28/);
  });

  it("keeps the unseen narrator for a board without a cast, and stays silent without a line", () => {
    const p = clipPrompt("Ghee pours into the kadhai.", "Shuddh desi ghee", 0, 3, {}, { beat: "hook" });
    expect(p).toMatch(/Indian woman about 28/);
    expect(p).toMatch(/Nobody on screen speaks/);
    const silent = clipPrompt("Ghee pours into the kadhai.", undefined, 0, 3, {}, { cast, beat: "hook" });
    expect(silent).toMatch(/No text, captions, logos or speech/);
    expect(silent).not.toMatch(/Audio:/);
  });
});
