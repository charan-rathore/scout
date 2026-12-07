import { describe, expect, it } from "vitest";
import { answerWith } from "../src/lib/clarify-option.js";

describe("answering Scout's question with a button", () => {
  it("sends a restore on its own, so it isn't read as ambiguous again", () => {
    const said = "go back to the version with the higher price";
    expect(answerWith(said, "Restore revision 2")).toBe("Restore revision 2");
  });

  it("finishes the sentence for every other answer", () => {
    expect(answerWith("sunscreen ads", "Under ₹500")).toBe("sunscreen ads Under ₹500");
    expect(answerWith("", "Under ₹500")).toBe("Under ₹500");
  });
});
