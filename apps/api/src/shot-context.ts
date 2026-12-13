import type { BusinessProfile, Storyboard } from "@scout/contracts";
import { direction } from "@scout/creative";
import type { ShotContext } from "./ai/openai-creative.js";

/** The parts of a shot's brief that come from the business: who it is, and who appears on screen (craft.ts `direction`). */
export type ShopBrief = Pick<ShotContext, "business" | "direction">;

/** The whole reel as the shot writer reads it: the title, the idea and every shot's picture, line and length. */
export function reelBrief(board: Pick<Storyboard, "title" | "idea" | "language" | "shots" | "cast">): NonNullable<ShotContext["reel"]> {
  return {
    title: board.title,
    idea: board.idea,
    language: board.language,
    ...(board.cast ? { cast: board.cast } : {}),
    shots: [...board.shots].sort((a, b) => a.n - b.n).map(({ n, beat, seconds, visual, voiceover, onScreenText }) => ({
      n, beat, seconds, visual, voiceover, ...(onScreenText ? { onScreenText } : {}),
    })),
  };
}

export function shopBrief(profile: Pick<BusinessProfile, "name" | "category" | "location" | "offerings" | "audience" | "tone"> | null | undefined): ShopBrief {
  if (!profile) return {};
  const city = profile.location?.city?.trim() || undefined;
  return {
    business: {
      name: profile.name,
      offerings: profile.offerings,
      ...(profile.category ? { category: profile.category } : {}),
      ...(city ? { city } : {}),
      ...(profile.audience ? { audience: profile.audience } : {}),
      ...(profile.tone ? { tone: profile.tone } : {}),
    },
    direction: direction({ city, category: profile.category, audience: profile.audience }),
  };
}
