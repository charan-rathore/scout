import { describe, expect, it } from "vitest";
import { briefMarkdown, obsidianVault } from "@scout/exports";
import type { EvidenceView, Investigation, Revision } from "@scout/contracts";

const inv: Investigation = { id: "inv_1", projectId: "p", title: "Indian sunscreen ads and white cast", activeRevision: 2, createdAt: "x", updatedAt: "x" };
const rev = {
  investigationId: "inv_1",
  number: 2,
  parentNumber: 1,
  scope: { objective: "o", market: "IN", category: "sunscreen", topics: ["white cast"], brandOrigin: "any", priceMax: 500, currency: "INR", exclude: [] },
  operation: { operation: "clarify", question: "q", reason: "unsupported", options: [] },
  plan: [],
  summary: ["Price capped at ₹500.", "Customer research retained."],
  createdAt: "x",
} as unknown as Revision;
const e = (id: string, kind: EvidenceView["taskKind"], applicability: EvidenceView["applicability"]): EvidenceView => ({
  id,
  taskKind: kind,
  claimType: kind === "consumer_discussions" ? "anecdote" : "observation",
  title: `Title ${id}`,
  snippet: "s",
  url: `https://example.org/${id}`,
  attributes: { brand: "B" },
  provenance: { provider: "treg", endpoint: "e", retrievedAt: "2026-11-29T00:00:00Z", mode: "live" },
  contentHash: id,
  applicability,
});

describe("exports", () => {
  const input = {
    investigation: inv,
    revision: rev,
    evidence: [e("ev_a", "comparable_ads", "active"), e("ev_b", "consumer_discussions", "reused"), e("ev_c", "comparable_ads", "excluded")],
    insights: [{ claimType: "hypothesis" as const, text: "Lead with the objection.", basis: ["ev_b"] }],
    generatedAt: "2026-11-29",
  };

  it("brief cites only in-scope sources and labels hypotheses", () => {
    const md = briefMarkdown(input);
    expect(md).toContain("[Ad](<https://example.org/ev_a>)");
    expect(md).not.toContain("ev_c");
    expect(md).toMatch(/Lead with the objection\. \[2\]/);
    expect(md).toContain("not recommendations backed by performance data");
    expect(md).toContain("revision 2");
  });

  it("vault has notes with ids, a brief and a valid JSON Canvas", () => {
    const files = obsidianVault(input);
    const canvas = JSON.parse(files.find((f) => f.path.endsWith(".canvas"))!.content);
    expect(canvas.nodes.length).toBe(3);
    expect(canvas.edges.length).toBe(2);
    expect(files.some((f) => f.path.startsWith("Scout-Vault/Evidence/") && f.content.includes('scout_id: "ev_a"'))).toBe(true);
    expect(files.some((f) => f.path.startsWith("Scout-Vault/Briefs/"))).toBe(true);
  });

  it("keeps Hindi titles readable in vault names instead of collapsing them to 'untitled'", () => {
    const hindi = { ...input, investigation: { ...inv, title: "सनस्क्रीन विज्ञापन और सफ़ेद परत" } };
    const other = { ...input, investigation: { ...inv, id: "inv_2", title: "मिठाई के दाम" } };
    const notes = (x: typeof hindi) => obsidianVault(x).filter((f) => f.path.startsWith("Scout-Vault/Investigations/") || f.path.startsWith("Scout-Vault/Briefs/")).map((f) => f.path);
    const a = notes(hindi);
    const b = notes(other);
    expect(a.join("\n")).not.toContain("untitled");
    expect(b.join("\n")).not.toContain("untitled");
    expect(a).not.toEqual(b);
    // every wikilink in the investigation note points at a note that exists
    const files = obsidianVault(hindi);
    const names = new Set(files.map((f) => f.path.split("/").pop()!.replace(/\.md$/, "")));
    const note = files.find((f) => f.path.startsWith("Scout-Vault/Investigations/"))!;
    for (const [, link] of note.content.matchAll(/\[\[([^\]]+)\]\]/g)) expect(names.has(link!)).toBe(true);
  });
});
