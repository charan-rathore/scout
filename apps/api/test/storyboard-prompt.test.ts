import { describe, expect, it } from "vitest";
import { FAST_WPS, HOOK_MAX_SECONDS, HOOK_MAX_WORDS, TARGET_WPS } from "@scout/creative/checks";
import { STRUCTURED_TASKS } from "../src/ai/structured.js";

/** The storyboard prompt and `checkStoryboard` state the same rules; if one is retuned, the other has to follow. */
describe("storyboard prompt matches the storyboard checks", () => {
  const { system } = STRUCTURED_TASKS.storyboard;

  it("asks for the pace the checker enforces", () => {
    expect(TARGET_WPS).toBeLessThan(FAST_WPS);
    expect(system).toContain(`about ${TARGET_WPS} words a second`);
    expect(system).toContain(`${TARGET_WPS} times its "seconds"`);
  });

  it("asks for the hook the checker enforces", () => {
    expect(system).toContain(`seconds 2 to ${HOOK_MAX_SECONDS}, at most ${HOOK_MAX_WORDS} spoken words`);
  });

  it("keeps the grounding rules the craft rules sit beside", () => {
    expect(system).toContain("Never invent a price, discount, rating, award, guarantee or offering");
    expect(system).toContain("copied word for word");
    expect(system).toContain("never name them");
  });
});
