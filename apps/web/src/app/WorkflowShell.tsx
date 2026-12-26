import { useContext, useEffect, type ReactNode } from "react";
import { AccountControls, AppBrand } from "./AccountGate";
import { WorkspaceNav } from "./WorkspaceNav";
import type { WorkspacePage } from "../lib/tabs";
import { usePhone, useRailLayout } from "../lib/phone";
import { lastResearch, rememberResearch, type ResearchLocation } from "../lib/workflow";
import "../styles/workflow.css";

export function WorkflowShell({ page, research, title, tag, children }: {
  page: Exclude<WorkspacePage, "research"> | "onboarding";
  research?: ResearchLocation;
  /** The page's name, shown in the phone's top bar (computers keep the heading in the page). */
  title?: string;
  tag?: ReactNode;
  children: ReactNode;
}) {
  const account = useContext(AccountControls);
  useEffect(() => rememberResearch(research), [research?.id, research?.revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const reach = research ?? lastResearch();
  const phone = usePhone();
  // The rail reads before the page; the tab bar at the bottom reads after it.
  const rail = useRailLayout();
  const showRail = rail && page !== "onboarding";
  const nav = page !== "onboarding" && <WorkspaceNav page={page} research={reach} />;
  return (
    <div className={page === "onboarding" ? "creative-workspace creative-onboarding" : "creative-workspace"}>
      <a className="skip" href="#main">Skip to content</a>
      {showRail && nav}
      {!showRail && (
        <header className="creative-header workspace-header">
          <AppBrand />
          {phone && title && <h1 className="bar-title">{title}</h1>}
          {phone && tag}
          <div className="header-end">{account}</div>
        </header>
      )}
      <main className="creative-main" id="main" tabIndex={-1}>{children}</main>
      {!rail && nav}
    </div>
  );
}
