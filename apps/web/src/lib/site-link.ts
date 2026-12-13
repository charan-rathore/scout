/**
 * Is a typed host a website? With "https://" written out, any host with a dot is taken at its word. Typed bare
 * ("ajantasweets.com"), the last label must be a country code or a common ending, so a sentence fragment such as
 * "agenda.tweets" is not mistaken for a site and turned into a workspace name. Pure, so tested.
 */
const COMMON = new Set([
  "com", "net", "org", "info", "biz", "shop", "store", "online", "site", "website", "app", "dev", "page", "io", "ai", "co",
  "xyz", "me", "tech", "studio", "design", "fashion", "boutique", "clothing", "cafe", "restaurant", "kitchen", "bakery",
  "pizza", "health", "clinic", "salon", "beauty", "jewelry", "art", "gallery", "club", "life", "live", "world", "today",
  "business", "google", "company", "services", "solutions", "agency", "media", "news", "blog", "link", "ltd", "gov", "edu", "bharat",
]);

export function looksLikeSite(raw: string): boolean {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return false;
  let url: URL;
  try {
    url = new URL(text.includes("://") ? text : `https://${text}`);
  } catch {
    return false;
  }
  const labels = url.hostname.split(".").filter(Boolean);
  if (labels.length < 2) return false;
  if (text.includes("://")) return true;
  const tld = labels.at(-1)!.toLowerCase();
  return /^[a-z]{2}$/.test(tld) || COMMON.has(tld) || /^xn--/.test(tld);
}
