import { TALK_HREF, workflowHref, type ResearchLocation } from "./workflow";

export type WorkspacePage = "research" | "storyboard" | "profile" | "outreach" | "offer";
export type TabId = "findings" | "reels" | "scout" | "calls" | "shop" | "signin";
export interface PhoneTab {
  id: TabId;
  label: { en: string; hi: string };
  /** Missing only for Scout on the research page, where it starts the call in place. */
  href?: string;
  current: boolean;
}

const CURRENT: Record<WorkspacePage, TabId> = { research: "findings", storyboard: "reels", outreach: "calls", profile: "shop", offer: "shop" };

/** The phone tab bar for a page. `talk` is the screen where the big Scout is already on stage, so Scout is where she is. */
export function phoneTabs({ page, research, demo, talk }: { page: WorkspacePage; research?: ResearchLocation; demo?: boolean; talk?: boolean }): PhoneTab[] {
  const current = talk ? "scout" : CURRENT[page];
  const tab = (id: TabId, en: string, hi: string, href?: string): PhoneTab => ({ id, label: { en, hi }, href, current: id === current });
  return [
    tab("findings", "Findings", "खोज", workflowHref("/app", research)),
    tab("reels", "Reels", "रीलें", workflowHref("/app/storyboard", research)),
    tab("scout", talk ? "Tap Scout" : "Scout", talk ? "बोलिए" : "Scout", page === "research" ? undefined : TALK_HREF),
    ...(demo ? [] : [tab("calls", "Calls", "कॉल", "/app/outreach")]),
    tab("shop", "Shop", "दुकान", workflowHref("/app/profile", research)),
    ...(demo ? [tab("signin", "Sign in", "साइन इन", "/app/sign-in")] : []),
  ];
}
