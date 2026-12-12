import { describe, expect, it } from "vitest";
import { CONTRACTS_VERSION, HookChoice, HookOption, Storyboard } from "../src/index.js";

const shot = (n: number) => ({ n, beat: n === 1 ? "hook" : "cta", seconds: 3, visual: "A counter.", voiceover: "Aa jaiye." });
const board = {
  id: "sb_1", projectId: "p1", investigationId: "i1", revision: 1, profileId: "bp1", title: "A reel", language: "en-IN", idea: "",
  shots: [shot(1), shot(2), shot(3)], grounding: { verified: 0, dropped: 0 }, createdAt: "2026-12-12T00:00:00.000Z",
};

describe("hook options and other ideas (0.23.0)", () => {
  it("is at least the version that added them", () => {
    const [major, minor] = CONTRACTS_VERSION.split(".").map(Number);
    expect(major! > 0 || minor! >= 23).toBe(true);
  });

  it("still reads a storyboard saved before them", () => {
    const read = Storyboard.parse(board);
    expect(read.hookOptions).toBeUndefined();
    expect(read.otherIdeas).toBeUndefined();
  });

  it("carries other openings and other ideas", () => {
    const hook = HookOption.parse({ lever: "a guess", voiceover: "Guess what goes in first?", visual: "A closed tin." });
    const read = Storyboard.parse({ ...board, hookOptions: [hook], otherIdeas: ["One tiffin's morning."] });
    expect(read.hookOptions).toEqual([hook]);
    expect(read.otherIdeas).toHaveLength(1);
  });

  it("accepts a choice of one of them only", () => {
    expect(HookChoice.safeParse({ option: 0 }).success).toBe(true);
    expect(HookChoice.safeParse({ option: 3 }).success).toBe(false);
    expect(HookChoice.safeParse({ option: -1 }).success).toBe(false);
  });
});
