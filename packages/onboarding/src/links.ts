/**
 * Reading the link an owner pastes: a website or a Google Maps listing. The link is handed to a third-party scraper, and a Maps
 * short link is followed by our own server, so both are checked: https only, a real public host name (no IPs, localhost, internal
 * names, ports or credentials), and short links may only hop between Google hosts.
 */
export class LinkError extends Error {}

export type ProfileLink =
  | { kind: "website"; url: string }
  | { kind: "maps"; url: string; short: boolean; name?: string; placeId?: string; cid?: string };

const SHORT_HOSTS = new Set(["maps.app.goo.gl", "goo.gl"]);
const isGoogleMapsHost = (h: string) => /^(www\.)?google\.(com|co\.in)$/.test(h) || /^maps\.google\.(com|co\.in)$/.test(h);

function publicUrl(raw: string): URL {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    throw new LinkError("That does not look like a website or a Google Maps link.");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new LinkError("Only web links (https) can be used.");
  if (u.username || u.password) throw new LinkError("Links with a login in them cannot be used.");
  if (u.port && u.port !== "80" && u.port !== "443") throw new LinkError("Links with a custom port cannot be used.");
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  const internal = !host.includes(".") || host.includes(":") || /^\d+\.\d+\.\d+\.\d+$/.test(host) || /\.(local|internal|localhost|lan|home)$/.test(host) || host === "localhost";
  if (internal) throw new LinkError("That link points to a private or non-public address.");
  u.protocol = "https:";
  u.port = "";
  u.hostname = host;
  u.hash = "";
  return u;
}

export function parseLink(raw: string): ProfileLink {
  const u = publicUrl(raw);
  const host = u.hostname;
  const short = SHORT_HOSTS.has(host) && (host !== "goo.gl" || u.pathname.startsWith("/maps"));
  const directListing = /^maps\.google\.(com|co\.in)$/.test(host) && u.pathname === "/" &&
    ["cid", "place_id", "query_place_id"].some((key) => Boolean(u.searchParams.get(key)));
  const maps = short || directListing || (isGoogleMapsHost(host) && u.pathname.startsWith("/maps"));
  if (!maps) return { kind: "website", url: u.toString() };
  const m = u.pathname.match(/\/maps\/place\/([^/]+)/);
  let name: string | undefined;
  if (m?.[1]) {
    try {
      name = decodeURIComponent(m[1].replace(/\+/g, " ")).trim() || undefined;
    } catch {
      name = undefined;
    }
  }
  const placeId = u.searchParams.get("place_id") ?? u.searchParams.get("query_place_id") ?? undefined;
  const cid = u.searchParams.get("cid") ?? undefined;
  return { kind: "maps", url: u.toString(), short, ...(name ? { name } : {}), ...(placeId ? { placeId } : {}), ...(cid ? { cid } : {}) };
}

/** Follow a Maps short link to its long form. Every hop must stay on Google; at most 4 hops. */
export async function resolveMapsShortLink(url: string, fetchImpl: typeof fetch = fetch, timeoutMs = 8000, signal?: AbortSignal): Promise<string> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    const host = new URL(current).hostname;
    if (!SHORT_HOSTS.has(host) && !isGoogleMapsHost(host)) throw new LinkError("That short link leads somewhere other than Google Maps.");
    if (!SHORT_HOSTS.has(host)) return current;
    const res = await fetchImpl(current, { method: "GET", redirect: "manual", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs) });
    const next = res.headers.get("location");
    if (res.status < 300 || res.status >= 400 || !next) throw new LinkError("Could not open that short link.");
    current = new URL(next, current).toString();
  }
  throw new LinkError("That short link redirects too many times.");
}
