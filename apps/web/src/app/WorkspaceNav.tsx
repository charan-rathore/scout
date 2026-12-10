import { workflowHref, type ResearchLocation } from "../lib/workflow";
import { inDemo } from "./AccountGate";
import { LockIcon } from "./LockIcon";
import { businessCallsShown } from "../lib/features";

export type WorkspacePage = "research" | "storyboard" | "profile" | "outreach" | "offer";

export function WorkspaceNav({ page, research }: { page: WorkspacePage; research?: ResearchLocation }) {
  return (
    <nav className="workspace-nav" aria-label="Workspace">
      <a href={workflowHref("/app", research)} aria-current={page === "research" ? "page" : undefined}>Research</a>
      {research ? (
        <a href={workflowHref("/app/storyboard", research)} aria-current={page === "storyboard" ? "page" : undefined}>Storyboard</a>
      ) : (
        <span className="is-locked" aria-disabled="true" title="Opens after you run research">
          <LockIcon />Storyboard<span className="sr-only"> (locked: run research first)</span>
        </span>
      )}
      <a href={workflowHref("/app/profile", research)} aria-current={page === "profile" ? "page" : undefined}>Business profile</a>
      {businessCallsShown && <a href="/app/outreach" aria-current={page === "outreach" ? "page" : undefined}>Business calls</a>}
      {!inDemo() && <a href="/app/offer" aria-current={page === "offer" ? "page" : undefined}>Price &amp; stock offer</a>}
    </nav>
  );
}
