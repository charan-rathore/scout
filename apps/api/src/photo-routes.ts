import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ApiError } from "@scout/contracts";
import type { GeneratedImage } from "@scout/creative";
import type { StoredBusinessProfile } from "@scout/onboarding";
import { MAX_REFERENCES, type PhotoPicker } from "./ai/openai-photos.js";
import { OWNER_SOURCES, PHOTO_SOURCES, type BusinessKey, type BusinessPhotos, type PhotoSource } from "./business-photos.js";
import { photoFinders, type FinderOptions, type PhotoFinder } from "./found-photos.js";
import type { ProfileRepo } from "./profiles.js";
import { MAX_PHOTO_BYTES, imageType } from "./website-photos.js";

/** The most kept from each place: the owner's uploads, the website, Google Maps and Google Images. */
export const PER_SOURCE = 10;
/** Photo bytes sent to the picker in one request. Photos past this are the least trusted ones. */
const MAX_RANKED_BYTES = 20 * 1024 * 1024;

const FROM: Record<PhotoSource, string> = {
  shopfront: "the owner's photo of their shopfront",
  product: "the owner's photo of their best-selling product",
  inside: "the owner's photo of the inside of their shop",
  upload: "uploaded by the owner",
  maps: "from their Google Maps listing",
  website: "from their website",
  search: "from a web image search for their name",
};
const isOwners = (source: PhotoSource) => (OWNER_SOURCES as readonly string[]).includes(source);

interface Options extends FinderOptions {
  project(req: FastifyRequest): string;
  enterRun(req: FastifyRequest): Promise<void>;
  fail(status: number, code: ApiError["error"]["code"], message: string): never;
  profiles: ProfileRepo;
  photos: BusinessPhotos;
  /** Without one (no OpenAI key) the most trusted photos are used. */
  pick?: PhotoPicker;
  /** Keeps a serverless function alive until an import finishes, even if the owner has moved on. */
  background?: (work: Promise<unknown>) => void;
}

const Upload = z.object({
  data: z.string().min(1).max(Math.ceil(MAX_PHOTO_BYTES / 3) * 4),
  /** Which of setup's three photos this is. */
  kind: z.enum(["shopfront", "product", "inside"]).optional(),
  /** More uploads follow, so the choice of references can wait for the last one. */
  more: z.boolean().optional(),
});
const PhotoId = z.string().regex(/^[a-f0-9]{32}$/);
const References = z.object({ ids: z.array(PhotoId).max(MAX_REFERENCES) });
const path = "/v1/business/photos";

type Imported = { found: number; failed: number; searched: number };

export async function registerPhotoRoutes(app: FastifyInstance, o: Options) {
  async function business(req: FastifyRequest) {
    const projectId = o.project(req);
    const profile = await o.profiles.latest(projectId);
    if (!profile) return o.fail(404, "not_found", "Create the business profile before adding photos.");
    return { key: { projectId, profileId: profile.id }, profile };
  }

  async function state(key: BusinessKey, profile: StoredBusinessProfile) {
    return { photos: await o.photos.list(key), canImport: photoFinders(profile, o).length > 0, limit: PER_SOURCE };
  }

  async function rank(key: BusinessKey, profile: StoredBusinessProfile) {
    const all = (await o.photos.list(key)).sort((a, b) => PHOTO_SOURCES.indexOf(a.source) - PHOTO_SOURCES.indexOf(b.source));
    if (all.some((photo) => photo.pinned)) return;
    let chosen = all.slice(0, MAX_REFERENCES).map(({ id }) => id);
    if (o.pick && all.length) {
      try {
        const images = await Promise.all(all.map(async (photo) => ({ ...photo, image: await o.photos.get(key, photo.id) })));
        let size = 0;
        const readable = images.filter((entry): entry is typeof entry & { image: GeneratedImage } =>
          entry.image !== null && (size += entry.image.bytes.length) <= MAX_RANKED_BYTES);
        const picks = await o.pick(readable.map(({ image }) => image), {
          business: [profile.name, profile.category, profile.location?.city].filter(Boolean).join(", "),
          from: readable.map(({ source }) => FROM[source]),
        });
        chosen = picks.map((i) => readable[i]!.id);
      } catch (error) {
        app.log.warn(error, "Could not rank business photos; using the most trusted ones");
      }
    }
    await o.photos.setReferences(key, chosen);
  }

  // One choice at a time for a business, so an upload made during an import is not overwritten by an older choice,
  // and neither is the owner's.
  const choosing = new Map<string, Promise<void>>();
  function inTurn(key: BusinessKey, choose: () => Promise<void>) {
    const id = JSON.stringify(key);
    const next = (choosing.get(id) ?? Promise.resolve()).catch(() => undefined).then(choose);
    choosing.set(id, next);
    return next;
  }
  const chooseReferences = (key: BusinessKey, profile: StoredBusinessProfile) => inTurn(key, () => rank(key, profile));

  /** Looks everywhere at once, saving each place's photos as soon as they arrive. */
  async function runImport(key: BusinessKey, profile: StoredBusinessProfile, wanted: Array<PhotoFinder & { room: number }>): Promise<Imported> {
    const results = await Promise.allSettled(wanted.map(async ({ source, room, find }) => {
      const images = (await find(room)).slice(0, room);
      for (const image of images) await o.photos.add(key, source, image);
      return images.length;
    }));
    for (const [i, result] of results.entries()) {
      if (result.status === "rejected") app.log.warn(result.reason, `Could not get business photos from ${wanted[i]!.source}`);
    }
    const found = results.reduce((sum, result) => sum + (result.status === "fulfilled" ? result.value : 0), 0);
    if (found) await chooseReferences(key, profile);
    return { found, failed: results.filter((result) => result.status === "rejected").length, searched: wanted.length };
  }
  const importing = new Map<string, Promise<Imported>>();

  app.get(path, async (req, reply) => {
    const { key, profile } = await business(req);
    return reply.header("Cache-Control", "private, no-store").send(await state(key, profile));
  });

  app.get<{ Params: { photoId: string } }>(`${path}/:photoId`, async (req, reply) => {
    const { key } = await business(req);
    const image = await o.photos.get(key, PhotoId.parse(req.params.photoId));
    if (!image) return o.fail(404, "not_found", "That photo could not be found.");
    return reply.header("Cache-Control", "private, no-store").header("X-Content-Type-Options", "nosniff")
      .type(image.mimeType).send(image.bytes);
  });

  // Base64 of one resized photo; the rest of the API keeps its small default limit.
  app.post(path, { bodyLimit: 5 * 1024 * 1024 }, async (req, reply) => {
    const { key, profile } = await business(req);
    const { data, kind, more } = Upload.parse(req.body);
    const bytes = Buffer.from(data, "base64");
    const mimeType = imageType(bytes);
    if (!mimeType || bytes.length > MAX_PHOTO_BYTES) return o.fail(400, "validation_failed", "Add a JPG, PNG or WebP photo under 3 MB.");
    if ((await o.photos.list(key)).filter((photo) => isOwners(photo.source)).length >= PER_SOURCE) {
      return o.fail(409, "revision_conflict", `You can add ${PER_SOURCE} photos of your own. Remove one to add another.`);
    }
    // Only the ranking call is paid, so a batch of uploads counts once against the visitor's limit.
    if (!more) await o.enterRun(req);
    await o.photos.add(key, kind ?? "upload", { mimeType, bytes });
    if (!more) await chooseReferences(key, profile);
    return reply.status(201).send(await state(key, profile));
  });

  app.post(`${path}/import`, async (req) => {
    const { key, profile } = await business(req);
    const id = JSON.stringify(key);
    let work = importing.get(id);
    if (!work) {
      const finders = photoFinders(profile, o);
      if (!finders.length) return o.fail(409, "revision_conflict", "Scout has nowhere to look for photos of this business. Upload them instead.");
      const have = await o.photos.list(key);
      const wanted = finders
        .map((finder) => ({ ...finder, room: PER_SOURCE - have.filter((photo) => photo.source === finder.source).length }))
        .filter(({ room }) => room > 0);
      if (!wanted.length) return o.fail(409, "revision_conflict", "Scout already has as many photos as it keeps. Remove some to look again.");
      await o.enterRun(req);
      work = importing.get(id);
      if (!work) {
        work = runImport(key, profile, wanted).finally(() => importing.delete(id));
        importing.set(id, work);
        o.background?.(work.catch(() => undefined));
      }
    }
    const { found, failed, searched } = await work;
    if (!found && failed === searched) return o.fail(502, "provider_unavailable", "Scout couldn’t look for photos just now. Try again, or upload them.");
    if (!found) return o.fail(404, "not_found", "Scout found no usable photos online. Upload them instead.");
    return state(key, profile);
  });

  /** The owner's own pick of the photos that guide their reels. An empty list hands the choice back to Scout. */
  app.post(`${path}/references`, async (req) => {
    const { key, profile } = await business(req);
    const { ids } = References.parse(req.body);
    const have = new Set((await o.photos.list(key)).map((photo) => photo.id));
    if (ids.some((id) => !have.has(id))) return o.fail(404, "not_found", "That photo could not be found.");
    await inTurn(key, () => o.photos.setReferences(key, ids, true));
    return state(key, profile);
  });

  app.delete<{ Params: { photoId: string } }>(`${path}/:photoId`, async (req) => {
    const { key, profile } = await business(req);
    const id = PhotoId.parse(req.params.photoId);
    const wasReference = (await o.photos.list(key)).some((photo) => photo.id === id && photo.reference);
    await o.photos.remove(key, id);
    // Removing always works. A visitor over their limit just keeps the other references.
    if (wasReference) await o.enterRun(req).then(() => chooseReferences(key, profile), () => undefined);
    return state(key, profile);
  });
}
