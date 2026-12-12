import { describe, expect, it } from "vitest";
import type { StreetReport } from "@scout/contracts";
import { answerFor } from "./ask-answer";

/** The smallest report the "web" answer needs: everything else is empty. */
const base: StreetReport = {
  id: "gr_test",
  mode: "live",
  generatedAt: "2026-12-11T10:00:00.000Z",
  search: "Cafe in Indiranagar, Bengaluru",
  shop: { title: "Masala & Co. Café" },
  rivals: [],
  phrases: [],
  findings: [],
  spoken: "",
  reviewsRead: 0,
  cost: { microUsd: 0, calls: 0 },
  notes: [],
};

describe("the 'web' answer only claims what the report actually read", () => {
  it("says there is no web result when the report carries no web block, instead of claiming the shop is nowhere online", () => {
    const a = answerFor(base, "web", "");
    expect(a.say).toBe("Is report mein internet ki jaanch ka koi nateeja nahi hai.");
    expect(a.say).not.toMatch(/kuch nahi mila/);
  });

  it("says the name was not found when the web was read and named nobody", () => {
    const a = answerFor({ ...base, web: { mentions: [], onListings: [], onSocial: [], source: "Firecrawl" } }, "web", "");
    expect(a.say).toBe("Internet pe is dukaan ka naam kahin nahi mila.");
  });

  it("lists the sites when the web was read and named the shop", () => {
    const a = answerFor(
      { ...base, web: { mentions: [{ title: "Zomato", url: "https://zomato.com/x", site: "zomato.com", kind: "listing" }], onListings: ["zomato.com"], onSocial: [], source: "Firecrawl" } },
      "web",
      "",
    );
    expect(a.say).toContain("Internet pe 1 jagah aapka naam hai: zomato.com.");
  });
});
