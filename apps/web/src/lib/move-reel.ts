/** What the owner says to ask for this week's move. The landing page's "Make this reel" carries it into the app (MOVE-02). */
export const MOVE_QUESTION = "Iss hafte kya promote karu?";

/**
 * The landing page's "Make this reel": sign in (or straight in when the server has no accounts), set up the profile if there is
 * none, then ask the move once. `move=1` is what makes the workspace ask it; `q` shows the same words if the ask has to wait.
 */
export const moveReelEntry = () => `/app/sign-in?${new URLSearchParams({ q: MOVE_QUESTION, move: "1" })}`;

/** True when the storyboard page was opened from "Make this reel" (`fromMove=1`) and should write the reel on its own. */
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
