import { describe, expect, it } from "vitest";
import { StreetReport } from "../src/index.js";

const nearby = {
  radiusM: 500, source: "OpenStreetMap", url: "https://www.openstreetmap.org/", total: 0, counts: [],
};
const driver = {
  kind: "school", label: { en: "School", hi: "स्कूल" }, count: 1,
  hint: { en: "After-school foot traffic", hi: "स्कूल छूटने का समय" },
};

describe("nearby driver contracts", () => {
  const schema = StreetReport.shape.nearby;
  it("accepts an existing nearby report without the optional drivers field", () => {
    expect(schema.parse(nearby)).toEqual(nearby);
  });
  it("preserves bilingual driver rows and rejects invalid counts", () => {
    expect(schema.parse({ ...nearby, drivers: [driver] })).toEqual({ ...nearby, drivers: [driver] });
    expect(schema.safeParse({ ...nearby, drivers: [{ ...driver, count: 1.5 }] }).success).toBe(false);
  });
});
