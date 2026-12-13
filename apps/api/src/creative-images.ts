import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ApiError } from "@scout/contracts";
import { ImageProviderError, type GeneratedImage, type ImageProvider } from "@scout/creative";
import type { ShotPromptWriter } from "./ai/openai-creative.js";
import type { SpendGuard } from "./live-guard.js";
import type { StoryboardImages } from "./storyboard-images.js";
import type { StoryboardRepo } from "./storyboards.js";
import { reelBrief, type ShopBrief } from "./shot-context.js";

// Conservative per-call reservation, kept even if Gemini returns an error after dispatch.
export const IMAGE_RESERVATION_MICRO_USD = 100_000;
/** Gemini takes about 20 MB of inline data a request, and base64 adds a third: this is the raw room for photos and frames together. */
const MAX_INPUT_BYTES = 14 * 1024 * 1024;

export interface ImageGeneration {
  provider: ImageProvider;
  spend: SpendGuard;
}

interface Options {
  project(req: FastifyRequest): string;
  enterRun(req: FastifyRequest): Promise<void>;
  fail(status: number, code: ApiError["error"]["code"], message: string): never;
  storyboards: StoryboardRepo;
  images: StoryboardImages;
  generation?: ImageGeneration;
  writePrompt?: ShotPromptWriter;
  /** The business's reference photos, if the owner added any. */
  references?: (projectId: string, profileId: string) => Promise<GeneratedImage[]>;
  /** The business behind this storyboard's profile and its casting direction, for the prompt writer. */
  shop?: (projectId: string, profileId: string) => Promise<ShopBrief>;
}
/** The prompt writer looks at the photos and frames before it writes, so it gets longer than a text-only prompt. */
export const PROMPT_MS = 60_000;
/** The image model's limit with pictures attached (35 s without). The lease in storyboard-images.ts covers both steps. */
export const GENERATE_MS = 75_000;

type BoardParams = { id: string; storyboardId: string };
type ShotParams = BoardParams & { shot: string };
const ShotNumber = z.coerce.number().int().min(1).max(12);
const path = "/v1/investigations/:id/storyboards/:storyboardId/images";

export async function registerImageRoutes(app: FastifyInstance, o: Options) {
  async function boardFor(req: FastifyRequest<{ Params: BoardParams }>) {
    const projectId = o.project(req);
    const board = await o.storyboards.get(projectId, req.params.id, req.params.storyboardId);
    if (!board) return o.fail(404, "not_found", "That storyboard draft could not be found.");
    return { key: { projectId, storyboardId: board.id }, board };
  }
  async function shotFor(req: FastifyRequest<{ Params: ShotParams }>) {
    const { key, board } = await boardFor(req);
    const number = ShotNumber.parse(req.params.shot);
    const shot = board.shots.find(({ n }) => n === number);
    if (!shot) return o.fail(404, "not_found", "That shot could not be found.");
    return { key: { ...key, shot: shot.n }, shot, board, profileId: board.profileId };
  }

  /**
   * The frames a new picture should carry on from: the reel's first (it sets the person and the place) and the one just before it (the
   * handover), when they are saved and fit beside the business's photos.
   */
  async function earlierFrames(key: { projectId: string; storyboardId: string; shot: number }, photos: GeneratedImage[]) {
    const before = (await o.images.list(key)).filter((n) => n < key.shot).sort((a, b) => a - b);
    let room = MAX_INPUT_BYTES - photos.reduce((total, photo) => total + photo.bytes.length, 0);
    const frames: Array<{ shot: number; image: GeneratedImage }> = [];
    for (const shot of new Set([before[0], before.at(-1)])) {
      if (shot === undefined) continue;
      const frame = await o.images.get({ ...key, shot });
      if (!frame || frame.bytes.length > room) continue;
      room -= frame.bytes.length;
      frames.push({ shot, image: frame });
    }
    return frames;
  }

  app.get<{ Params: BoardParams }>(path, async (req, reply) => {
    const { key } = await boardFor(req);
    return reply.header("Cache-Control", "private, no-store").send({
      available: Boolean(o.generation),
      ready: await o.images.list(key),
    });
  });
  app.get<{ Params: ShotParams }>(`${path}/:shot`, async (req, reply) => {
    const { key } = await shotFor(req);
    const image = await o.images.get(key);
    if (!image) return o.fail(404, "not_found", "This shot has no saved image yet.");
    return reply.header("Cache-Control", "private, no-store").header("X-Content-Type-Options", "nosniff")
      .type(image.mimeType).send(image.bytes);
  });
  app.post<{ Params: ShotParams }>(`${path}/:shot`, async (req, reply) => {
    const { key, shot, board, profileId } = await shotFor(req);
    if (await o.images.get(key)) return { shot: shot.n };
    if (!o.generation) return o.fail(503, "provider_unavailable", "Image generation is off for this Scout server.");
    const token = await o.images.claim(key);
    if (!token) {
      if (await o.images.get(key)) return { shot: shot.n };
      return o.fail(409, "revision_conflict", "This shot is already being generated. Reload to check for its image.");
    }
    try {
      await o.enterRun(req);
      const ticket = await o.generation.spend.reserve(IMAGE_RESERVATION_MICRO_USD);
      if (!ticket) {
        return o.fail(429, "budget_exceeded", "The daily image-generation cap has been reached.");
      }
      // The owner's photos and the frames already made are loaded first: the prompt writer looks at them, and so does the image model.
      // A picture without them is still useful, so a storage hiccup does not stop it.
      const references = await o.references?.(key.projectId, profileId).catch((error) => {
        req.log.warn(error, "Could not load reference photos");
        return [];
      });
      const frames = await earlierFrames(key, references ?? []).catch((error) => {
        req.log.warn(error, "Could not load the earlier frames");
        return [];
      });
      const earlier = frames.map(({ image }) => image);
      let visual = shot.visual;
      if (o.writePrompt) {
        try {
          const shop = await o.shop?.(key.projectId, profileId).catch(() => ({})) ?? {};
          visual = await o.writePrompt("image", shot, AbortSignal.timeout(PROMPT_MS), {
            reel: reelBrief(board), ...shop, owner: references ?? [],
            frames: frames.map(({ shot: n, image }) => ({ role: "earlier" as const, shot: n, image })),
          });
        } catch {
          await ticket.settle(0);
          return o.fail(502, "provider_unavailable", "Scout could not write the image prompt. Try again.");
        }
      }
      // The presenter is written once on the board and repeated word for word in every frame, so each still casts the same person.
      if (board.cast) visual = `${visual}\nThe presenter, if this frame shows them, is exactly this person: ${board.cast.presenter.replace(/\s+/g, " ").trim()} A frame that does not mention them shows only hands, the product and the place.`;
      let image;
      try {
        const signal = AbortSignal.timeout(references?.length || earlier.length ? GENERATE_MS : 35_000);
        image = earlier.length ? await o.generation.provider.generate(visual, signal, references ?? [], earlier)
          : references?.length ? await o.generation.provider.generate(visual, signal, references)
          : await o.generation.provider.generate(visual, signal);
      } catch (error) {
        if (error instanceof ImageProviderError) return o.fail(error.status, "provider_unavailable", error.message);
        return o.fail(502, "provider_unavailable", "The image provider stopped before returning an image. Try again.");
      }
      if (!(await o.images.save(key, token, image))) {
        return o.fail(409, "revision_conflict", "The image request expired. Reload to check this shot.");
      }
      return reply.status(201).send({ shot: shot.n });
    } finally {
      // Saved entries are immutable. If cleanup fails, the lease can expire on its own.
      await o.images.release(key, token).catch((error) => req.log.warn(error, "Could not release storyboard image lease"));
    }
  });
}
