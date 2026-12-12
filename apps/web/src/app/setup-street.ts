import type { BusinessProfile, StreetReport } from "@scout/contracts";

/**
 * Setup shows the shop its own street: the same report the home page draws, read for the shop in the profile. These two rules
 * decide what to ask for and whether the answer is really this shop, so a chain's other branch is never shown as theirs.
 */

/**
 * Name and address, as a person would type them. Not `profile.mapsUrl`: a saved link reads `?q=place_id:…`, which the report
 * would take for the shop's name. A bare name could be any branch, so without a place there is nothing to ask.
 */
export function streetQuery(p: Pick<BusinessProfile, "name" | "location">): string | undefined {
  const where = p.location?.address ?? p.location?.city;
  return where ? `${p.name}, ${where}`.slice(0, 500) : undefined;
}

const placeId = (url?: string) => url?.match(/(?:place_id(?::|%3A|=))([\w-]+)/i)?.[1];
const cid = (url?: string) => url?.match(/[?&]cid=(\d+)/)?.[1];
const plain = (s?: string) => s?.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "") || undefined;

/**
 * The same listing by Google's place ID or CID when both sides carry one. Otherwise by the very same street address and a
 * matching name, since one building can hold several shops.
 */
export function sameShop(report: Pick<StreetReport, "shop">, p: Pick<BusinessProfile, "name" | "mapsUrl" | "location">): boolean {
  for (const id of [placeId, cid]) {
    const want = id(p.mapsUrl);
    const got = id(report.shop.mapsUrl);
    if (want && got) return want === got;
  }
  const [address, name, title] = [plain(p.location?.address), plain(p.name), plain(report.shop.title)];
  if (!address || !name || !title) return false;
  return address === plain(report.shop.address) && (name.includes(title) || title.includes(name));
}
