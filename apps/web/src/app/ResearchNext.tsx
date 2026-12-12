import type { Ref } from "react";
import type { InvestigationView } from "@scout/contracts";

const KINDS: [string, string, string][] = [
  ["comparable_ads", "comparable ad", "comparable ads"],
  ["consumer_discussions", "customer post", "customer posts"],
  ["price_check", "price listing", "price listings"],
  ["search_trends", "search trend", "search trends"],
];

/** "6 comparable ads, 4 customer posts and 3 search trends": what the storyboard will be written from. */
export function evidenceCounts(evidence: InvestigationView["evidence"]): string {
  const live = evidence.filter((e) => e.applicability !== "excluded");
  const parts = KINDS.map(([kind, one, many]) => {
    const n = live.filter((e) => e.taskKind === kind).length;
    return n ? `${n} ${n === 1 ? one : many}` : "";
  }).filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0] ?? "";
}

/**
 * The research page's one next step: write the storyboard. Shown once the run has stopped. With nothing found it says so,
 * suggests asking again with what the shop sells, and still offers a storyboard written from the shop's profile.
 */
export function ResearchNext({ view, href, onCreate, onAskAgain, cardRef }: {
  view: InvestigationView;
  href: string;
  onCreate: () => void;
  onAskAgain: () => void;
  cardRef?: Ref<HTMLElement>;
}) {
  const from = evidenceCounts(view.evidence);
  const unfinished = view.run?.status === "failed" || view.run?.status === "cancelled";
  return (
    <section className="research-next" aria-labelledby="research-next-title" ref={cardRef} tabIndex={-1} data-empty={!from || undefined}>
      <div className="research-next-copy">
        <p className="research-next-step">Next step</p>
        {from ? (
          <>
            <h2 id="research-next-title">Turn this research into a reel</h2>
            <p>Scout writes a 15 to 30 second storyboard from {from}.</p>
          </>
        ) : (
          <>
            <h2 id="research-next-title">{unfinished ? "The search did not finish" : "Nothing matched this search"}</h2>
            <p>Ask again and name what you sell, such as “Diwali mithai gift boxes”. Or write the storyboard from your business profile.</p>
          </>
        )}
      </div>
      <div className="research-next-actions">
        <a className="btn btn-primary" href={href} onClick={onCreate}>
          Create storyboard <span aria-hidden="true">→</span>
        </a>
        {!from && <button type="button" className="text-link" onClick={onAskAgain}>Ask again</button>}
      </div>
    </section>
  );
}
