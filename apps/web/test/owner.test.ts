import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.fn();
const openWorkspace = vi.fn();
const ownPage = vi.fn();
vi.mock("../src/lib/accounts", async (original) => ({ ...(await original<typeof import("../src/lib/accounts")>()), accountsApi: { session }, openWorkspace }));
vi.mock("../src/lib/api", () => ({ api: { ownPage } }));

const { ownerOfPage } = await import("../src/feed/owner");

const ws = (projectId: string) => ({ projectId, name: projectId, sourceLink: null, language: "en-IN" as const, goal: "" });
const pageOf = (handle: string) => ({ page: { business: { handle, name: "Shop" }, posts: [] } });
const signal = () => new AbortController().signal;

beforeEach(() => vi.clearAllMocks());

describe("is this the signed-in owner's own page? (FEED-03)", () => {
  it("opens the signed-in workspace before asking, so the API sees the right workspace", async () => {
    session.mockResolvedValue({ enabled: true, signedIn: true, accountType: "business", agencyName: null, workspaces: [ws("w1")] });
    ownPage.mockResolvedValue(pageOf("masala-co"));
    expect(await ownerOfPage("masala-co", signal())).toBe(true);
    expect(openWorkspace).toHaveBeenCalledWith(ws("w1"), "business");
    expect(openWorkspace.mock.invocationCallOrder[0]).toBeLessThan(ownPage.mock.invocationCallOrder[0]!);
  });

  it("finds the workspace that owns the page among several, and leaves that one open for Edit and Take down", async () => {
    session.mockResolvedValue({ enabled: true, signedIn: true, accountType: "agency", agencyName: "A", workspaces: [ws("w1"), ws("w2"), ws("w3")] });
    ownPage.mockResolvedValueOnce(pageOf("other-shop")).mockResolvedValueOnce(pageOf("masala-co"));
    expect(await ownerOfPage("masala-co", signal())).toBe(true);
    expect(openWorkspace.mock.calls.map(([w]) => w.projectId)).toEqual(["w1", "w2"]);
  });

  it("says no when none of the account's workspaces owns it, or has no page yet", async () => {
    session.mockResolvedValue({ enabled: true, signedIn: true, accountType: "business", agencyName: null, workspaces: [ws("w1"), ws("w2")] });
    ownPage.mockResolvedValueOnce({ page: null }).mockRejectedValueOnce(new Error("forbidden"));
    expect(await ownerOfPage("masala-co", signal())).toBe(false);
  });

  it("stays public for a visitor: signed out asks nothing of the API", async () => {
    session.mockResolvedValue({ enabled: true, signedIn: false });
    expect(await ownerOfPage("masala-co", signal())).toBe(false);
    expect(ownPage).not.toHaveBeenCalled();
    expect(openWorkspace).not.toHaveBeenCalled();
  });

  it("on a server with no sign-in, the browser's own workspace is asked, as everywhere else", async () => {
    session.mockResolvedValue({ enabled: false });
    ownPage.mockResolvedValue(pageOf("masala-co"));
    expect(await ownerOfPage("masala-co", signal())).toBe(true);
    expect(openWorkspace).not.toHaveBeenCalled();
    ownPage.mockResolvedValue(pageOf("someone-else"));
    expect(await ownerOfPage("masala-co", signal())).toBe(false);
  });

  it("treats a failed session lookup as not the owner, so the page still reads", async () => {
    session.mockRejectedValue(new Error("offline"));
    expect(await ownerOfPage("masala-co", signal())).toBe(false);
  });

  it("stops asking once the page is closed", async () => {
    const c = new AbortController();
    session.mockImplementation(async () => {
      c.abort();
      return { enabled: true, signedIn: true, accountType: "business", agencyName: null, workspaces: [ws("w1")] };
    });
    expect(await ownerOfPage("masala-co", c.signal)).toBe(false);
    expect(ownPage).not.toHaveBeenCalled();
  });
});
