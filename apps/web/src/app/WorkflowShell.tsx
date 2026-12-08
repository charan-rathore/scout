import { useContext, type ReactNode } from "react";
import { AccountControls, AppBrand } from "./AccountGate";
import { SoundToggle } from "../landing/SoundToggle";
import { workflowHref, type ResearchLocation } from "../lib/workflow";
import "../styles/workflow.css";

export function WorkflowShell({ page, research, children }: {
  page: "profile" | "storyboard" | "onboarding" | "outreach";
  research?: ResearchLocation;
  children: ReactNode;
}) {
  const account = useContext(AccountControls);
  return (
    <div className={page === "onboarding" ? "creative-workspace creative-onboarding" : "creative-workspace"}>
      <header className="creative-header">
        <AppBrand />
        {page !== "onboarding" && <nav aria-label="Workspace">
          <a href={workflowHref("/app", research)}>Research</a>
          <a href="/app/outreach" aria-current={page === "outreach" ? "page" : undefined}>Business calls</a>
          {research && <a href={workflowHref("/app/storyboard", research)} aria-current={page === "storyboard" ? "page" : undefined}>Storyboard</a>}
        </nav>}
        <div className="header-end"><SoundToggle />{account}</div>
      </header>
      <main className="creative-main" id="main">{children}</main>
    </div>
  );
}
