import { describe, expect, it } from "vitest";
import { mentionsTopic, normaliseDiscussions } from "../src/index.js";

const ctx = { provider: "x", endpoint: "e", mode: "replay" as const, retrievedAt: "2026-12-08T00:00:00Z" };
describe("topic matching is by whole word", () => {
  it("does not match inside another word", () => {
    expect(mentionsTopic("the steam from the team", "tea")).toBe(false);
    expect(mentionsTopic("boil it in a boiler", "oil")).toBe(false);
    expect(mentionsTopic("spfx gel", "spf")).toBe(false);
  });
  it("matches words, phrases, plurals, case and messy spacing", () => {
    expect(mentionsTopic("Masala TEA, hot.", "tea")).toBe(true);
    expect(mentionsTopic("so much white   cast!", " White Cast ")).toBe(true);
    expect(mentionsTopic("three white casts", "white cast")).toBe(true);
    expect(mentionsTopic("चाय बहुत अच्छी है", "चाय")).toBe(true);
    expect(mentionsTopic("चायपत्ती", "चाय")).toBe(false);
    expect(mentionsTopic("", "tea")).toBe(false);
    expect(mentionsTopic("tea", "  ")).toBe(false);
  });
  it("a real second occurrence still counts after a false first one", () => {
    expect(mentionsTopic("steam and then tea", "tea")).toBe(true);
  });
  it("evidence records only genuinely mentioned topics", () => {
    const body = { data: [{ permalink: "/r/x/1", subreddit: "x", title: "steam room tips", selftext: "no drinks" }, { permalink: "/r/x/2", subreddit: "x", title: "best tea", selftext: "" }] };
    const [a, b] = normaliseDiscussions(body, ctx, ["tea"]);
    expect(a!.attributes.matchedTopics).toBeUndefined();
    expect(b!.attributes.matchedTopics).toEqual(["tea"]);
  });
});
