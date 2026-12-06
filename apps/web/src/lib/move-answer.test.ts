import { describe, expect, it } from "vitest";
import { moveAnswer } from "./move-answer";

const move = { spoken: "Filter coffee promote karo.", promote: { what: "filter coffee", hook: "best filter coffee", basis: "customer_phrase" } };

describe("moveAnswer", () => {
  it("returns the move when the reply is a weekly-move revision", () => {
    expect(moveAnswer({ revision: { operation: { operation: "weekly_move" } }, move })?.spoken).toBe("Filter coffee promote karo.");
  });
  it("leaves ordinary investigation replies and exports alone", () => {
    expect(moveAnswer({ revision: { operation: { operation: "create_investigation" } } })).toBeUndefined();
    expect(moveAnswer({ revision: { operation: { operation: "create_investigation" } }, move })).toBeUndefined();
    expect(moveAnswer({ export: { format: "markdown" } })).toBeUndefined();
    expect(moveAnswer(null)).toBeUndefined();
  });
  it("ignores a weekly-move revision with no spoken line", () => {
    expect(moveAnswer({ revision: { operation: { operation: "weekly_move" } }, move: { promote: move.promote } })).toBeUndefined();
  });
});
