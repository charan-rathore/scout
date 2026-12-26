import { useEffect, useRef, useState, type ReactNode } from "react";
import { TASK_LABEL, type EvidenceView, type InvestigationView, type TaskKind } from "@scout/contracts";
import { api } from "../lib/api";
import { workflowHref } from "../lib/workflow";
import type { ShowLang } from "../landing/street-viz";
import { SourceMark } from "../landing/SourceMark";
import { findingSource } from "./finding-source";
import { ScoutDisc } from "./ScoutDisc";
import "../styles/talk.css";

const TASK_HI: Record<TaskKind, string> = {
  comparable_ads: "मिलते-जुलते विज्ञापन",
  consumer_discussions: "लोग क्या कहते हैं",
  price_check: "दाम",
  search_trends: "लोग क्या खोजते हैं",
};
const taskName = (kind: TaskKind, lang: ShowLang) => (lang === "hi" ? TASK_HI[kind] : TASK_LABEL[kind]);
const countOf = (view: InvestigationView | null | undefined, kind: TaskKind) =>
  view?.evidence.filter((e) => e.taskKind === kind && e.applicability !== "excluded").length ?? 0;

/** A screen that replaces another takes focus to its heading, so it is announced and the keyboard is not left nowhere. */
function useHeading(key?: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [key]);
  return heading;
}

/** A research in progress: what was asked, what has come back, and a way to stop. */
export function Searching({ lang, asked, view, note, sourceMode, onStop }: {
  lang: ShowLang;
  asked: string;
  view: InvestigationView | null;
  note?: string;
  /** The replay or live badge, once there are results to label. */
  sourceMode?: ReactNode;
  /** Missing until the research exists: there is nothing to stop yet. */
  onStop?: () => void;
}) {
  const t = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const heading = useHeading();
  return (
    <section className="talk-state" lang={lang} aria-labelledby="state-title">
      <ScoutDisc state="thinking" />
      <h1 id="state-title" ref={heading} tabIndex={-1}>{t("Looking around your street", "आपके आस-पास देख रही हूँ")}</h1>
      {asked && <p className="talk-asked">“{asked}”</p>}
      {sourceMode}
      {view && (
        <ul className="talk-tasks">
          {view.revision.plan.map(({ kind }) => {
            const found = countOf(view, kind);
            const failed = view.run?.errors.some((e) => e.task === kind);
            return (
              <li key={kind} className={found && !failed ? "is-done" : undefined}>
                <i aria-hidden="true" />{taskName(kind, lang)}
                <span className="num">{failed ? t("did not load", "नहीं मिला") : found ? t(`${found} read`, `${found} पढ़े`) : t("reading", "पढ़ रही है")}</span>
              </li>
            );
          })}
        </ul>
      )}
      {note && <p className="talk-note" role="status">{note}</p>}
      {onStop && <button type="button" className="talk-second" onClick={onStop}>{t("Stop", "रोकिए")}</button>}
    </section>
  );
}

/** Something went wrong: what, and the ways on. */
export function TalkProblem({ lang, icon, title, body, sourceMode, primary, secondary, past }: {
  lang: ShowLang;
  icon: "mic" | "warn";
  title: string;
  body: string;
  sourceMode?: ReactNode;
  primary: { label: string; onClick: () => void };
  secondary: { label: string; onClick: () => void };
  past?: () => void;
}) {
  const heading = useHeading(title);
  return (
    <section className="talk-state is-problem" lang={lang} aria-labelledby="state-title">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {icon === "mic"
          ? <path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
          : <path d="M12 4 2.5 20h19L12 4Zm0 6v4.5m0 2.5h.01" />}
      </svg>
      <h1 id="state-title" ref={heading} tabIndex={-1}>{title}</h1>
      <p>{body}</p>
      {sourceMode}
      <button type="button" className="btn btn-primary" onClick={primary.onClick}>{primary.label}</button>
      <button type="button" className="talk-second" onClick={secondary.onClick}>{secondary.label}</button>
      {past && <button type="button" className="talk-second" onClick={past} aria-haspopup="dialog">{lang === "hi" ? "पुरानी खोजें" : "Past searches"}</button>}
    </section>
  );
}

/** What a research that only partly finished has, and what it lacks. */
export function partlyFound(view: InvestigationView, lang: ShowLang): string {
  const names = (kinds: TaskKind[]) => kinds.map((k) => taskName(k, lang)).join(", ");
  const failed = view.run?.errors.flatMap((e) => (e.task ? [e.task] : [])) ?? [];
  const found = view.revision.plan.map((p) => p.kind).filter((k) => !failed.includes(k) && countOf(view, k) > 0);
  if (lang === "hi") return [found.length ? `${names(found)}: मिल गए।` : "", failed.length ? `${names(failed)}: नहीं मिले।` : "खोज पूरी नहीं हुई।"].join(" ").trim();
  return [found.length ? `Found: ${names(found)}.` : "", failed.length ? `Did not load: ${names(failed)}.` : "The search did not finish."].join(" ").trim();
}

/** The customer line and the ad a running call has turned up (wide screens). */
export function FoundSoFar({ view, lang }: { view: InvestigationView; lang: ShowLang }) {
  const pick = (kind: TaskKind) => view.evidence.find((e) => e.taskKind === kind && e.applicability === "active");
  const found = [pick("consumer_discussions"), pick("comparable_ads")].filter((e): e is EvidenceView => !!e);
  if (!found.length) return null;
  return (
    <div className="call-found">
      <b>{lang === "hi" ? "अब तक मिला" : "Found so far"}</b>
      {found.map((e) => {
        const { mark, name } = findingSource(e);
        return (
          <article className="talk-card" key={e.id}>
            <b><SourceMark of={mark} />{name}</b>
            <p>{e.snippet || e.title}</p>
            {e.provenance.mode === "replay" && <small>{lang === "hi" ? "नमूना" : "sample"}</small>}
          </article>
        );
      })}
    </div>
  );
}

const TRIES = ["Iss hafte kya promote karu?", "Find ads for filter coffee.", "Sunday breakfast ka reel banao."];

/** Beside Scout on a wide screen: the last research, and things to say. */
export function TalkAside({ lang, latest }: { lang: ShowLang; latest?: string }) {
  const t = (en: string, hi: string) => (lang === "hi" ? hi : en);
  const [last, setLast] = useState<InvestigationView>();
  useEffect(() => {
    if (!latest) return setLast(undefined);
    const stop = new AbortController();
    api.get(latest, undefined, stop.signal).then(setLast, () => undefined);
    return () => stop.abort();
  }, [latest]);
  return (
    <div className="talk-aside">
      {last && (
        <div className="talk-card">
          <b>{t("From last time", "पिछली बार")}</b>
          <p className="talk-last">{last.investigation.title}</p>
          <small>{([["consumer_discussions", "customer posts", "ग्राहक पोस्ट"], ["comparable_ads", "ads", "विज्ञापन"], ["search_trends", "searches", "खोजें"]] as const)
            .flatMap(([kind, en, hi]) => (countOf(last, kind) ? [`${countOf(last, kind)} ${t(en, hi)}`] : [])).join(" · ")}</small>
          <a className="text-link" href={workflowHref("/app", { id: last.investigation.id })}>{t("Open findings", "नतीजे खोलिए")}</a>
        </div>
      )}
      <div className="talk-card">
        <b>{t("Try saying", "ऐसे कहिए")}</b>
        {TRIES.map((line) => <p key={line}>"{line}"</p>)}
      </div>
    </div>
  );
}
