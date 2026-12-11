import { describe, expect, it } from "vitest";
import { InstagramNotConnected, composioUserFor, findId, findStatus, postReel, readInsights, sayResults } from "../src/instagram.js";
import type { ComposioConfig } from "../src/composio.js";

const cfgWith = (exec: (tool: string, args: Record<string, unknown>) => { data: Record<string, unknown>; error: string | null }, seen: string[] = []): ComposioConfig => ({
  apiKey: "k", userId: "ignored", baseUrl: "https://x",
  createSession: async (c) => {
    seen.push(c.userId);
    return { execute: async (t, a) => ({ ...exec(t, a ?? {}), logId: "l" }), authorize: async () => ({ redirectUrl: "https://connect.example/ig" }) };
  },
});

describe("Instagram through Composio", () => {
  it("finds ids, status and insights in nested tool results", () => {
    expect(findId({ data: { response_data: { id: "17841400000" } } })).toBe("17841400000");
    expect(findStatus({ response: { status_code: "finished" } })).toBe("FINISHED");
    expect(readInsights({ data: [{ name: "reach", values: [{ value: 1240 }] }, { name: "saved", value: 38 }] })).toEqual({ reach: 1240, saved: 38 });
  });
  it("posts a reel: user, container, wait for FINISHED, publish; as the workspace's own Composio user", async () => {
    const calls: string[] = []; const users: string[] = [];
    let polls = 0;
    const cfg = cfgWith((t, a) => {
      calls.push(t);
      if (t === "INSTAGRAM_GET_USER_INFO") return { data: { id: "17841400001" }, error: null };
      if (t === "INSTAGRAM_POST_IG_USER_MEDIA") { expect(a).toMatchObject({ media_type: "REELS", video_url: "https://v/reel.mp4" }); return { data: { id: "9000000001" }, error: null }; }
      if (t === "INSTAGRAM_GET_POST_STATUS") return { data: { status_code: ++polls < 2 ? "IN_PROGRESS" : "FINISHED" }, error: null };
      return { data: { id: "17900000002" }, error: null };
    }, users);
    const r = await postReel(cfg, "ajanta-sweets", { videoUrl: "https://v/reel.mp4", caption: "Kaju katli, taaza" }, { sleep: async () => {} });
    expect(r.mediaId).toBe("17900000002");
    expect(users).toEqual([composioUserFor("ajanta-sweets")]);
    expect(calls).toEqual(["INSTAGRAM_GET_USER_INFO", "INSTAGRAM_POST_IG_USER_MEDIA", "INSTAGRAM_GET_POST_STATUS", "INSTAGRAM_GET_POST_STATUS", "INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH"]);
  });
  it("asks the owner to connect when Instagram isn't linked", async () => {
    const cfg = cfgWith(() => ({ data: {}, error: "No connected account found for user" }));
    await expect(postReel(cfg, "p1", { videoUrl: "https://v/r.mp4", caption: "x" })).rejects.toBeInstanceOf(InstagramNotConnected);
  });
  it("says results with saves first", () => {
    expect(sayResults({ reach: 1240, saved: 38, shares: 5 })).toMatch(/1,240 logon.*38 ne save.*achha/);
    expect(sayResults({})).toMatch(/abhi/);
  });
});
