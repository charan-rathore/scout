import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
const token = (name: string) => {
  const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
  if (!m) throw new Error(`token --${name} is not a plain hex colour`);
  return m[1];
};
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("text colours stay readable on every paper surface (WCAG AA, 4.5:1)", () => {
  const surfaces = ["paper", "paper-2", "mist", "white"];
  for (const text of ["ink", "ink-2", "ink-3", "forest", "indigo", "ochre"]) {
    for (const surface of surfaces) {
      it(`--${text} on --${surface}`, () => {
        expect(contrast(token(text), token(surface))).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
  it("the accent pink is only for large text and buttons: 3:1 on paper", () => {
    expect(contrast(token("rani"), token("paper"))).toBeGreaterThanOrEqual(3);
  });
});
