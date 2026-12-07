import type { ExecutionMode } from "@scout/contracts";
import { describe, expect, it } from "vitest";
import { reelIsReplay, type ReelProvenanceDeps, type ReelSources } from "../src/reel-provenance.js";

const board = { investigationId: "inv_1", revision: 2 };
const sources = (o: { runs?: ExecutionMode[]; evidence?: ExecutionMode[]; street?: ExecutionMode } = {}): ReelSources => ({
  revision: o.street ? { street: { report: { mode: o.street } } } : {},
  runs: (o.runs ?? []).map((mode) => ({ mode })),
  evidence: (o.evidence ?? []).map((mode) => ({ provenance: { mode } })),
});
const deps = (s: ReelSources | Error, profile: ExecutionMode[] = ["live"]): ReelProvenanceDeps => ({
  sources: async () => {
    if (s instanceof Error) throw s;
    return s;
  },
  profileModes: async () => profile,
});

describe("a reel's replay label comes from what it was built from (FEED-02)", () => {
  it("is replay when the research was the recorded sample, whatever mode the server is in today", async () => {
    expect(await reelIsReplay(deps(sources({ runs: ["replay"], evidence: ["replay", "replay"] })), "p", board)).toBe(true);
  });

  it("is live only when every input was live: research, evidence and profile", async () => {
    expect(await reelIsReplay(deps(sources({ runs: ["live"], evidence: ["live", "live"] })), "p", board)).toBe(false);
  });

  it("is replay when live research sits next to one piece of sample evidence", async () => {
    expect(await reelIsReplay(deps(sources({ runs: ["live"], evidence: ["live", "replay"] })), "p", board)).toBe(true);
  });

  it("is replay when the shop profile was made from the sample, even over live research", async () => {
    expect(await reelIsReplay(deps(sources({ runs: ["live"], evidence: ["live"] }), ["live", "replay"]), "p", board)).toBe(true);
  });

  it("reads a weekly move's street report, which has no research run of its own", async () => {
    expect(await reelIsReplay(deps(sources({ street: "replay" })), "p", board)).toBe(true);
    expect(await reelIsReplay(deps(sources({ street: "live" })), "p", board)).toBe(false);
  });

  it("never calls a reel live without proof: an unreadable revision, or a revision with no research in it, says replay", async () => {
    expect(await reelIsReplay(deps(new Error("Revision 2 not found")), "p", board)).toBe(true);
    expect(await reelIsReplay(deps(new Error("Revision 2 not found"), ["live"]), "p", board)).toBe(true); // a live profile proves nothing about the research
    expect(await reelIsReplay(deps(sources(), []), "p", board)).toBe(true);
    expect(await reelIsReplay(deps(sources(), ["live"]), "p", board)).toBe(true);
  });

  it("fails the publish, rather than store a guessed label, when the profile can't be read", async () => {
    const d: ReelProvenanceDeps = { sources: async () => sources({ runs: ["live"], evidence: ["live"] }), profileModes: async () => { throw new Error("db down"); } };
    await expect(reelIsReplay(d, "p", board)).rejects.toThrow("db down");
  });
});
