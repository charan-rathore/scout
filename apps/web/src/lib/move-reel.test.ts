import { describe, expect, it } from "vitest";
import { MOVE_QUESTION, moveReelEntry, moveReelHref, readFromMove, readMoveIntent, reelFromMove, withoutMoveIntent } from "./move-reel";

const spoken = { spoken: "Filter coffee promote karo.", promote: { what: "filter coffee", hook: "best filter coffee", basis: "customer_phrase" } };
const reply = (move: unknown = spoken, op = "weekly_move") => ({ investigation: { id: "inv_1" }, revision: { number: 2, operation: { operation: op } }, move });

describe("the weekly move into the reel (MOVE-02)", () => {
  it("sends the landing button through sign-in with the spoken ask and the one-time marker", () => {
    const u = new URL(moveReelEntry(), "http://scout.local");
    expect(u.pathname).toBe("/app/sign-in");
    expect(u.searchParams.get("q")).toBe(MOVE_QUESTION);
    expect(u.searchParams.get("move")).toBe("1");
  });

  it("builds the storyboard link for a saved move, with and without a revision", () => {
    expect(moveReelHref({ id: "inv_1", revision: 2 })).toBe("/app/storyboard?investigation=inv_1&revision=2&fromMove=1");
    expect(moveReelHref({ id: "inv_1" })).toBe("/app/storyboard?investigation=inv_1&fromMove=1");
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

  it("gives the reel button the investigation the move was saved under", () => {
    expect(reelFromMove(reply())).toMatchObject({ research: { id: "inv_1", revision: 2 }, move: { promote: { what: "filter coffee" } } });
  });

  it("offers no reel for an ordinary reply, a move Scout still has to ask about, or a reply with no investigation", () => {
    expect(reelFromMove(reply(spoken, "create_investigation"))).toBeUndefined();
    expect(reelFromMove(reply({ ...spoken, promote: { ...spoken.promote, basis: "ask_owner" } }))).toBeUndefined();
    expect(reelFromMove({ revision: { operation: { operation: "weekly_move" } }, move: spoken })).toBeUndefined();
    expect(reelFromMove(null)).toBeUndefined();
  });
});
