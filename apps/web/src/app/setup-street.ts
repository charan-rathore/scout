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
const plain = (s?: string) => s?.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "") || undefined;

/** The same listing by Google's place ID when both sides carry one, otherwise by the very same street address. */
export function sameShop(report: Pick<StreetReport, "shop">, p: Pick<BusinessProfile, "mapsUrl" | "location">): boolean {
  const want = placeId(p.mapsUrl);
  const got = placeId(report.shop.mapsUrl);
  if (want && got) return want === got;
  const address = plain(p.location?.address);
  return address !== undefined && address === plain(report.shop.address);
}
