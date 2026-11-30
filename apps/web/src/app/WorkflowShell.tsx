import type { ReactNode } from "react";
import { Bird } from "../landing/Bird";
import { workflowHref, type ResearchLocation } from "../lib/workflow";
import "../styles/workflow.css";

export function WorkflowShell({ page, research, children }: {
  page: "profile" | "storyboard";
  research?: ResearchLocation;
  children: ReactNode;
}) {
  return (
    <div className="creative-workspace">
      <header className="creative-header">
        <a href="/" className="creative-brand" aria-label="Scout home"><Bird size={28} /> Scout</a>
        <nav aria-label="Workspace">
          <a href={workflowHref("/app/profile", research)} aria-current={page === "profile" ? "page" : undefined}>Business profile</a>
          <a href={workflowHref("/app", research)}>Research</a>
          {research && <a href={workflowHref("/app/storyboard", research)} aria-current={page === "storyboard" ? "page" : undefined}>Storyboard</a>}
        </nav>
      </header>
      <main className="creative-main" id="main">{children}</main>
    </div>
  );
}
