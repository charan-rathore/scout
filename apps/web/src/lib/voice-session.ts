/**
 * Continuous voice turns ("keep talking"). Pure rules, no browser APIs, so they can be tested.
 * The owner opts in with a tap; Scout then reopens the mic after each spoken reply, and stops by itself
 * when the owner goes quiet, a turn fails, or the turn cap is reached. The mic never opens without that tap.
 */
export const MAX_TURNS = 8;
export const MAX_QUIET_TURNS = 2;

export type TurnOutcome = "said" | "quiet" | "error";
export type EndReason = "turn-limit" | "quiet" | "error";
export interface Conversation {
  turns: number;
  quiet: number;
}
export interface Step {
  /** null: the conversation is over and the mic stays closed until the owner taps again. */
  conversation: Conversation | null;
  reason?: EndReason;
}

export const startConversation = (): Conversation => ({ turns: 0, quiet: 0 });

/** A "said" turn reopens the mic only after Scout has answered; a "quiet" turn reopens it straight away, up to the cap. */
export function afterTurn(c: Conversation, outcome: TurnOutcome): Step {
  if (outcome === "error") return { conversation: null, reason: "error" };
  if (outcome === "said") {
    const turns = c.turns + 1;
    return turns >= MAX_TURNS ? { conversation: null, reason: "turn-limit" } : { conversation: { turns, quiet: 0 } };
  }
  const quiet = c.quiet + 1;
  return quiet >= MAX_QUIET_TURNS ? { conversation: null, reason: "quiet" } : { conversation: { ...c, quiet } };
}

export const endNotice = (reason: EndReason): string =>
  reason === "quiet"
    ? "I didn't hear anything, so I stopped listening. Tap the mic to keep going."
    : reason === "turn-limit"
      ? "That's a long chat, so I paused listening. Tap the mic to continue."
      : "Listening stopped. Tap the mic to try again.";

/** Only reopen when nothing else owns the mic or the screen. */
export function mayReopen(s: { visible: boolean; busy: boolean; listening: boolean; transcribing: boolean; replyPending: boolean }): boolean {
  return s.visible && !s.busy && !s.listening && !s.transcribing && !s.replyPending;
}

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
