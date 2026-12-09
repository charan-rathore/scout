import { useContext, useEffect, type ReactNode } from "react";
import { AccountControls, AppBrand } from "./AccountGate";
import { SoundToggle } from "../landing/SoundToggle";
import { LockIcon } from "./LockIcon";
import { lastResearch, rememberResearch, workflowHref, type ResearchLocation } from "../lib/workflow";
import "../styles/workflow.css";

export function WorkflowShell({ page, research, children }: {
  page: "profile" | "storyboard" | "onboarding" | "outreach";
  research?: ResearchLocation;
  children: ReactNode;
}) {
  const account = useContext(AccountControls);
  useEffect(() => rememberResearch(research), [research?.id, research?.revision]); // eslint-disable-line react-hooks/exhaustive-deps
  // The three steps are always on the map; Storyboard opens once there is research to write it from.
  const reach = research ?? lastResearch();
  return (
    <div className={page === "onboarding" ? "creative-workspace creative-onboarding" : "creative-workspace"}>
      <header className="creative-header">
        <AppBrand />
        {page !== "onboarding" && <nav aria-label="Workspace">
          <a href={workflowHref("/app", research)}>Research</a>
          <a href="/app/outreach" aria-current={page === "outreach" ? "page" : undefined}>Business calls</a>
          {reach ? (
            <a href={workflowHref("/app/storyboard", reach)} aria-current={page === "storyboard" ? "page" : undefined}>Storyboard</a>
          ) : (
            <span className="is-locked" aria-disabled="true" title="Opens after you run research">
              <LockIcon />Storyboard<span className="sr-only"> (locked: run research first)</span>
            </span>
          )}
        </nav>}
        <div className="header-end"><SoundToggle />{account}</div>
      </header>
      <main className="creative-main" id="main">{children}</main>
    </div>
  );
}
