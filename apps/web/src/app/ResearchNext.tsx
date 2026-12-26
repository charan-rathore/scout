import type { Ref } from "react";
import type { InvestigationView } from "@scout/contracts";
import { evidenceCounts, type Headline } from "../lib/headline";

export { evidenceCounts };

/**
 * The research page's one next step, pinned above the tab bar on phones. Usually the storyboard; when Scout found too
 * little to pick, answering it (or asking again) comes first and the storyboard stays one quiet tap away.
 */
export function ResearchNext({ view, href, thin, onCreate, onAsk, cardRef }: {
  view: InvestigationView;
  href: string;
  thin?: Headline["thin"];
  onCreate: () => void;
  /** Opens the change box. Absent in the read-only demo. */
  onAsk?: () => void;
  cardRef?: Ref<HTMLElement>;
}) {
  const from = evidenceCounts(view.evidence) || (view.revision.move ? "this week's move" : "your business profile");
  const ask = thin && onAsk;
  return (
    <section className="research-next" aria-labelledby="research-next-title" ref={cardRef} tabIndex={-1}>
      <div className="research-next-copy">
        <h2 id="research-next-title">Turn this research into a reel</h2>
        <p>Scout writes a 15 to 30 second storyboard from {from}.</p>
      </div>
      <div className="research-next-actions">
        {ask && <button type="button" className="btn btn-primary" onClick={onAsk}>{thin === "question" ? "Answer Scout" : "Ask again"}</button>}
        <a className={ask ? "text-link" : "btn btn-primary"} href={href} onClick={onCreate}>
          {ask ? "Create storyboard anyway" : "Create storyboard"}
        </a>
      </div>
    </section>
  );
}
