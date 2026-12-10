import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ApiError } from "@scout/contracts";
import type { GeneratedImage } from "@scout/creative";
import { MAX_REFERENCES, type PhotoPicker } from "./ai/openai-photos.js";
import type { BusinessKey, BusinessPhotos } from "./business-photos.js";
import type { ProfileRepo } from "./profiles.js";
import { MAX_PHOTO_BYTES, imageType, websitePhotos } from "./website-photos.js";

export const MAX_PHOTOS = 12;

interface Options {
  project(req: FastifyRequest): string;
  enterRun(req: FastifyRequest): Promise<void>;
  fail(status: number, code: ApiError["error"]["code"], message: string): never;
  profiles: ProfileRepo;
  photos: BusinessPhotos;
  /** Without one (no OpenAI key) the first photos are used. */
  pick?: PhotoPicker;
  fromWebsite?: (website: string, limit: number) => Promise<GeneratedImage[]>;
}

const Upload = z.object({
  data: z.string().min(1).max(Math.ceil(MAX_PHOTO_BYTES / 3) * 4),
  /** More uploads follow, so the choice of references can wait for the last one. */
  more: z.boolean().optional(),
});
const PhotoId = z.string().regex(/^[a-f0-9]{32}$/);
const path = "/v1/business/photos";

export async function registerPhotoRoutes(app: FastifyInstance, o: Options) {
  async function business(req: FastifyRequest) {
    const projectId = o.project(req);
    const profile = await o.profiles.latest(projectId);
    if (!profile) return o.fail(404, "not_found", "Create the business profile before adding photos.");
    return { key: { projectId, profileId: profile.id }, website: profile.website };
  }

  async function state(key: BusinessKey, website: string | undefined) {
    return { photos: await o.photos.list(key), canImport: Boolean(website), limit: MAX_PHOTOS };
  }

  async function chooseReferences(key: BusinessKey) {
    const all = await o.photos.list(key);
    let chosen = all.slice(0, MAX_REFERENCES).map(({ id }) => id);
    if (o.pick && all.length) {
      try {
        const images = await Promise.all(all.map(async ({ id }) => ({ id, image: await o.photos.get(key, id) })));
        const readable = images.filter((entry): entry is { id: string; image: GeneratedImage } => entry.image !== null);
        chosen = (await o.pick(readable.map(({ image }) => image))).map((i) => readable[i]!.id);
      } catch (error) {
        app.log.warn(error, "Could not rank business photos; using the first ones");
      }
    }
    await o.photos.setReferences(key, chosen);
  }

  app.get(path, async (req, reply) => {
    const { key, website } = await business(req);
    return reply.header("Cache-Control", "private, no-store").send(await state(key, website));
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
    const { key, website } = await business(req);
    const { data, more } = Upload.parse(req.body);
    const bytes = Buffer.from(data, "base64");
    const mimeType = imageType(bytes);
    if (!mimeType || bytes.length > MAX_PHOTO_BYTES) return o.fail(400, "validation_failed", "Add a JPG, PNG or WebP photo under 3 MB.");
    if ((await o.photos.list(key)).length >= MAX_PHOTOS) return o.fail(409, "revision_conflict", `You can keep ${MAX_PHOTOS} photos. Remove one to add another.`);
    // Only the ranking call is paid, so a batch of uploads counts once against the visitor's limit.
    if (!more) await o.enterRun(req);
    await o.photos.add(key, "upload", { mimeType, bytes });
    if (!more) await chooseReferences(key);
    return reply.status(201).send(await state(key, website));
  });

  app.post(`${path}/import`, async (req) => {
    const { key, website } = await business(req);
    if (!website) return o.fail(409, "revision_conflict", "This profile has no website. Upload photos instead.");
    const room = MAX_PHOTOS - (await o.photos.list(key)).length;
    if (room <= 0) return o.fail(409, "revision_conflict", `You can keep ${MAX_PHOTOS} photos. Remove one to add another.`);
    await o.enterRun(req);
    let found: GeneratedImage[];
    try {
      found = await (o.fromWebsite ?? websitePhotos)(website, Math.min(room, 8));
    } catch (error) {
      app.log.warn(error, "Could not read photos from a business website");
      return o.fail(502, "provider_unavailable", "Scout couldn’t open the website. Upload photos instead.");
    }
    if (!found.length) return o.fail(404, "not_found", "Scout found no usable photos on the website. Upload them instead.");
    for (const image of found) await o.photos.add(key, "website", image);
    await chooseReferences(key);
    return state(key, website);
  });

  app.delete<{ Params: { photoId: string } }>(`${path}/:photoId`, async (req) => {
    const { key, website } = await business(req);
    const id = PhotoId.parse(req.params.photoId);
    const wasReference = (await o.photos.list(key)).some((photo) => photo.id === id && photo.reference);
    await o.photos.remove(key, id);
    // Removing always works. A visitor over their limit just keeps the other references.
    if (wasReference) await o.enterRun(req).then(() => chooseReferences(key), () => undefined);
    return state(key, website);
  });
}
