import { useContext, useEffect, type ReactNode } from "react";
import { AccountControls, AppBrand } from "./AccountGate";
import { SoundToggle } from "../landing/SoundToggle";
import { WorkspaceNav, type WorkspacePage } from "./WorkspaceNav";
import { CallsInvite } from "./CallsInvite";
import { lastResearch, rememberResearch, type ResearchLocation } from "../lib/workflow";
import "../styles/workflow.css";

export function WorkflowShell({ page, research, children }: {
  page: Exclude<WorkspacePage, "research"> | "onboarding";
  research?: ResearchLocation;
  children: ReactNode;
}) {
  const account = useContext(AccountControls);
  useEffect(() => rememberResearch(research), [research?.id, research?.revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const reach = research ?? lastResearch();
  return (
    <div className={page === "onboarding" ? "creative-workspace creative-onboarding" : "creative-workspace"}>
      <a className="skip" href="#main">Skip to content</a>
      <header className="creative-header workspace-header">
        <AppBrand />
        <div className="header-end">{page !== "onboarding" && page !== "outreach" && <CallsInvite />}<SoundToggle />{account}</div>
      </header>
      <main className="creative-main" id="main" tabIndex={-1}>{children}</main>
      {page !== "onboarding" && <WorkspaceNav page={page} research={reach} />}
    </div>
  );
}
