import { describe, expect, it } from "vitest";
import { BusinessPage, CONTRACTS_VERSION, FeedHandle, FeedPage, FeedPost, PageEditInput, PublishReelInput } from "../src/index.js";

const business = { handle: "masala-co-cafe", name: "Masala & Co. Café", city: "Bengaluru" };
const post = { id: `post_${"a".repeat(20)}`, business, caption: "Filter coffee, the way you remember it", language: "en-IN" as const, replay: false, publishedAt: "2026-12-06T10:00:00.000Z", videoPath: "/v1/feed/x/video", posterPath: "/v1/feed/x/poster" };

describe("the Scout feed contracts (FEED-01)", () => {
  it("is at least contracts 0.21.0", () => expect(Number(CONTRACTS_VERSION.split(".")[1])).toBeGreaterThanOrEqual(21));

  it("accepts handles of 3 to 30 lower-case letters, digits and inner hyphens", () => {
    for (const ok of ["abc", "masala-co-cafe", "a1b", "x".repeat(30)]) expect(FeedHandle.safeParse(ok).success, ok).toBe(true);
    for (const bad of ["ab", "x".repeat(31), "-abc", "abc-", "Abc", "a b c", "a_b_c", "café", "a/b/c", ""]) expect(FeedHandle.safeParse(bad).success, bad).toBe(false);
  });

  it("holds a post, a page of posts and a business page", () => {
    expect(FeedPost.parse(post).business.handle).toBe("masala-co-cafe");
    expect(FeedPage.parse({ posts: [post], nextCursor: null }).posts).toHaveLength(1);
    expect(BusinessPage.parse({ business, posts: [post] }).business.name).toBe("Masala & Co. Café");
  });

  it("refuses a post with a malformed id or no replay label", () => {
    expect(FeedPost.safeParse({ ...post, id: "post_nope" }).success).toBe(false);
    const { replay: _drop, ...unlabelled } = post;
    expect(FeedPost.safeParse(unlabelled).success).toBe(false);
  });

  it("takes an investigation, a render job id and an optional caption to post, and trims it", () => {
    const input = { investigationId: "inv_1", jobId: `render_${"b".repeat(20)}` };
    expect(PublishReelInput.parse({ ...input, caption: "  hello  " }).caption).toBe("hello");
    expect(PublishReelInput.safeParse({ ...input, jobId: "job_1" }).success).toBe(false);
    expect(PublishReelInput.safeParse({ jobId: input.jobId }).success).toBe(false);
    expect(PublishReelInput.safeParse({ ...input, caption: "x".repeat(141) }).success).toBe(false);
  });

  it("lets the owner change the bio and the logo but never the handle", () => {
    expect(PageEditInput.parse({ bio: " Small-batch coffee ", logo: null })).toEqual({ bio: "Small-batch coffee", logo: null });
    expect(PageEditInput.parse({ handle: "other" } as unknown)).toEqual({});
    expect(PageEditInput.safeParse({ bio: "x".repeat(161) }).success).toBe(false);
  });
});
