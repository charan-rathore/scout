/** How one mic turn ended, and who owns the mic. Pure rules, no browser APIs, so they can be tested. */
export type TurnOutcome = "said" | "quiet" | "error";

/**
 * Who owns the mic. One session at a time; a session started before `cancel()` (unmount, owner cancelled while the browser was
 * still asking for permission) is stale: it must release the mic and report nothing.
 */
export function createSessionGuard() {
  let busy = false;
  let epoch = 0;
  return {
    /** A token for a new session, or null when one is already running (a double tap or a reopen must not stack mics). */
    begin(): number | null {
      if (busy) return null;
      busy = true;
      return epoch;
    },
    isStale: (token: number) => token !== epoch,
    /** Invalidate the running session. It still has to call `end()` once it has released the mic. */
    cancel() {
      epoch++;
    },
    end() {
      busy = false;
    },
    get busy() {
      return busy;
    },
  };
}

/** Recognition errors that only mean "nobody spoke" (Chrome sends "no-speech") or "we stopped it": a quiet turn, not a failure. */
export const isQuietError = (code: string) => code === "no-speech" || code === "aborted";
