import { describe, expect, it } from "vitest";
import { pickTranscript, WISPR_START, WISPR_STOP, wisprPossible } from "./wispr";

describe("Wispr Flow bridge", () => {
  it("uses Wispr Flow's own deeplinks", () => {
    expect(WISPR_START).toBe("wispr-flow://start-hands-free");
    expect(WISPR_STOP).toBe("wispr-flow://stop-hands-free");
  });
  it("is offered on desktop Mac and Windows browsers only", () => {
    expect(wisprPossible("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) Chrome/131")).toBe(true);
    expect(wisprPossible("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131")).toBe(true);
    expect(wisprPossible("Mozilla/5.0 (Linux; Android 14) Mobile Chrome/131")).toBe(false);
    expect(wisprPossible("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe(false);
  });
  it("prefers Wispr's text and falls back to Scout's transcript", () => {
    expect(pickTranscript("  Is hafte paneer bechna hai. ", "is hafte paneer bechna hai")).toEqual({ text: "Is hafte paneer bechna hai.", from: "wispr" });
    expect(pickTranscript("", "namaste")).toEqual({ text: "namaste", from: "scout" });
  });
});
