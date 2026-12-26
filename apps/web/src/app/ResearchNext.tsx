import type { Ref } from "react";
import type { InvestigationView } from "@scout/contracts";
import { evidenceCounts, type Headline } from "../lib/headline";

export { evidenceCounts };

/**
 * The research page's one next step, pinned above the tab bar on phones. Usually the storyboard; when Scout found too
 * little to pick, answering it (or asking again) comes first and the storyboard stays one quiet tap away.
 */
export function ResearchNext({ view, href, again, thin, onCreate, onAsk, cardRef }: {
  view: InvestigationView;
  /** The storyboard; absent while the server would refuse one. */
  href?: string;
  /** Set once the owner has picked their own product: the one next step is then a new search for it. */
  again?: () => void;
  thin?: Headline["thin"];
  onCreate: () => void;
  /** Opens the change box, or the move card's own answer box. */
  onAsk?: () => void;
  cardRef?: Ref<HTMLElement>;
}) {
  const from = evidenceCounts(view.evidence) || (view.revision.move ? "this week's move" : "your business profile");
  const ask = !again && thin && onAsk;
  return (
    <section className="research-next" aria-labelledby="research-next-title" ref={cardRef} tabIndex={-1}>
      <div className="research-next-copy">
        <h2 id="research-next-title">{again ? "See what buyers say about your pick" : "Turn this research into a reel"}</h2>
        <p>{again ? "Your choice is not saved or checked yet." : href ? `Scout writes a 15 to 30 second storyboard from ${from}.` : "Scout needs your answer before it can write one."}</p>
      </div>
      <div className="research-next-actions">
        {again && <button type="button" className="btn btn-primary" onClick={again}>Search again with this</button>}
        {ask && <button type="button" className="btn btn-primary" onClick={onAsk}>{thin === "question" ? "Answer Scout" : "Ask again"}</button>}
        {href && <a className={ask ? "text-link" : "btn btn-primary"} href={href} onClick={onCreate}>
          {ask ? "Create storyboard anyway" : "Create storyboard"}
        </a>}
      </div>
    </section>
  );
}
