/** Addresses and small helpers for the Scout feed (FEED-03). */

export const businessHref = (handle: string) => `/b/${handle}`;

/** The feed, optionally only one business's reels, optionally opened at one post. */
export function feedHref(where: { handle?: string; post?: string } = {}) {
  const q = new URLSearchParams();
  if (where.handle) q.set("b", where.handle);
  if (where.post) q.set("post", where.post);
  return q.size ? `/feed?${q}` : "/feed";
}

/** What the feed's address asks for. Anything that isn't a handle or a post id is ignored, so the address can't steer the page. */
export function readFeedLocation(search = location.search): { handle?: string; post?: string } {
  const p = new URLSearchParams(search);
  const handle = p.get("b");
  const post = p.get("post");
  return {
    ...(handle && /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(handle) ? { handle } : {}),
    ...(post && /^post_[a-f0-9]{20}$/.test(post) ? { post } : {}),
  };
}

/** The handle in `/b/<handle>`, or nothing when the address isn't a business page. */
export const readHandle = (pathname = location.pathname) => /^\/b\/([a-z0-9][a-z0-9-]{1,28}[a-z0-9])\/?$/.exec(pathname)?.[1];

/** The letter an avatar shows when a business has no logo: the name's first letter or digit, in any script. */
export const initialOf = (name: string) => name.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? "S";

export const seconds = (s?: number) => (s === undefined ? "" : `${Math.round(s)} s`);

/** The bytes in a base64 data URL. */
export const dataUrlBytes = (url: string) => Math.floor(((url.length - url.indexOf(",") - 1) * 3) / 4);

/** The most a logo may weigh before it is sent: the API accepts 150 KB and this leaves room. */
export const MAX_LOGO_BYTES = 140_000;
