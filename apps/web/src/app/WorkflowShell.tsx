import { useContext, useEffect, type ReactNode } from "react";
import { AccountControls, AppBrand } from "./AccountGate";
import { WorkspaceNav } from "./WorkspaceNav";
import type { WorkspacePage } from "../lib/tabs";
import { useRailLayout } from "../lib/phone";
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
  // The rail reads before the page; the tab bar at the bottom reads after it.
  const rail = useRailLayout();
  const nav = page !== "onboarding" && <WorkspaceNav page={page} research={reach} />;
  return (
    <div className={page === "onboarding" ? "creative-workspace creative-onboarding" : "creative-workspace"}>
      <a className="skip" href="#main">Skip to content</a>
      {rail && nav}
      <header className="creative-header workspace-header">
        <AppBrand />
        <div className="header-end">{account}</div>
      </header>
      <main className="creative-main" id="main" tabIndex={-1}>{children}</main>
      {!rail && nav}
    </div>
  );
}
