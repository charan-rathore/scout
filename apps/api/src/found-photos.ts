import type { GeneratedImage } from "@scout/creative";
import type { FoundImage, OnboardingTools, StoredBusinessProfile } from "@scout/onboarding";
import { MAX_PHOTO_BYTES, imageType, publicGet, websitePhotos, type PublicGet } from "./website-photos.js";

/** Where Scout looks for photos of a business on its own: its website, its Google Maps listing and Google Images. */
export interface PhotoFinder {
  source: "website" | "maps" | "search";
  find(limit: number): Promise<GeneratedImage[]>;
}

export interface FinderOptions {
  /** Maps and image search need the live provider; replay has neither. */
  tools?: OnboardingTools;
  fromWebsite?: (website: string, limit: number) => Promise<GeneratedImage[]>;
  get?: PublicGet;
}

/** Search thumbnails are small but still usable; anything under this is an icon or a placeholder. */
const MIN_BYTES = 5 * 1024;

/** Fetches up to `limit` of the pictures, five at a time, using the smaller copy when the original cannot be had. */
export async function downloadPhotos(found: FoundImage[], limit: number, get: PublicGet = publicGet): Promise<GeneratedImage[]> {
  const one = async ({ url, thumbnail }: FoundImage): Promise<GeneratedImage | null> => {
    for (const address of [url, thumbnail]) {
      if (!address) continue;
      const file = await get(address, MAX_PHOTO_BYTES).catch(() => null);
      const mimeType = file && imageType(file.body);
      if (file && mimeType && file.body.length >= MIN_BYTES) return { mimeType, bytes: file.body };
    }
    return null;
  };
  const photos: GeneratedImage[] = [];
  for (let i = 0; i < found.length && photos.length < limit; i += 5) {
    for (const photo of await Promise.all(found.slice(i, i + 5).map(one))) {
      if (photo && photos.length < limit) photos.push(photo);
    }
  }
  return photos;
}

/** The listing's own id, when the profile's Maps link carries one. */
function listingId(mapsUrl = "") {
  return { placeId: /place_id[:=]([\w-]+)/.exec(mapsUrl)?.[1], cid: /[?&]cid=(\d+)/.exec(mapsUrl)?.[1] };
}

export function photoFinders(profile: StoredBusinessProfile, { tools, fromWebsite = websitePhotos, get }: FinderOptions): PhotoFinder[] {
  const { name, website, mapsUrl, location } = profile;
  const city = location?.city ?? location?.address;
  const finders: PhotoFinder[] = [];
  if (website) finders.push({ source: "website", find: (limit) => fromWebsite(website, limit) });
  if (tools?.placePhotos) {
    finders.push({
      source: "maps",
      find: async (limit) => downloadPhotos((await tools.placePhotos!({ name, city, website, ...listingId(mapsUrl) })).images, limit, get),
    });
  }
  if (tools?.imageSearch) {
    finders.push({
      source: "search",
      find: async (limit) => downloadPhotos((await tools.imageSearch!([name, city].filter(Boolean).join(" "))).images, limit, get),
    });
  }
  return finders;
}
