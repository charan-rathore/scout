import { describe, expect, it } from "vitest";
import { CONTRACTS_VERSION, InstructionInput, ReviseInput, StoryboardInput } from "../src/index.js";

describe("the owner's language reaches the reel (0.26.0)", () => {
  it("is at least contracts 0.26.0", () => expect(CONTRACTS_VERSION.split(".").map(Number)[1]).toBeGreaterThanOrEqual(26));
  it("an instruction may say which language the owner spoke, and only Hindi or English", () => {
    expect(InstructionInput.parse({ text: "Diwali reel", idempotencyKey: "k-12345678", lang: "hi-IN" }).lang).toBe("hi-IN");
    expect(ReviseInput.parse({ text: "only under 500", idempotencyKey: "k-12345678", baseRevision: 1, lang: "en-IN" }).lang).toBe("en-IN");
    expect(InstructionInput.parse({ text: "Diwali reel", idempotencyKey: "k-12345678" }).lang).toBeUndefined();
    expect(InstructionInput.safeParse({ text: "x", idempotencyKey: "k-12345678", lang: "fr-FR" }).success).toBe(false);
  });
  it("a storyboard request no longer defaults to English: absent means the language the research was asked in", () => {
    expect(StoryboardInput.parse({}).language).toBeUndefined();
    expect(StoryboardInput.parse({ language: "hi-IN" }).language).toBe("hi-IN");
  });
});
