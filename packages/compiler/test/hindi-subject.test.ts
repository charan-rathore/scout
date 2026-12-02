import { describe, expect, it } from "vitest";
import { subjectFrom } from "../src/rules";

describe("Hindi around an English subject", () => {
  it("keeps Devanagari words whole and drops Hindi function words", () => {
    expect(subjectFrom("दिवाली gifting के लिए sweets ads दिखाओ")).toBe("sweets");
    expect(subjectFrom("Diwali पर family gifting वाले sweets के ads ढूंढो")).toBe("sweets");
  });
});
