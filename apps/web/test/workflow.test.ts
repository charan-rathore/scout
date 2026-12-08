import { afterEach, describe, expect, it, vi } from "vitest";
import { blocksUntilProfileConfirmed, businessSetupHref, setupDestination } from "../src/lib/workflow";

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
    expect(blocksUntilProfileConfirmed("/app", draft)).toBe(true);
    expect(blocksUntilProfileConfirmed("/app/profile", draft)).toBe(true);
    expect(blocksUntilProfileConfirmed("/app", confirmed)).toBe(false);
    expect(blocksUntilProfileConfirmed("/app", null)).toBe(true);
  });

  it("sends everyone else to the research workspace, and ignores a next it does not know", () => {
    at("/app", "");
    expect(businessSetupHref()).toBe("/app/onboarding");
    at("/app/onboarding", "?next=https://elsewhere.example");
    expect(setupDestination()).toBe("/app");
  });
});
