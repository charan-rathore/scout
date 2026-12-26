/**
 * The voice guide on the three setup steps (VOICE-ONB): one call that stays up as the steps change, says what each shows,
 * lights up the part it is talking about, and moves on only when the owner says so.
 */
import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { AccountType } from "../lib/accounts";
import { indianMobile, stepKey, stepNote, type GuideLang, type SetupStep, type StepFacts } from "../lib/guide";
import { useGuide } from "./useGuide";

/** How long a tool waits for the next step to load before answering without it. */
const STEP_MS = 3000;

export function useStepsGuide({ root, step, facts, editing, onCall, accountType, lang, onNext, onEdit, onConfirm }: {
  root: RefObject<HTMLElement | null>;
  step: SetupStep;
  facts: StepFacts;
  editing: boolean;
  /** The interview call is being placed or is live: Scout keeps out of it. */
  onCall: boolean;
  accountType?: AccountType;
  lang: GuideLang;
  onNext: (next: SetupStep) => void;
  onEdit: () => void;
  /** Saves the details as correct. Resolves to the page change, or nothing when saving failed. */
  onConfirm: () => Promise<(() => void) | undefined>;
}) {
  const note = stepNote(step, facts);
  const key = stepKey(step, facts);
  /** What Scout was last told about, so a step is described once and then only for news. */
  const told = useRef<string | null>(null);
  const latest = useRef({ step, note, key, editing });
  latest.current = { step, note, key, editing };
  const callbacks = useRef({ onNext, onEdit, onConfirm });
  callbacks.current = { onNext, onEdit, onConfirm };

  const lit = useRef<Element | null>(null);
  const unlight = useCallback(() => {
    lit.current?.removeAttribute("data-lit");
    lit.current = null;
  }, []);
  const light = useCallback((part: string) => {
    const target = root.current?.querySelector(`[data-guide="${part}"]`);
    if (!target) return false;
    unlight();
    target.setAttribute("data-lit", "");
    lit.current = target;
    if (!target.closest(".su-foot")) target.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    return true;
  }, [root, unlight]);

  const guide = useGuide({
    screen: "steps",
    accountType,
    lang,
    // A business that isn't confirmed yet is still being set up.
    firstTime: true,
    opening: (why) => {
      const now = latest.current;
      told.current = now.note ? now.key : null;
      const who = why === "back" ? "They are talking with you again on the setup steps. Carry on without a long greeting." : "They are on the setup steps.";
      return now.note ? `${who} ${now.note}` : `${who} Say one very short hello; a system message will describe the screen.`;
    },
    onTool: async (name, args, asked) => {
      const now = latest.current;
      if (name === "point_to") {
        const part = String(args.part);
        return { output: light(part) ? { highlighted: part } : { error: "That isn't on this screen." } };
      }
      if (name === "go_next") {
        if (!asked) return { output: { error: "They haven't asked to move on. Wait until they say so." } };
        if (now.step === "details") return { output: { error: "This is the last step. Use confirm_details." } };
        const next: SetupStep = now.step === "photos" ? "call" : "details";
        callbacks.current.onNext(next);
        // The new step's facts arrive with its first load; answering with them saves a second reply.
        for (let waited = 0; waited < STEP_MS && !(latest.current.step === next && latest.current.note); waited += 100) await new Promise((r) => setTimeout(r, 100));
        const shown = latest.current.step === next ? latest.current.note : undefined;
        if (shown) told.current = latest.current.key;
        return { output: { step: next, ...(shown ? { on_screen: shown } : {}) }, spent: true };
      }
      if (name === "fill_phone") {
        const number = indianMobile(args.number);
        const input = root.current?.querySelector<HTMLInputElement>('input[name="phone"]');
        if (now.step !== "call" || !number || !input) return { output: { error: "Nothing was typed. Ask them to type their ten-digit number." } };
        // Through the native setter, so the form hears it and Call my phone wakes up.
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, number.slice(3));
        input.dispatchEvent(new Event("input", { bubbles: true }));
        light("phone");
        return { output: { filled: number.slice(3), next: "Ask them to check the number, tick the consent box and press Call my phone." } };
      }
      if (name === "edit_details") {
        if (now.step !== "details") return { output: { error: "The details aren't on screen yet." } };
        callbacks.current.onEdit();
        return { output: { editing: true, next: "Ask them to change what's wrong and press Save changes." } };
      }
      if (name === "confirm_details") {
        if (!asked) return { output: { error: "They haven't said it's right. Ask them." } };
        if (now.step !== "details") return { output: { error: "The details aren't on screen yet. Use go_next." } };
        if (now.editing) return { output: { error: "They are still editing. Ask them to press Save changes first." } };
        const leave = await callbacks.current.onConfirm();
        if (!leave) return { output: { error: "Saving failed. Ask them to try the button." } };
        return { output: { saved: true, say: "One very short line: all set, moving on." }, land: leave, spent: true };
      }
      return { output: { error: "Unknown tool." } };
    },
  });

  const { view, wake, silence, tell } = guide;
  const phase = view?.phase;
  const live = Boolean(view);

  useEffect(() => {
    if (!live) {
      told.current = null;
      unlight();
      return;
    }
    if (phase !== "listening" || !note || told.current === key) return;
    const sameStep = told.current?.startsWith(`${step}:`);
    told.current = key;
    tell(sameStep ? `News on this step. ${note} Say only what is new, in one short sentence.` : note);
  }, [live, phase, key, note, step, tell, unlight]);

  // A tapped step dials again if the call had gone quiet; the first one is the guide's own start.
  const first = useRef(step);
  useEffect(() => {
    unlight();
    if (first.current === step) return;
    first.current = step;
    wake();
  }, [step, wake, unlight]);

  const wasOnCall = useRef(false);
  useEffect(() => {
    if (onCall) {
      wasOnCall.current = true;
      if (live) silence();
    } else if (wasOnCall.current) {
      wasOnCall.current = false;
      wake();
    }
  }, [onCall, live, silence, wake]);

  return guide;
}
