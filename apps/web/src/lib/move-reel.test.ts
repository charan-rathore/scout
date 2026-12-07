import { describe, expect, it } from "vitest";
import { MOVE_QUESTION, moveReelEntry, readFromMove, readMoveIntent, withoutMoveIntent } from "./move-reel";

describe("the weekly move into the reel (MOVE-02)", () => {
  it("sends the landing button through sign-in with the spoken ask and the one-time marker", () => {
    const u = new URL(moveReelEntry(), "http://scout.local");
    expect(u.pathname).toBe("/app/sign-in");
    expect(u.searchParams.get("q")).toBe(MOVE_QUESTION);
    expect(u.searchParams.get("move")).toBe("1");
  });

  it("reads the markers from the address", () => {
    expect(readFromMove(new URLSearchParams("investigation=a&fromMove=1"))).toBe(true);
    expect(readFromMove(new URLSearchParams("investigation=a"))).toBe(false);
    expect(readMoveIntent(new URLSearchParams("q=x&move=1"))).toBe(true);
    expect(readMoveIntent(new URLSearchParams("q=x"))).toBe(false);
  });

  it("drops the one-time words and keeps the rest, so a reload doesn't ask again", () => {
    expect(withoutMoveIntent("/app?q=Iss%20hafte&move=1")).toBe("/app");
    expect(withoutMoveIntent("/app?investigation=a&q=x&move=1&revision=2")).toBe("/app?investigation=a&revision=2");
  });
});
