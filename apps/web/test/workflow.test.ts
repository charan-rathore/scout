import { afterEach, describe, expect, it, vi } from "vitest";
import { blocksUntilProfileConfirmed, businessSetupHref, lastResearch, rememberResearch, setupDestination } from "../src/lib/workflow";
import { openWorkspace, type WorkspaceSummary } from "../src/lib/accounts";
import { phoneTabs, railItems, type WorkspacePage } from "../src/lib/tabs";

/** The helpers read the page address, so each case stands in for the page it is on. */
function at(pathname: string, search = "") {
  vi.stubGlobal("location", { pathname, search });
}
afterEach(() => vi.unstubAllGlobals());

describe("sending someone through onboarding and back", () => {
  it("remembers that they were heading for business search", () => {
    at("/app/outreach");
    expect(businessSetupHref()).toBe("/app/onboarding?next=outreach");
  });

  it("returns them to business search once the profile is confirmed", () => {
    at("/app/onboarding", "?next=outreach");
    expect(setupDestination()).toBe("/app/outreach");
  });

  it("still returns the storyboard flow to the storyboard, with its research", () => {
    at("/app/storyboard", "?investigation=inv_1&revision=2");
    expect(businessSetupHref()).toBe("/app/onboarding?investigation=inv_1&revision=2&next=storyboard");
    at("/app/onboarding", "?investigation=inv_1&revision=2&next=storyboard");
    expect(setupDestination()).toBe("/app/storyboard?investigation=inv_1&revision=2");
  });

  it("keeps business calls open for a draft profile, and still holds the other pages", () => {
    const draft = { confirmed: false };
    const confirmed = { confirmed: true };
    expect(blocksUntilProfileConfirmed("/app/outreach", draft)).toBe(false);
    expect(blocksUntilProfileConfirmed("/app/outreach/", draft)).toBe(false);
    expect(blocksUntilProfileConfirmed("/app/outreach", confirmed)).toBe(false);
    expect(blocksUntilProfileConfirmed("/app/outreach", null)).toBe(true);
    expect(blocksUntilProfileConfirmed("/app", draft)).toBe(false); // Scout greets the owner first
    expect(blocksUntilProfileConfirmed("/app/storyboard", draft)).toBe(true);
    expect(blocksUntilProfileConfirmed("/app/profile", draft)).toBe(true);
    expect(blocksUntilProfileConfirmed("/app", confirmed)).toBe(false);
    expect(blocksUntilProfileConfirmed("/app", null)).toBe(false);
    expect(blocksUntilProfileConfirmed("/app/storyboard", null)).toBe(true);
  });

  it("does not carry the setup step on to the next page", () => {
    at("/app/onboarding", "?step=details");
    expect(setupDestination()).toBe("/app");
  });

  it("sends everyone else to the research workspace, and ignores a next it does not know", () => {
    at("/app", "");
    expect(businessSetupHref()).toBe("/app/onboarding");
    at("/app/onboarding", "?next=https://elsewhere.example");
    expect(setupDestination()).toBe("/app");
  });
});

describe("the Storyboard step remembers research only for the workspace it was opened in", () => {
  const workspace = (projectId: string): WorkspaceSummary => ({ projectId, name: projectId, sourceLink: null, language: "en-IN", goal: "" });
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  afterEach(() => {
    store.clear();
    openWorkspace(undefined);
  });

  it("keeps it across pages in the same workspace", () => {
    vi.stubGlobal("sessionStorage", storage);
    openWorkspace(workspace("project-a"));
    rememberResearch({ id: "inv_1", revision: 2 });
    expect(lastResearch()).toEqual({ id: "inv_1", revision: 2 });
  });

  it("does not offer workspace A's investigation in workspace B", () => {
    vi.stubGlobal("sessionStorage", storage);
    openWorkspace(workspace("project-a"));
    rememberResearch({ id: "inv_1", revision: 2 });
    openWorkspace(workspace("project-b"));
    expect(lastResearch()).toBeUndefined();
    rememberResearch(undefined); // opening a page with no research does not bring the old one back
    expect(lastResearch()).toBeUndefined();
    openWorkspace(workspace("project-a"));
    expect(lastResearch()).toEqual({ id: "inv_1", revision: 2 });
  });
});

describe("the phone tab bar", () => {
  const research = { id: "inv_1", revision: 2 };
  const ids = (tabs: ReturnType<typeof phoneTabs>) => tabs.map((t) => t.id);
  const current = (tabs: ReturnType<typeof phoneTabs>) => tabs.filter((t) => t.current).map((t) => t.id);

  it("reads Findings, Reels, Scout, Calls, Shop and keeps the open research", () => {
    const tabs = phoneTabs({ page: "research", research });
    expect(ids(tabs)).toEqual(["findings", "reels", "scout", "calls", "shop"]);
    expect(tabs.map((t) => t.href)).toEqual([
      "/app?investigation=inv_1&revision=2", "/app/storyboard?investigation=inv_1&revision=2", undefined,
      "/app/outreach", "/app/profile?investigation=inv_1&revision=2",
    ]);
  });

  it("marks one tab per route, and Price and stock belongs to Shop", () => {
    const expected: Record<WorkspacePage, string> = { research: "findings", storyboard: "reels", outreach: "calls", profile: "shop", offer: "shop" };
    for (const [page, tab] of Object.entries(expected)) expect(current(phoneTabs({ page: page as WorkspacePage, research }))).toEqual([tab]);
  });

  it("is Scout's own screen while the big bird is on stage", () => {
    const tabs = phoneTabs({ page: "research", talk: true });
    expect(current(tabs)).toEqual(["scout"]);
    expect(tabs[2]!.label).toEqual({ en: "Tap Scout", hi: "बोलिए" });
  });

  it("opens Reels without any research instead of locking it, and sends Scout to the research page from elsewhere", () => {
    const tabs = phoneTabs({ page: "profile" });
    expect(tabs[1]!.href).toBe("/app/storyboard");
    expect(tabs[2]!.href).toBe("/app?talk=1");
  });

  it("gives a demo visitor Sign in as the fifth slot, with no Calls", () => {
    const tabs = phoneTabs({ page: "research", demo: true });
    expect(ids(tabs)).toEqual(["findings", "reels", "scout", "shop", "signin"]);
    expect(tabs[4]!.href).toBe("/app/sign-in");
  });
});

describe("the computer rail", () => {
  const research = { id: "inv_1", revision: 2 };
  const current = (items: ReturnType<typeof railItems>) => items.filter((i) => i.current).map((i) => i.id);

  it("gives Price and stock its own place and links where the phone bar links", () => {
    const items = railItems({ page: "research", research });
    expect(items.map((i) => i.label.en)).toEqual(["Findings", "Reels", "Business calls", "Price and stock", "Your shop"]);
    const tabs = phoneTabs({ page: "research", research });
    for (const id of ["findings", "reels", "calls", "shop"] as const) {
      expect(items.find((i) => i.id === id)!.href).toBe(tabs.find((t) => t.id === id)!.href);
    }
    expect(items.find((i) => i.id === "offer")!.href).toBe("/app/offer");
  });

  it("marks one place per route", () => {
    const expected: Record<WorkspacePage, string> = { research: "findings", storyboard: "reels", outreach: "calls", profile: "shop", offer: "offer" };
    for (const [page, id] of Object.entries(expected)) expect(current(railItems({ page: page as WorkspacePage }))).toEqual([id]);
  });

  it("lists Talk only while the big bird is on stage", () => {
    const items = railItems({ page: "research", talk: true });
    expect(items[0]!.id).toBe("talk");
    expect(current(items)).toEqual(["talk"]);
    expect(railItems({ page: "research" }).some((i) => i.id === "talk")).toBe(false);
  });

  it("drops Business calls and Price and stock for a demo visitor", () => {
    expect(railItems({ page: "profile", demo: true }).map((i) => i.id)).toEqual(["findings", "reels", "shop"]);
  });
});
