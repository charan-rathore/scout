import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { withOwnerAnswer } from "@scout/onboarding/owner-answer";
import type { EvidenceView, InvestigationView, TaskKind, WeeklyMove } from "@scout/contracts";
import { MoveCard } from "../landing/MoveCard";
import { headline } from "../lib/headline";
import { play } from "../lib/sound";
import { scopeChips } from "../lib/scope-chips";
import { weeklyMoveStoryboardHref, workflowHref } from "../lib/workflow";
import { findingSource } from "./finding-source";
import { ReceiptDetail } from "./ReceiptDetail";
import { ResearchFindings, TAB_ORDER, type TaskState } from "./ResearchFindings";
import { ResearchNext } from "./ResearchNext";
import { Sheet } from "./Sheet";

/**
 * The list, the receipt in full and the next step sit side by side once the findings have this much room, which the
 * sidebar and the export panel both take from; with less, the receipt is a sheet. The stylesheet asks for the same width.
 */
const WIDE = 880;
function useWide() {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    if (!box) return;
    const measure = () => setWide(box.clientWidth >= WIDE);
    const sizes = new ResizeObserver(measure);
    sizes.observe(box);
    measure();
    return () => sizes.disconnect();
  }, [box]);
  return [setBox, wide] as const;
}

export interface FindingsProps {
  view: InvestigationView;
  /** A past revision on screen, read-only. */
  viewing: number | null;
  running: boolean;
  busy: boolean;
  demo: boolean;
  grouped: Map<TaskKind, EvidenceView[]>;
  stateOf: (k: TaskKind) => TaskState;
  /** "Live research" or the replay label. */
  sourceMode: ReactNode;
  /** Set when these findings came from recorded or sample data. */
  replayNote?: "sample" | "recorded";
  provider?: string;
  /** The owner's own words for this revision, when this tab heard them. */
  heard?: string;
  /** The box that changes this research; null in the read-only demo. */
  change: ReactNode;
  nextRef?: Ref<HTMLElement>;
  onAsk: () => void;
  /** Opens a new search with these words in the box, for the owner to send. */
  onSearchAgain: (words: string) => void;
  onCreate: () => void;
  onBringBack: (revision: number) => void;
  onBackToCurrent: () => void;
}

/** The findings of one research: what it comes to, the receipts behind it, and the one next step. */
export function Findings({ view, viewing, running, busy, demo, grouped, stateOf, sourceMode, replayNote, provider, heard, change, nextRef, onAsk, onSearchAgain, onCreate, onBringBack, onBackToCurrent }: FindingsProps) {
  const [box, wide] = useWide();
  const [selected, setSelected] = useState<EvidenceView | null>(null);
  const [asking, setAsking] = useState(false);
  const { move, street, number } = view.revision;
  const lead = useMemo(() => headline(view), [view]);
  const empty = !running && !move && view.evidence.length === 0;
  const errors = [...new Set(view.run?.errors.map((e) => e.message))];
  const unfinished = view.run?.status === "failed" || view.run?.status === "cancelled" || (view.run?.status === "partial" && errors.length > 0);
  // the owner's answer to Scout's question, shown on this screen only: no route saves it to a stored move
  const at = `${view.investigation.id}:${number}`;
  const [pick, setPick] = useState<{ at: string; move: WeeklyMove }>();
  const picked = pick?.at === at ? pick.move : undefined;
  /** The storyboard route refuses a move Scout still has a question about. */
  const unanswered = !viewing && move?.promote.basis === "ask_owner";
  const card = useRef<HTMLDivElement>(null);
  const answer = (said: string) => {
    const next = withOwnerAnswer(move!, said);
    if (next === move) return false;
    setPick({ at, move: next });
    return true;
  };
  const planned = view.revision.plan;
  const kinds = TAB_ORDER.filter((k) => planned.some((p) => p.kind === k) || (grouped.get(k)?.length ?? 0) > 0);
  const title = viewing ? view.investigation.title : picked ? `Try promoting ${picked.promote.what}.` : lead.title;
  const sub = picked ? "Your choice. The reviews have not checked it, and it is not saved." : viewing ? (viewing === 1 ? "Your first search, as it was." : `Revision ${viewing}, as it was.`)
    : running && !view.insights.length ? "Scout is still searching." : lead.sub;
  const storyboardHref = weeklyMoveStoryboardHref(view) ?? workflowHref("/app/storyboard", { id: view.investigation.id, revision: number });

  // the receipt open beside the list: the one picked, else the first behind the headline, else the first listed
  const byId = (id?: string) => view.evidence.find((e) => e.id === id);
  const shown = byId(selected?.id) ?? (wide ? byId(lead.basis[0]) ?? kinds.map((k) => grouped.get(k)?.[0]).find(Boolean) : undefined);
  const backs = !viewing && shown && lead.basis.includes(shown.id) ? lead.title : undefined;
  const alsoBacks = backs ? lead.basis.filter((id) => id !== shown!.id).map(byId).filter((e): e is EvidenceView => !!e) : [];
  const open = (e: EvidenceView) => { play("flip", 0.7); setSelected(e); };
  const ask = () => { setAsking(true); onAsk(); };
  // a question about this week's move is answered on its card, not in the change box, which only changes research
  const answerOnCard = () => {
    card.current?.querySelector<HTMLButtonElement>(".move-correction [aria-expanded=false]")?.click();
    card.current?.scrollIntoView({ block: "start" });
  };

  const old = viewing ? `You're looking at revision ${viewing}. Your current work is still revision ${view.investigation.activeRevision}.` : "";

  return (
    <div className="rp-box" ref={box}>
    <div className={`rp${empty ? " is-empty" : ""}`}>
      {old && <p className="old-strip" role="status">{old}</p>}
      <header className="rp-head">
        {!empty && <h1>{title}</h1>}
        {!viewing && lead.claim && (
          <button type="button" className="rp-claim" onClick={() => { const first = byId(lead.basis[0]); if (first) open(first); }}>
            {lead.claim.label} · {lead.claim.sources} source{lead.claim.sources === 1 ? "" : "s"}
          </button>
        )}
        {!empty && sub && <p>{sub}{replayNote && <span className="rp-head-replay"> {replayNote === "sample" ? "Sample data, not a live search." : "Recorded data, not a live search."}</span>}</p>}
        <p className="research-meta"><span>Revision {number}</span>{sourceMode}</p>
      </header>

      {empty ? (
        <section className="rp-none" aria-labelledby="rp-none-title">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6" /><path d="m16 16 4 4" /></svg>
          <h1 id="rp-none-title">{unfinished ? "The search did not finish" : "Nothing matched yet"}</h1>
          <p>{unfinished && errors.length ? "Scout could not finish part of the search." : "Tell me what your shop sells, and ask again."}</p>
          {unfinished && errors.map((m) => <p key={m} role="alert">{m}</p>)}
          {!demo && !viewing && <button type="button" className="btn btn-primary" onClick={ask}>Ask again</button>}
          {!viewing && <a className="text-link" href={storyboardHref} onClick={onCreate}>Make a reel from my profile</a>}
        </section>
      ) : (
        <div className="rp-main">
          {move && (street ? (
            <MoveCard report={street.report} move={picked ?? move} cardRef={card} original={picked ? move : undefined}
              onAnswer={viewing ? undefined : answer} onUndo={() => setPick(undefined)} />
          ) : <p className="rp-spoken">{move.spoken}</p>)}
          <ResearchFindings
            key={view.investigation.id}
            kinds={kinds}
            grouped={grouped}
            stateOf={stateOf}
            revision={number}
            running={running}
            selectedId={shown?.id}
            notes={view.insights.filter((i) => i.text !== title)}
            onSelect={open}
          />
          {replayNote && view.evidence.length > 0 && (
            <p className="fine">
              Replay mode: these findings come from recorded data{replayNote === "sample" ? " with invented brands" : ""}, not a live search. Same engine, same rules.
            </p>
          )}
        </div>
      )}

      {wide && shown && !empty && (
        <div className="rp-detail">
          <ReceiptDetail item={shown} backs={backs} />
          {alsoBacks.length > 0 && (
            <section aria-labelledby="rp-also">
              <h2 id="rp-also">Also backs this answer</h2>
              {alsoBacks.slice(0, 3).map((e) => (
                <button key={e.id} type="button" className={`find claim-${e.claimType}`} onClick={() => open(e)}>
                  <span className="find-src"><span className="find-src-name">{findingSource(e).name}</span></span>
                  <span className="find-title">{e.title}</span>
                </button>
              ))}
            </section>
          )}
        </div>
      )}

      <aside className="rp-side" aria-label="Next step and what Scout searched">
        {viewing ? (
          <section className="research-next" aria-labelledby="rp-old-title">
            <div className="research-next-copy">
              <h2 id="rp-old-title">You're looking at revision {viewing}.</h2>
              <p>Your current work is still revision {view.investigation.activeRevision}.</p>
            </div>
            <div className="research-next-actions">
              {!demo && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onBringBack(viewing)}>
                {busy ? "Bringing it back…" : `Bring back revision ${viewing}`}
              </button>}
              <button type="button" className="text-link" onClick={onBackToCurrent}>Back to current</button>
            </div>
          </section>
        ) : !running && !empty && !(unanswered && !street) && !(picked && demo) && (
          // a reel would be built from the stored move, so none is offered once the owner has picked something else
          <ResearchNext view={view} href={unanswered || picked ? undefined : storyboardHref}
            again={picked ? () => onSearchAgain(`Find ads and customer posts about ${picked.promote.what}`) : undefined} thin={lead.thin} cardRef={nextRef} onCreate={onCreate}
            onAsk={move && lead.thin === "question" ? (street ? answerOnCard : undefined) : demo ? undefined : ask} />
        )}
        {(!empty || asking) && change}
        <details className="rp-searched heard">
          <summary>What Scout searched</summary>
          <dl aria-label="What I understood">
            {heard && <div><dt>You said</dt><dd className="heard-said">“{heard}”</dd></div>}
            <div>
              <dt>Searched for</dt>
              <dd><ul className="scope-chips rp-chips" aria-label="What I am searching for">{scopeChips(view.revision.scope).map((c) => <li key={c}>{c}</li>)}</ul></dd>
            </div>
            {number > 1 && (
              <div>
                <dt>This revision</dt>
                <dd className="diff" aria-label="What changed in this revision">
                  {view.revision.summary.map((s) => <span key={s} className={/retained|kept|Restored/i.test(s) ? "is-kept" : /refresh|will run/i.test(s) ? "is-run" : ""}>{s}</span>)}
                </dd>
              </div>
            )}
            {view.run && (
              <div>
                <dt>Receipt</dt>
                <dd className="receipt-line num" aria-label="Run receipt">
                  <span>{running ? "Searching" : view.run.status === "partial" ? "Partly finished" : view.run.status === "failed" ? "Couldn't finish" : "Done"}</span>
                  <span>{view.run.stats.externalCalls}{view.run.stats.maxCalls ? ` of ${view.run.stats.maxCalls}` : ""} searches</span>
                  {view.run.stats.cacheHits > 0 && <span>{view.run.stats.cacheHits} from cache</span>}
                  <span>{view.run.stats.reusedEvidence} reused</span>
                  <span>${(view.run.stats.costMicroUsd / 1e6).toFixed(4)} spent</span>
                  {view.run.status !== "running" && <span>{(view.run.stats.durationMs / 1000).toFixed(1)} s</span>}
                  <span>{view.run.mode === "live" ? "live" : "replay"} · {provider ?? ""}</span>
                </dd>
              </div>
            )}
          </dl>
        </details>
      </aside>

      {!wide && selected && shown && (
        <Sheet title="Receipt" onClose={() => setSelected(null)}>
          <ReceiptDetail item={shown} backs={backs} />
        </Sheet>
      )}
    </div>
    </div>
  );
}
