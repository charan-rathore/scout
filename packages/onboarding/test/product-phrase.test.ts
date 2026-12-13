import { describe, expect, it } from "vitest";
import { isProductPhrase } from "../src/move.js";

describe("isProductPhrase: only what a customer can buy becomes the move", () => {
  it("keeps products", () => {
    for (const p of ["osmania biscuits", "kaju katli", "filter coffee", "fresh rusk", "fruit cake", "gulab jamun"]) expect(isProductPhrase(p), p).toBe(true);
  });
  it("drops service, staff, place and plain praise", () => {
    for (const p of ["service vikas", "nice staff", "good ambience", "best place", "quick service", "value for money", "very good", "must visit"]) expect(isProductPhrase(p), p).toBe(false);
  });
});

it("does not take a review theme about food in general for a product", () => {
  for (const theme of ["food quality", "food taste", "freshness"]) expect(isProductPhrase(theme)).toBe(false);
  expect(isProductPhrase("kaju katli")).toBe(true);
});
