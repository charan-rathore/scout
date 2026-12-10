import { workflowHref, type ResearchLocation } from "../lib/workflow";
import { inDemo } from "./AccountGate";
import { LockIcon } from "./LockIcon";
import { businessCallsShown } from "../lib/features";

export type WorkspacePage = "research" | "storyboard" | "profile" | "outreach" | "offer";

export function WorkspaceNav({ page, research }: { page: WorkspacePage; research?: ResearchLocation }) {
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
        {(businessCallsShown || !inDemo()) && <>
        <button type="button" className="workspace-tools" popoverTarget="workspace-tools"
          data-active={onTool || undefined} aria-label={onTool ? `Tools · ${page === "outreach" ? "Business calls" : "Price & stock offer"}` : "Tools"}>
          Tools <span aria-hidden="true">⌃</span>
        </button>
        <div id="workspace-tools" className="workspace-tools-menu" popover="auto">
          {businessCallsShown && <a href="/app/outreach" aria-current={page === "outreach" ? "page" : undefined}>Business calls</a>}
          {!inDemo() && <a href="/app/offer" aria-current={page === "offer" ? "page" : undefined}>Price &amp; stock offer</a>}
        </div>
        </>}
      </nav>
    </footer>
  );
}
