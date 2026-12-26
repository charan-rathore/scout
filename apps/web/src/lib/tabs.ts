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

type Entry = Omit<PhoneTab, "current" | "id">;
interface NavState { page: WorkspacePage; research?: ResearchLocation; demo?: boolean; talk?: boolean }

/**
 * Where each place lives and what a demo visitor may see, for the phone bar and the computer rail alike.
 * A missing entry is one this visitor does not get.
 */
function places({ page, research, demo }: NavState) {
  return {
    findings: workflowHref("/app", research),
    reels: workflowHref("/app/storyboard", research),
    scout: page === "research" ? undefined : TALK_HREF,
    calls: demo ? null : "/app/outreach",
    offer: demo ? null : "/app/offer",
    shop: workflowHref("/app/profile", research),
  };
}

/** The phone tab bar for a page. `talk` is the screen where the big Scout is already on stage, so Scout is where she is. */
export function phoneTabs(state: NavState): PhoneTab[] {
  const { page, demo, talk } = state;
  const to = places(state);
  const current = talk ? "scout" : CURRENT[page];
  const tab = (id: TabId, en: string, hi: string, href?: string): PhoneTab => ({ id, label: { en, hi }, href, current: id === current });
  return [
    tab("findings", "Findings", "खोज", to.findings),
    tab("reels", "Reels", "रीलें", to.reels),
    tab("scout", talk ? "Tap Scout" : "Scout", talk ? "बोलिए" : "Scout", to.scout),
    ...(to.calls ? [tab("calls", "Calls", "कॉल", to.calls)] : []),
    tab("shop", "Shop", "दुकान", to.shop),
    ...(demo ? [tab("signin", "Sign in", "साइन इन", "/app/sign-in")] : []),
  ];
}

export type RailId = "talk" | "findings" | "reels" | "calls" | "offer" | "shop";
export interface RailItem extends Entry { id: RailId; current: boolean }

/**
 * The rail on computers (Figma 2:638). Price and stock has room for a place of its own, and "Talk" is listed only on
 * the talk screen: everywhere else the rail draws Scout as a card above these.
 */
export function railItems(state: NavState): RailItem[] {
  const { page, talk } = state;
  const to = places(state);
  const current: RailId = talk ? "talk" : page === "research" ? "findings" : page === "storyboard" ? "reels" : page === "outreach" ? "calls" : page === "offer" ? "offer" : "shop";
  const item = (id: RailId, en: string, hi: string, href?: string): RailItem => ({ id, label: { en, hi }, href, current: id === current });
  return [
    ...(talk ? [item("talk", "Talk", "बात करें", to.scout)] : []),
    item("findings", "Findings", "खोज", to.findings),
    item("reels", "Reels", "रीलें", to.reels),
    ...(to.calls ? [item("calls", "Business calls", "बिज़नेस कॉल", to.calls)] : []),
    ...(to.offer ? [item("offer", "Price and stock", "दाम और स्टॉक", to.offer)] : []),
    item("shop", "Your shop", "आपकी दुकान", to.shop),
  ];
}
