import { describe, expect, it } from "vitest";
import { canNativeShare, copyLink, nativeShareData, shareTargets, shareText } from "../src/lib/share";

const url = "https://scout.example/v1/reels?t=abc.def_123&x=1";
const hrefOf = (id: string, language: "hi-IN" | "en-IN" = "en-IN") => shareTargets(url, language).find((t) => t.id === id)!.href;

describe("the share menu targets (SHARE-01)", () => {
  it("lists WhatsApp first, then the other places, each with a label and a link", () => {
    const targets = shareTargets(url, "en-IN");
    expect(targets.map((t) => t.id)).toEqual(["whatsapp", "x", "telegram", "facebook", "linkedin", "email"]);
    expect(targets.every((t) => t.label && t.href)).toBe(true);
  });

  it("keeps the WhatsApp message from WA-01, link whole", () => {
    expect(hrefOf("whatsapp")).toBe(`https://wa.me/?text=${encodeURIComponent(`My new reel, made with Scout: ${url}\n(The link works for 7 days.)`)}`);
  });

  it("sends the words and the link to X and Telegram separately, and only the link to Facebook and LinkedIn", () => {
    const x = new URL(hrefOf("x"));
    expect(x.origin + x.pathname).toBe("https://x.com/intent/post");
    expect(x.searchParams.get("url")).toBe(url);
    expect(x.searchParams.get("text")).toBe(shareText("en-IN"));
    const tg = new URL(hrefOf("telegram"));
    expect(tg.searchParams.get("url")).toBe(url);
    expect(new URL(hrefOf("facebook")).searchParams.get("u")).toBe(url);
    expect(new URL(hrefOf("linkedin")).searchParams.get("url")).toBe(url);
  });

  it("writes the email with percent-escaped spaces and the full message, in the reel's language", () => {
    const href = hrefOf("email", "hi-IN");
    expect(href.startsWith("mailto:?subject=")).toBe(true);
    expect(href).not.toContain("+");
    const body = decodeURIComponent(href.split("&body=")[1]!);
    expect(body).toContain(url);
    expect(body).toContain("Meri nayi reel");
  });

  it("gives the phone's share sheet the words and the link", () => {
    expect(nativeShareData(url, "hi-IN")).toEqual({ title: "Scout reel", text: "Meri nayi reel, Scout ke saath banayi.", url });
  });

  it("knows whether the browser can open a share sheet", () => {
    expect(canNativeShare({ share: async () => undefined })).toBe(true);
    expect(canNativeShare({} as Navigator)).toBe(false);
    expect(canNativeShare(undefined)).toBe(false);
  });

  it("copies the link, and reports a refusal instead of throwing", async () => {
    const seen: string[] = [];
    expect(await copyLink(url, { writeText: async (t) => void seen.push(t) })).toBe(true);
    expect(seen).toEqual([url]);
    expect(await copyLink(url, { writeText: async () => { throw new Error("denied"); } })).toBe(false);
    expect(await copyLink(url, undefined)).toBe(false);
  });
});
