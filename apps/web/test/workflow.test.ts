import { afterEach, describe, expect, it, vi } from "vitest";
import { blocksUntilProfileConfirmed, businessSetupHref, lastResearch, rememberResearch, setupDestination, voiceStoryboardHref } from "../src/lib/workflow";
import { openWorkspace, type WorkspaceSummary } from "../src/lib/accounts";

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

describe("voice storyboard handoff", () => {
  const result = (status = "completed", evidence = [{ applicability: "active" }], runRevision = 2) => ({
    investigation: { id: "inv_1" },
    revision: { number: 2 },
    run: { revisionNumber: runRevision, status },
    evidence,
  }) as Parameters<typeof voiceStoryboardHref>[0];

  it("opens the exact research revision after a completed or usable partial run", () => {
    expect(voiceStoryboardHref(result())).toBe("/app/storyboard?investigation=inv_1&revision=2");
    expect(voiceStoryboardHref(result("partial"))).toBe("/app/storyboard?investigation=inv_1&revision=2");
  });

  it("keeps the conversation open for unfinished, failed and empty results", () => {
    for (const status of ["queued", "running", "failed", "cancelled"]) {
      expect(voiceStoryboardHref(result(status))).toBeUndefined();
    }
    expect(voiceStoryboardHref(result("completed", []))).toBeUndefined();
    expect(voiceStoryboardHref(result("completed", [{ applicability: "excluded" }]))).toBeUndefined();
    expect(voiceStoryboardHref(result("completed", [{ applicability: "active" }], 1))).toBeUndefined();
  });
});
