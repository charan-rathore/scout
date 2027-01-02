import { useContext, useEffect, useLayoutEffect, useState } from "react";
import { modeLabel, TALK_HREF, type ResearchLocation } from "../lib/workflow";
import { phoneTabs, railItems, type WorkspacePage } from "../lib/tabs";
import { useKeyboardOpen, useOwnerLang, useRailLayout } from "../lib/phone";
import { api } from "../lib/api";
import { AccountControls, AppBrand, inDemo, leaveDemo } from "./AccountGate";
import { TabIcon } from "./TabIcon";
import { askForCall } from "../lib/call-intent";
import { Bird } from "../landing/Bird";
import "../styles/phone-nav.css";
import "../styles/side-rail.css";
import "../styles/desktop.css";

interface Props {
  page: WorkspacePage;
  research?: ResearchLocation;
  /** The big Scout is on screen, so the bar shows no second bird (phones). */
  talk?: boolean;
  /** Starts the call on the page that owns it; elsewhere Scout is a link to that page. */
  onTalk?: () => void;
}

export function WorkspaceNav(props: Props) {
  return useRailLayout() ? <SideRail {...props} /> : <PhoneTabs {...props} />;
}

/** The computer's left rail (Figma 2:638): the mark, Scout, the places, then what mode this is and whose shop. */
function SideRail({ page, research, talk, onTalk }: Props) {
  const account = useContext(AccountControls);
  const lang = useOwnerLang();
  const hi = lang === "hi";
  const t = (en: string, deva: string) => (hi ? deva : en);
  const replay = useReplayLabel();
  // Toggling a class avoids Blink's stale :has() cache on body when resizing across 1024 px.
  useLayoutEffect(() => {
    document.documentElement.classList.add("has-side-rail");
    return () => document.documentElement.classList.remove("has-side-rail");
  }, []);
  const card = <>
    <span className="side-disc" aria-hidden="true"><Bird size={52} tile={false} blink={false} /></span>
    <span className="side-talk-words">
      <strong>{t("Talk to Scout", "Scout से बात करें")}</strong>
      <small>{page === "research" ? t("Tap, or hold Space", "दबाइए, या Space दबाए रखिए") : t("Tap to start", "शुरू करने के लिए दबाइए")}</small>
    </span>
  </>;
  return (
    <div className="side-rail" lang={hi ? "hi" : undefined}>
      <AppBrand className="side-brand" />
      <nav aria-label="Workspace">
        {!talk && (onTalk && page === "research"
          ? <button type="button" className="side-talk" onClick={onTalk} data-space-ok>{card}</button>
          : <a className="side-talk" href={TALK_HREF} onClick={askForCall}>{card}</a>)}
        <ul>
          {railItems({ page, research, demo: inDemo(), talk }).map(({ id, label, href, current }) => {
            const inside = <><TabIcon id={id} /><span>{label[lang]}</span></>;
            const shared = { className: "side-item", "aria-current": current ? "page" as const : undefined };
            return (
              <li key={id}>
                {href
                  ? <a {...shared} href={href}>{inside}</a>
                  : <button {...shared} type="button" onClick={onTalk} data-space-ok>{inside}</button>}
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="side-foot">
        {replay && <p className="side-mode">{replay}</p>}
        {account}
      </div>
    </div>
  );
}

/** Says so when the data on screen is recorded, on every page the rail is on. */
function useReplayLabel() {
  const [label, setLabel] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api.health(controller.signal).then((health) => setLabel(health.mode === "replay" ? modeLabel(health) : ""), () => undefined);
    return () => controller.abort();
  }, []);
  return label;
}

function PhoneTabs({ page, research, talk, onTalk }: Props) {
  const keyboard = useKeyboardOpen();
  const lang = useOwnerLang();
  return (
    <footer className={talk ? "phone-tabs" : "phone-tabs has-disc"} hidden={keyboard}>
      <nav aria-label="Workspace">
        <ul>
          {phoneTabs({ page, research, demo: inDemo(), talk }).map(({ id, label, href, current }) => {
            const inside = <>
              {id !== "scout" ? <TabIcon id={id} /> : !talk && <span className="phone-disc"><Bird size={62} tile={false} blink={false} /></span>}
              <span lang={lang === "hi" ? "hi" : undefined}>{label[lang]}</span>
            </>;
            const shared = { className: id === "scout" ? "phone-tab phone-tab-scout" : "phone-tab", "aria-current": current ? "page" as const : undefined };
            return (
              <li key={id}>
                {href
                  ? <a {...shared} href={href} onClick={id === "signin" ? leaveDemo : id === "scout" ? askForCall : undefined}>{inside}</a>
                  : <button {...shared} type="button" onClick={onTalk} data-space-ok>{inside}</button>}
              </li>
            );
          })}
        </ul>
      </nav>
    </footer>
  );
}
