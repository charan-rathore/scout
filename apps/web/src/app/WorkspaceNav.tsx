import { workflowHref, type ResearchLocation } from "../lib/workflow";
import { phoneTabs, type WorkspacePage } from "../lib/tabs";
import { useKeyboardOpen, useOwnerLang, usePhone } from "../lib/phone";
import { inDemo, leaveDemo } from "./AccountGate";
import { LockIcon } from "./LockIcon";
import { TabIcon } from "./TabIcon";
import { askForCall } from "../lib/call-intent";
import { Bird } from "../landing/Bird";
import "../styles/phone-nav.css";

interface Props {
  page: WorkspacePage;
  research?: ResearchLocation;
  /** The big Scout is on screen, so the bar shows no second bird (phones). */
  talk?: boolean;
  /** Starts the call on the page that owns it; elsewhere Scout is a link to that page. */
  onTalk?: () => void;
}

export function WorkspaceNav(props: Props) {
  return usePhone() ? <PhoneTabs {...props} /> : <WorkflowDock {...props} />;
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

function WorkflowDock({ page, research }: Props) {
  const onTool = page === "outreach" || page === "offer";
  return (
    <footer className="workspace-dock">
      <nav className="workspace-nav" aria-label="Workspace">
        <ol aria-label="Reel workflow">
          <li><a href={workflowHref("/app/profile", research)} aria-current={page === "profile" ? "page" : undefined}>Profile</a></li>
          <li aria-hidden="true">→</li>
          <li><a href={workflowHref("/app", research)} aria-current={page === "research" ? "page" : undefined}>Research</a></li>
          <li aria-hidden="true">→</li>
          <li>{research ? (
            <a href={workflowHref("/app/storyboard", research)} aria-current={page === "storyboard" ? "page" : undefined}>Storyboard</a>
          ) : (
            <span className="is-locked" aria-disabled="true" title="Opens after you run research">
              <LockIcon />Storyboard<span className="sr-only"> (available after research)</span>
            </span>
          )}</li>
        </ol>
        {!inDemo() && <>
        <button type="button" className="workspace-tools" popoverTarget="workspace-tools"
          data-active={onTool || undefined} aria-label={onTool ? `Tools · ${page === "outreach" ? "Business calls" : "Price & stock offer"}` : "Tools"}>
          Tools <span aria-hidden="true">⌃</span>
        </button>
        <div id="workspace-tools" className="workspace-tools-menu" popover="auto">
          <a href="/app/outreach" aria-current={page === "outreach" ? "page" : undefined}>Business calls</a>
          <a href="/app/offer" aria-current={page === "offer" ? "page" : undefined}>Price &amp; stock offer</a>
        </div>
        </>}
      </nav>
    </footer>
  );
}
