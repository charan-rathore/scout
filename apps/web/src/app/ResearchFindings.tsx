import { useId, useRef, useState, type KeyboardEvent } from "react";
import { type EvidenceView, type InvestigationView, type TaskKind } from "@scout/contracts";
import { SourceMark } from "../landing/SourceMark";
import { findingSource, sourcesOf, TAB_CLAIM, type FindingSource } from "./finding-source";
import "../styles/research-findings.css";

export const APPLICABILITY: Record<EvidenceView["applicability"], { label: string; tone: string }> = {
  active: { label: "New", tone: "new" },
  reused: { label: "Retained", tone: "kept" },
  preserved: { label: "Kept as you asked", tone: "kept" },
  needs_check: { label: "Needs a check", tone: "check" },
  excluded: { label: "Set aside", tone: "out" },
};
export const CLAIM: Record<EvidenceView["claimType"], string> = {
  observation: "Observation",
  anecdote: "Customer said",
  inferred_pattern: "Inferred",
  hypothesis: "Hypothesis",
};

/** What one kind of search came to: a label and a tone, and why it failed when it did. */
export type TaskState = { label: string; tone: string; why?: string } | null;

/** The tabs in the order drawn: what customers said first. */
export const TAB_ORDER: TaskKind[] = ["consumer_discussions", "comparable_ads", "search_trends", "price_check"];
const TAB_NAME: Record<TaskKind, string> = {
  consumer_discussions: "Customers",
  comparable_ads: "Ads",
  search_trends: "Searches",
  price_check: "Prices",
};

/** Rows a tab shows before "Show all". */
const FIRST = 5;

/**
 * The findings as receipt cards under one segmented tab per kind of search, with a count each. The tab opened first is
 * the first one with findings, so an empty search never takes the stage. Conclusions that are not the headline follow
 * the cards, marked as Scout's own.
 */
export function ResearchFindings({
  kinds,
  grouped,
  stateOf,
  revision,
  running,
  selectedId,
  notes,
  onSelect,
}: {
  kinds: TaskKind[];
  grouped: Map<TaskKind, EvidenceView[]>;
  stateOf: (k: TaskKind) => TaskState;
  revision: number;
  running: boolean;
  selectedId?: string;
  notes: InvestigationView["insights"];
  onSelect: (e: EvidenceView) => void;
}) {
  const id = useId();
  const [picked, setPicked] = useState<TaskKind | null>(null);
  const [expanded, setExpanded] = useState<Set<TaskKind>>(new Set());
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  if (kinds.length === 0) return null;

  const first = kinds.find((k) => (grouped.get(k)?.length ?? 0) > 0) ?? kinds[0]!;
  const tab = picked && kinds.includes(picked) ? picked : first;

  const move = (e: KeyboardEvent, i: number) => {
    const to =
      e.key === "ArrowRight" ? (i + 1) % kinds.length
      : e.key === "ArrowLeft" ? (i - 1 + kinds.length) % kinds.length
      : e.key === "Home" ? 0
      : e.key === "End" ? kinds.length - 1
      : -1;
    if (to < 0) return;
    e.preventDefault();
    setPicked(kinds[to]!);
    tabs.current[to]?.focus();
  };

  const all = grouped.get(tab) ?? [];
  const st = stateOf(tab);
  const open = expanded.has(tab);
  const rows = open ? all : all.slice(0, FIRST);
  const from = sourcesOf(all);

  return (
    <section className="finds" aria-label="What Scout found">
      <div className="finds-tabs" role="tablist" aria-label="Kinds of research">
        {kinds.map((k, i) => {
          const list = grouped.get(k) ?? [];
          const s = stateOf(k);
          const on = k === tab;
          return (
            <button
              key={k}
              ref={(el) => { tabs.current[i] = el; }}
              type="button"
              role="tab"
              id={`${id}-tab-${k}`}
              aria-selected={on}
              aria-controls={`${id}-panel`}
              tabIndex={on ? 0 : -1}
              className={`finds-tab${on ? " is-on" : ""}${list.length === 0 ? " is-empty" : ""}`}
              onClick={() => setPicked(k)}
              onKeyDown={(e) => move(e, i)}
            >
              <span className="finds-tab-name">{TAB_NAME[k]}</span>
              {s?.tone === "run" && list.length === 0 ? (
                <span className="finds-count is-run" aria-label="searching">…</span>
              ) : s?.tone === "out" ? (
                <span className="finds-count is-out" aria-label="couldn't finish">!</span>
              ) : (
                <span className="finds-count num">{list.length}</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="finds-panel" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`}>
        {st && st.label !== "Searched" && (all.length > 0 || st.tone === "run") && (
          <p className="finds-status">
            <b className={`state-${st.tone}`}>{st.label}</b>
            {from.length > 0 && <> · from <SourceList list={from} /></>}
            {all.length > 0 && <span className="num"> · {all.length} found</span>}
          </p>
        )}
        {st?.tone === "run" && all.length === 0 && (
          <div className="finds-skeleton" aria-hidden><i /><i /></div>
        )}
        {st?.tone === "out" && <p className="finds-empty">{st.why}. Other research is unaffected.</p>}
        {all.length === 0 && st?.tone !== "run" && st?.tone !== "out" && !running && (
          <p className="finds-empty">
            Nothing matched this search. Try a wider one, such as a looser price or fewer topics.
          </p>
        )}
        {rows.length > 0 && (
          <ul className="finds-list">
            {rows.map((e) => {
              const a = APPLICABILITY[e.applicability];
              const src = findingSource(e);
              const claim = e.claimType !== TAB_CLAIM[tab];
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    className={`find tone-${a.tone} claim-${e.claimType}${selectedId === e.id ? " is-sel" : ""}`}
                    aria-current={selectedId === e.id ? "true" : undefined}
                    onClick={() => onSelect(e)}
                  >
                    <span className="find-src">
                      <SourceMark of={src.mark} />
                      <span className="find-src-name">{src.name}</span>
                      {src.where && <span className="find-src-where">{src.where}</span>}
                      {(claim || revision > 1 || e.applicability !== "active") && (
                        <span className="find-tags">
                          {claim && <span className={`find-claim claim-${e.claimType}`}>{CLAIM[e.claimType]}</span>}
                          {(revision > 1 || e.applicability !== "active") && (
                            <span className={`badge badge-${a.tone}`}>{a.label}</span>
                          )}
                        </span>
                      )}
                    </span>
                    <span className="find-title">{e.title}</span>
                    {e.snippet && <span className="find-snip">{e.snippet}</span>}
                    <span className="find-meta">
                      <span>{e.provenance.mode === "live" ? "live" : "replay"}</span>
                      {e.attributes.priceInr ? <b>₹{e.attributes.priceInr.toLocaleString("en-IN")}</b> : null}
                      {e.attributes.variants ? (
                        <span>+{e.attributes.variants - 1} similar ad{e.attributes.variants - 1 === 1 ? "" : "s"}</span>
                      ) : null}
                    </span>
                    {e.note && <span className="find-note">{e.note}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {all.length > FIRST && (
          <button
            type="button"
            className="text-link finds-more"
            aria-expanded={open}
            onClick={() =>
              setExpanded((s) => {
                const n = new Set(s);
                if (open) n.delete(tab);
                else n.add(tab);
                return n;
              })
            }
          >
            {open ? "Show fewer" : `Show all ${all.length}`}
          </button>
        )}
        {notes.map((n) => {
          const first = [...grouped.values()].flat().find((e) => e.id === n.basis[0]);
          return (
            <button key={n.text} type="button" className="find claim-inferred_pattern" onClick={() => first && onSelect(first)}>
              <span className="find-src">
                <span className="find-src-name">{n.claimType === "hypothesis" ? "Scout's hypothesis" : "Scout inferred"}</span>
              </span>
              <span className="find-title">{n.text}</span>
              <span className="find-meta"><span>from {n.basis.length} source{n.basis.length === 1 ? "" : "s"}</span></span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** "Reddit", "Reddit and YouTube", "Reddit, YouTube and 2 more", each name led by its mark. */
function SourceList({ list }: { list: FindingSource[] }) {
  const shown = list.length <= 3 ? list : list.slice(0, 2);
  const more = list.length - shown.length;
  return (
    <>
      {shown.map((s, i) => (
        <span key={s.mark + s.name}>
          {i > 0 && (i === shown.length - 1 && !more ? " and " : ", ")}
          <span className="finds-from"><SourceMark of={s.mark} />{s.name}</span>
        </span>
      ))}
      {more > 0 && ` and ${more} more`}
    </>
  );
}
