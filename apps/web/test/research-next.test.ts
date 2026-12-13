import { describe, expect, it } from "vitest";
import type { InvestigationView } from "@scout/contracts";
import { evidenceCounts } from "../src/app/ResearchNext";

const item = (taskKind: string, applicability = "active") => ({ taskKind, applicability }) as InvestigationView["evidence"][number];

describe("what the storyboard card says it is built from", () => {
  it("counts the research that still applies, kind by kind", () => {
    expect(evidenceCounts([item("comparable_ads"), item("comparable_ads"), item("consumer_discussions"), item("search_trends"), item("search_trends"), item("search_trends")]))
      .toBe("2 comparable ads, 1 customer post and 3 search trends");
    expect(evidenceCounts([item("consumer_discussions"), item("consumer_discussions")])).toBe("2 customer posts");
  });

  it("leaves out excluded sources and says nothing when none are left", () => {
    expect(evidenceCounts([item("comparable_ads", "excluded"), item("search_trends")])).toBe("1 search trend");
    expect(evidenceCounts([item("comparable_ads", "excluded")])).toBe("");
    expect(evidenceCounts([])).toBe("");
  });
});
