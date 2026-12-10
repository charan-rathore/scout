import { lookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import type { GeneratedImage, ImageMime } from "@scout/creative";
import { parseLink } from "@scout/onboarding";

/**
 * Reads the photos on the owner's own website. The server follows addresses written by that page, so every request is
 * https, to a public host name, and the address it actually connects to is checked against private ranges.
 */

const PRIVATE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) PRIVATE.addSubnet(net, bits, "ipv4");

/** IPv6 is allowed only in the global unicast block, which leaves out loopback, link-local, unique-local and mapped IPv4. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !PRIVATE.check(address, "ipv4");
  return family === 6 && /^[23]/.test(address);
}

const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 4);
    if (!addresses.length || !addresses.every(({ address }) => isPublicAddress(address))) {
      return callback(new Error("That address is not public."), "", 4);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0]!.address, addresses[0]!.family);
  });
};

export type PublicGet = (url: string, maxBytes: number) => Promise<{ url: string; body: Buffer }>;

export const publicGet: PublicGet = async (url, maxBytes) => {
  const signal = AbortSignal.timeout(8_000);
  let current = url;
  for (let hop = 0; hop < 4; hop += 1) {
    const link = parseLink(current); // https only, no IP literals, ports, credentials or internal names
    const result = await new Promise<{ redirect: string } | { body: Buffer }>((resolve, reject) => {
      const req = request(link.url, { lookup: publicLookup, signal, headers: { "User-Agent": "Scout photo import" } }, (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ redirect: new URL(res.headers.location, link.url).toString() });
        }
        if (status !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${status}`));
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) req.destroy(new Error("That file is too large."));
          else chunks.push(chunk);
        });
        res.on("end", () => resolve({ body: Buffer.concat(chunks) }));
        res.on("error", reject);
      });
      req.on("error", reject);
      req.end();
    });
    if ("body" in result) return { url: link.url, body: result.body };
    current = result.redirect;
  }
  throw new Error("Too many redirects.");
};

/** The type from the file's first bytes; the name and headers are not trusted. */
export function imageType(bytes: Buffer): ImageMime | undefined {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return undefined;
}

const attribute = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)["']`, "i").exec(tag)?.[1];

/** The image addresses a page offers, with its share image first because sites choose that one to represent them. */
export function imageLinks(html: string, pageUrl: string): string[] {
  const found: string[] = [];
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (/(og:image|twitter:image)["']/i.test(tag)) found.push(attribute(tag, "content") ?? "");
  }
  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    // The last srcset entry is conventionally the largest. Lazy-loaded pages keep the real address in data-src.
    const largest = attribute(tag, "srcset")?.split(/,\s+/).at(-1)?.trim().split(/\s+/)[0];
    found.push(largest ?? attribute(tag, "data-src") ?? attribute(tag, "src") ?? "");
  }
  const links = found.flatMap((raw) => {
    if (!raw || raw.startsWith("data:")) return [];
    try {
      const url = new URL(raw.replaceAll("&amp;", "&"), pageUrl);
      return /\.(svg|gif|ico)$/i.test(url.pathname) ? [] : [url.toString()];
    } catch {
      return [];
    }
  });
  return [...new Set(links)];
}

/** Anything smaller is an icon or a spacer, not a photo of the business. */
const MIN_BYTES = 12 * 1024;
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

export async function websitePhotos(website: string, limit: number, get: PublicGet = publicGet): Promise<GeneratedImage[]> {
  const page = await get(website, 2 * 1024 * 1024);
  const photos: GeneratedImage[] = [];
  const links = imageLinks(page.body.toString("utf8"), page.url).slice(0, limit * 3);
  for (let i = 0; i < links.length && photos.length < limit; i += 4) {
    const batch = await Promise.all(links.slice(i, i + 4).map((link) => get(link, MAX_PHOTO_BYTES).catch(() => null)));
    for (const file of batch) {
      const mimeType = file && imageType(file.body);
      if (file && mimeType && file.body.length >= MIN_BYTES && photos.length < limit) photos.push({ mimeType, bytes: file.body });
    }
  }
  return photos;
}
