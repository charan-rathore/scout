import { describe, expect, it } from "vitest";
import { moveAnswer, moveStreet } from "./move-answer";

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

describe("moveStreet", () => {
  const report = { shop: { title: "Masala & Co. Café" }, rivals: [], findings: [], notes: [] };
  it("returns the street report kept on the move's revision", () => {
    expect(moveStreet({ revision: { street: { query: "Café in Indiranagar", report } } })?.shop.title).toBe("Masala & Co. Café");
  });
  it("is undefined for a move made before the street was kept, and for anything else", () => {
    expect(moveStreet({ revision: { operation: { operation: "weekly_move" } } })).toBeUndefined();
    expect(moveStreet({ revision: { street: { query: "x", report: { notes: [] } } } })).toBeUndefined();
    expect(moveStreet(null)).toBeUndefined();
  });
});
