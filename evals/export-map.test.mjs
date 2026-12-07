import { describe, expect, it } from "vitest";
import { exportsPath } from "../scripts/export-map.mjs";

const map = { ".": "./src/index.ts", "./fixtures/*": "./fixtures/*" };

describe("workspace export map matching (QUAL-01)", () => {
  it("accepts literal keys and wildcard entries", () => {
    expect(exportsPath(map, ".")).toBe(true);
    expect(exportsPath(map, "./fixtures/sample-business.json")).toBe(true);
    expect(exportsPath(map, "./fixtures/nested/a.json")).toBe(true);
  });
  it("still rejects private paths and an empty wildcard match", () => {
    expect(exportsPath(map, "./src/private.ts")).toBe(false);
    expect(exportsPath(map, "./fixtures/")).toBe(false);
    expect(exportsPath(undefined, ".")).toBe(false);
  });
});
