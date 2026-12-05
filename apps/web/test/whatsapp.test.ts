import { describe, expect, it } from "vitest";
import { reelMessage, whatsAppLink } from "../src/lib/whatsapp";

describe("the WhatsApp hand-off link (WA-01)", () => {
  const reel = "https://scout.example/v1/reels?t=abc.def";

  it("opens WhatsApp's chat picker with the reel link in the message, in the storyboard's language", () => {
    const link = new URL(whatsAppLink(reel, "hi-IN"));
    expect(link.origin + link.pathname).toBe("https://wa.me/");
    expect([...link.searchParams.keys()]).toEqual(["text"]); // no phone number: the owner picks the chat
    expect(link.searchParams.get("text")).toBe(`Meri nayi reel, Scout ke saath banayi: ${reel}\n(Link 7 din tak chalega.)`);
    expect(new URL(whatsAppLink(reel, "en-IN")).searchParams.get("text")).toBe(reelMessage(reel, "en-IN"));
  });

  it("keeps the reel link intact through the encoding (its ? and = survive)", () => {
    const text = new URL(whatsAppLink(reel, "en-IN")).searchParams.get("text")!;
    expect(text).toContain(reel);
    expect(whatsAppLink(reel, "en-IN")).not.toContain("?t=abc"); // encoded inside text, not a second query parameter
  });
});
