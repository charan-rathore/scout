import type { WeeklyMove } from "@scout/contracts";
import { moveAnswer } from "./move-answer";
import { workflowHref, type ResearchLocation } from "./workflow";

/** What the owner says to ask for this week's move. The landing page's "Make this reel" carries it into the app (MOVE-02). */
export const MOVE_QUESTION = "Iss hafte kya promote karu?";

/**
 * The landing page's "Make this reel": sign in (or straight in when the server has no accounts), set up the profile if there is
 * none, then ask the move once. `move=1` is what makes the workspace ask it; `q` shows the same words if the ask has to wait.
 */
export const moveReelEntry = () => `/app/sign-in?${new URLSearchParams({ q: MOVE_QUESTION, move: "1" })}`;

/** The storyboard page for a saved move. It writes the reel from the move's hook as soon as it opens. */
export const moveReelHref = (research: ResearchLocation) => `${workflowHref("/app/storyboard", research)}&fromMove=1`;

export const readFromMove = (params = new URLSearchParams(location.search)) => params.get("fromMove") === "1";

/** True when the workspace was opened by "Make this reel" and should ask the move without waiting for a tap. */
export const readMoveIntent = (params = new URLSearchParams(location.search)) => params.get("move") === "1";

/** The address without the one-time `move` and `q` words, so a reload doesn't ask again. */
export function withoutMoveIntent(url: string): string {
  const u = new URL(url, "http://scout.local");
  u.searchParams.delete("move");
  u.searchParams.delete("q");
  return `${u.pathname}${u.search}`;
}

/**
 * A reply that is this week's move, with the investigation it was saved under: what the reel button needs.
 * Nothing when the reply is ordinary, or when Scout still has to ask the owner what sells (the reel has no hook yet).
 */
export function reelFromMove(reply: unknown): { research: ResearchLocation; move: WeeklyMove } | undefined {
  const move = moveAnswer(reply);
  if (!move || move.promote?.basis === "ask_owner") return undefined;
  const r = reply as { investigation?: { id?: unknown }; revision?: { number?: unknown } };
  const id = r.investigation?.id;
  const revision = r.revision?.number;
  if (typeof id !== "string" || !id) return undefined;
  return { research: { id, revision: typeof revision === "number" && revision > 0 ? revision : undefined }, move };
}
