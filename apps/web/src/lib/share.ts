import { reelMessage, whatsAppLink } from "./whatsapp";

type Language = "hi-IN" | "en-IN";

/** The places a finished reel can be shared (SHARE-01). Each is a plain link the owner opens and taps send in: Scout posts nothing itself. */
export type ShareTarget = { id: "whatsapp" | "x" | "telegram" | "facebook" | "linkedin" | "email"; label: string; href: string };

/** What goes with the link when the app has room for words (X, Telegram, email), without the link itself. */
export function shareText(language: Language): string {
  return language === "hi-IN" ? "Meri nayi reel, Scout ke saath banayi." : "My new reel, made with Scout.";
}

/**
 * Share links for the signed 7-day reel link. WhatsApp keeps its full message (WA-01); X and Telegram take the words and the link
 * separately so the link isn't cut; Facebook and LinkedIn read the page behind the link, so they take only the link.
 */
export function shareTargets(url: string, language: Language): ShareTarget[] {
  const text = shareText(language);
  const q = (params: Record<string, string>) => new URLSearchParams(params).toString();
  return [
    { id: "whatsapp", label: "WhatsApp", href: whatsAppLink(url, language) },
    { id: "x", label: "X", href: `https://x.com/intent/post?${q({ text, url })}` },
    { id: "telegram", label: "Telegram", href: `https://t.me/share/url?${q({ url, text })}` },
    { id: "facebook", label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?${q({ u: url })}` },
    { id: "linkedin", label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?${q({ url })}` },
    // mailto: needs %20 for spaces, not the + that URLSearchParams writes
    { id: "email", label: "Email", href: `mailto:?subject=${encodeURIComponent(text)}&body=${encodeURIComponent(reelMessage(url, language))}` },
  ];
}

/** What the phone's own share sheet gets (Android and iOS list Instagram, Messages and every installed app there). */
export function nativeShareData(url: string, language: Language): ShareData {
  return { title: "Scout reel", text: shareText(language), url };
}

export const canNativeShare = (nav: Pick<Navigator, "share"> | undefined = typeof navigator === "undefined" ? undefined : navigator) =>
  typeof nav?.share === "function";

/** Copy the link. The Clipboard API needs a secure page and a tap; where it refuses, say so and let the owner copy by hand. */
export async function copyLink(url: string, clip: Pick<Clipboard, "writeText"> | undefined = typeof navigator === "undefined" ? undefined : navigator.clipboard): Promise<boolean> {
  try {
    if (!clip) return false;
    await clip.writeText(url);
    return true;
  } catch {
    return false;
  }
}
