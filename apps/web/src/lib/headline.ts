import type { InvestigationView } from "@scout/contracts";

type Evidence = InvestigationView["evidence"];

const KINDS: [string, string, string][] = [
  ["comparable_ads", "comparable ad", "comparable ads"],
  ["consumer_discussions", "customer post", "customer posts"],
  ["price_check", "price listing", "price listings"],
  ["search_trends", "search trend", "search trends"],
];

export const liveEvidence = (evidence: Evidence) => evidence.filter((e) => e.applicability !== "excluded");

/** "6 comparable ads, 4 customer posts and 3 search trends": what a headline or a storyboard is based on. */
export function evidenceCounts(evidence: Evidence): string {
  const live = liveEvidence(evidence);
  const parts = KINDS.map(([kind, one, many]) => {
    const n = live.filter((e) => e.taskKind === kind).length;
    return n ? `${n} ${n === 1 ? one : many}` : "";
  }).filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0] ?? "";
}

export type Headline = {
  title: string;
  sub: string;
  /** Set on a conclusion Scout drew itself, shown as a chip beside it. */
  claim?: { label: "Inferred" | "Hypothesis"; sources: number };
  /** The evidence the headline rests on. Empty when it is only the search's own name. */
  basis: string[];
  /** Too little to pick for the owner: the page asks instead of telling. */
  thin?: "question" | "little";
};

const TOO_LITTLE = "Scout found too little to pick for you.";

/**
 * What the findings page leads with, never more than the evidence supports: this week's move (only weekly-move research
 * has one, and not when Scout means to ask), then the first conclusion that still has live evidence, under its
 * inferred or hypothesis label, then the search's own title.
 */
export function headline(view: InvestigationView): Headline {
  const { move, street } = view.revision;
  if (move) {
    if (move.promote.basis === "ask_owner" || move.confidence === "thin")
      return { title: move.askOwner ?? move.spoken, sub: TOO_LITTLE, basis: [], thin: "question" };
    const shops = street?.report.rivals.length;
    const sub = street
      ? `From ${street.report.reviewsRead} reviews read${shops ? ` and ${shops} nearby ${shops === 1 ? "shop" : "shops"}` : ""}.`
      : move.confidenceWhy;
    return { title: `Try promoting ${move.promote.what}.`, sub, basis: [] };
  }
  const live = new Set(liveEvidence(view.evidence).map((e) => e.id));
  for (const insight of view.insights) {
    const basis = insight.basis.filter((id) => live.has(id));
    if (!basis.length) continue;
    const label = insight.claimType === "hypothesis" ? ("Hypothesis" as const) : ("Inferred" as const);
    return { title: insight.text, sub: `Your search: ${view.investigation.title}.`, claim: { label, sources: basis.length }, basis };
  }
  // none left in scope is as thin as one; a search with no receipts at all has its own screen
  const thin = view.evidence.length > 0 && live.size <= 1;
  const counts = evidenceCounts(view.evidence);
  return {
    title: view.investigation.title,
    sub: thin ? TOO_LITTLE : counts ? `From ${counts}.` : "",
    basis: [],
    ...(thin ? { thin: "little" as const } : {}),
  };
}
