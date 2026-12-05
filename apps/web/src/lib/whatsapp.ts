/**
 * The WhatsApp hand-off (WA-01): a click-to-chat link that opens WhatsApp with a message carrying a link to the reel. WhatsApp asks which
 * chat; the owner picks one (their own number works) and taps send. Scout sends nothing itself and uses no WhatsApp Business API.
 */
export function reelMessage(url: string, language: "hi-IN" | "en-IN"): string {
  return language === "hi-IN"
    ? `Meri nayi reel, Scout ke saath banayi: ${url}\n(Link 7 din tak chalega.)`
    : `My new reel, made with Scout: ${url}\n(The link works for 7 days.)`;
}

/** `wa.me` with no number opens WhatsApp's chat picker, in the app on Android and iOS and in WhatsApp Web on a computer. */
export function whatsAppLink(url: string, language: "hi-IN" | "en-IN"): string {
  return `https://wa.me/?text=${encodeURIComponent(reelMessage(url, language))}`;
}
