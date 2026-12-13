/**
 * Reading the link an owner pastes: a website or a Google Maps listing. The link is handed to a third-party scraper, and a Maps
 * short link is followed by our own server, so both are checked: https only, a real public host name (no IPs, localhost, internal
 * names, ports or credentials), and short links may only hop between Google hosts.
 */
export class LinkError extends Error {}

export type ProfileLink =
  | { kind: "website"; url: string }
  | { kind: "maps"; url: string; short: boolean; name?: string; placeId?: string; cid?: string; at?: { lat: number; lng: number } };

const SHORT_HOSTS = new Set(["maps.app.goo.gl", "goo.gl"]);
const isGoogleMapsHost = (h: string) => /^(www\.)?google\.(com|co\.in)$/.test(h) || /^maps\.google\.(com|co\.in)$/.test(h);
/** The Google app's Share button: share.google/<id>, which hops through google.com/share.google to whatever was shared. */
const isShareHop = (u: URL) => u.hostname === "share.google" || (isGoogleMapsHost(u.hostname) && u.pathname === "/share.google");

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
  // A share link may turn out to be a web page; only following it tells (see resolveMapsShortLink).
  const short = isShareHop(u) || (SHORT_HOSTS.has(host) && (host !== "goo.gl" || u.pathname.startsWith("/maps")));
  const directListing = /^maps\.google\.(com|co\.in)$/.test(host) && u.pathname === "/" &&
    ["cid", "place_id", "query_place_id"].some((key) => Boolean(u.searchParams.get(key)));
  const maps = short || directListing || (isGoogleMapsHost(host) && u.pathname.startsWith("/maps"));
  if (!maps) return { kind: "website", url: u.toString() };
  const decode = (raw: string | null | undefined) => {
    if (!raw) return undefined;
    try {
      return decodeURIComponent(raw.replace(/\+/g, " ")).trim() || undefined;
    } catch {
      return undefined;
    }
  };
  // The name: /maps/place/<name>, /maps/search/<name>, or ?q= / ?query= (desktop share links carry it there, beside mstk).
  const m = u.pathname.match(/\/maps\/(?:place|search)\/([^/]+)/);
  const fromQuery = decode(u.searchParams.get("q") ?? u.searchParams.get("query"));
  const name = decode(m?.[1]) ?? (fromQuery && !/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(fromQuery) ? fromQuery : undefined);
  const placeId = u.searchParams.get("place_id") ?? u.searchParams.get("query_place_id") ?? undefined;
  const cid = u.searchParams.get("cid") ?? cidFromFeatureId(u.searchParams.get("ftid") ?? decode(u.toString().match(/!1s(0x[0-9a-f]+(?::|%3A)0x[0-9a-f]+)/i)?.[1]));
  // Where the link points: the !3d/!4d pin in data= is the place itself; @lat,lng is where the map was centred.
  const pin = u.toString().match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  const centre = u.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  const ll = pin ?? centre;
  const at = ll ? { lat: Number(ll[1]), lng: Number(ll[2]) } : undefined;
  return { kind: "maps", url: u.toString(), short, ...(name ? { name } : {}), ...(placeId ? { placeId } : {}), ...(cid ? { cid } : {}), ...(at && Math.abs(at.lat) <= 90 && Math.abs(at.lng) <= 180 ? { at } : {}) };
}

/**
 * A Maps feature id ("0x3bae13d5f…:0x8a5e…") names one listing: its second half is the place's cid in hex. Desktop share
 * links and the `data=` part of a /maps/@lat,lng URL carry it when no name or place id is in the link.
 */
export function cidFromFeatureId(ftid: string | null | undefined): string | undefined {
  const hex = ftid?.match(/^0x[0-9a-f]+:0x([0-9a-f]+)$/i)?.[1];
  if (!hex) return undefined;
  try {
    const cid = BigInt(`0x${hex}`);
    return cid > 0n ? cid.toString() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Where a share link ended up. A shared listing lands on a Google Search for the business (`kgmid` names the entity, `q`
 * its name), which becomes a Maps search for that name. A shared web page is that page: we only read its address, never
 * fetch it here, and the caller checks it with parseLink like any pasted website.
 */
function sharedTarget(u: URL): string {
  if (!/^(www\.|consent\.)?google\.[a-z.]+$/.test(u.hostname)) return u.toString();
  if (isGoogleMapsHost(u.hostname)) {
    if (u.pathname.startsWith("/maps")) return u.toString();
    const name = u.searchParams.get("q")?.trim();
    if (u.pathname === "/search" && u.searchParams.get("kgmid") && name) return `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: name })}`;
  }
  throw new LinkError("Could not read a business from that Google share link. Open the shop in Google Maps, tap Share, and paste that link.");
}

/** Follow a Maps short link or a Google share link to its long form. Only Google is ever fetched; at most 4 hops. */
export async function resolveMapsShortLink(url: string, fetchImpl: typeof fetch = fetch, timeoutMs = 8000, signal?: AbortSignal): Promise<string> {
  let current = url;
  let shared = isShareHop(new URL(url));
  for (let hop = 0; hop < 4; hop++) {
    const at = new URL(current);
    const host = at.hostname;
    if (shared && host === "share.google" && at.pathname === "/error") throw new LinkError("Google could not open that share link. Copy it again and paste the whole link.");
    if (shared && !isShareHop(at)) {
      if (!SHORT_HOSTS.has(host)) return sharedTarget(at);
      shared = false;
    }
    if (!shared) {
      if (!SHORT_HOSTS.has(host) && !isGoogleMapsHost(host)) throw new LinkError("That short link leads somewhere other than Google Maps.");
      if (!SHORT_HOSTS.has(host)) return current;
    }
    const res = await fetchImpl(current, { method: "GET", redirect: "manual", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs) });
    const next = res.headers.get("location");
    if (res.status < 300 || res.status >= 400 || !next) throw new LinkError("Could not open that short link.");
    current = new URL(next, current).toString();
  }
  throw new LinkError("That short link redirects too many times.");
}
