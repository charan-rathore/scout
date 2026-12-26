/** The voice guide on the business setup form (VOICE-ONB): it lights up one box at a time, types names, and follows what the owner types. */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { AccountType } from "../lib/accounts";
import { boxText, formState, guideBox, nextBox, readingNote, readyToRead, setupOpening, type FormValues, type GuideBox, type GuideLang } from "../lib/guide";
import { useGuide } from "./useGuide";

const NAMES = { agency: "agency", name: "shopName", website: "source", maps: "maps" } as const;
/** Long enough that a link or a name being typed by hand is not reported half-written. */
const LINK_MS = 1500;
const NAME_MS = 2500;

export function useSetupGuide({ form, help, type, lang, firstTime }: {
  form: RefObject<HTMLFormElement | null>;
  help: RefObject<HTMLDetailsElement | null>;
  type: AccountType;
  lang: GuideLang;
  firstTime: boolean;
}) {
  const [pointed, setPointed] = useState<GuideBox | null>(null);
  /** The box Scout had reached, kept when the call ends so a redial carries on from it. */
  const step = useRef<GuideBox | null>(null);
  /** The form as Scout last heard it, so only real changes are passed on. */
  const told = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  /** Set while the business is being created: the form is gone and a redial only says to wait. */
  const waiting = useRef<string | null>(null);
  /** Scout pressed the button, so its own tool result already tells it to announce the wait. */
  const voiced = useRef(false);

  const input = (box: keyof typeof NAMES) => form.current?.querySelector<HTMLInputElement>(`input[name="${NAMES[box]}"]`) ?? null;
  const values = (): FormValues => {
    const agency = input("agency");
    return { name: input("name")?.value ?? "", website: input("website")?.value ?? "", maps: input("maps")?.value ?? "", ...(agency ? { agency: agency.value } : {}) };
  };
  const state = () => formState(values());

  /** Lights a box up and brings it into view. False when this form doesn't have it. The owner's own typing keeps the cursor. */
  function show(box: GuideBox, take = true) {
    const target = box === "start" ? form.current?.querySelector<HTMLElement>('[data-box="start"]') ?? null : input(box);
    if (!target) return false;
    step.current = box;
    setPointed(box);
    if (box === "maps" && help.current) help.current.open = true;
    // While the owner is typing, only the light moves: not the cursor, and not the page.
    if (!take) return true;
    if (box !== "start") target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    return true;
  }

  const guide = useGuide({
    screen: "setup",
    accountType: type,
    lang,
    firstTime,
    opening: (why) => {
      if (waiting.current) return waiting.current;
      told.current = state();
      if (step.current) show(step.current, false);
      return setupOpening(why, told.current, step.current);
    },
    onTool: async (name, args, asked) => {
      if (name === "press_start") {
        if (!asked) return { output: { error: "They haven't said yes. Ask them first." } };
        if (!readyToRead(values())) return { output: { error: "Something is still missing or isn't a link. Ask them to check the boxes." } };
        voiced.current = true;
        // After this result has gone back, so the screen changes under a settled call.
        setTimeout(() => form.current?.requestSubmit(), 0);
        return { output: { pressed: true, now: "You are reading their links and setting up the business, which takes a little while. Tell them that and ask them to stay on this page." }, spent: true };
      }
      if (name === "point_to") {
        const box = guideBox(args.box);
        return { output: box && show(box) ? { highlighted: box } : { error: "That box is not on this form." } };
      }
      if (name === "fill_box") {
        const typed = boxText(args.box, args.text);
        const target = typed && input(typed.box);
        if (!typed || !target) return { output: { error: "Nothing was typed. Ask them to type it themselves." } };
        target.value = typed.text;
        // So the form hears it too: a listing found for the old words no longer stands.
        target.dispatchEvent(new Event("input", { bubbles: true }));
        told.current = state();
        // The light moves on with Scout, whether or not the model remembers to point.
        const next = nextBox(values());
        show(next);
        return { output: { filled: typed.box, value: typed.text, lit_now: next } };
      }
      return { output: { error: "Unknown tool." } };
    },
  });

  const latest = useRef({ state, values, show, guide });
  latest.current = { state, values, show, guide };
  const noteSoon = useCallback((ms: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      // While the shop is being read the form is out of sight and there is nothing to report.
      if (!form.current || waiting.current) return;
      const now = latest.current.state();
      if (!latest.current.guide.view || now === told.current) return;
      told.current = now;
      latest.current.show(nextBox(latest.current.values()), false);
      latest.current.guide.tell(`They typed or pasted something. ${now} Carry on with the next step.`);
    }, ms);
  }, []);
  const noteTyped = useCallback((field: string) => noteSoon(field === NAMES.website || field === NAMES.maps ? LINK_MS : NAME_MS), [noteSoon]);
  const view = guide.view;
  useEffect(() => { if (!view) setPointed(null); }, [view]);

  /** The form was accepted: say what is happening while the business is created. */
  const reading = useCallback((from: "website" | "maps" | "both") => {
    clearTimeout(timer.current);
    waiting.current = readingNote(from);
    const byVoice = voiced.current;
    voiced.current = false;
    if (byVoice) return;
    if (latest.current.guide.view) latest.current.guide.tell(waiting.current);
    else latest.current.guide.wake();
  }, []);
  /** Creating it failed and the form is back. */
  const failed = useCallback(() => {
    waiting.current = null;
    latest.current.guide.tell("Setting up didn't work and the form is back. Ask them to check the link and try again.");
  }, []);

  return { guide, pointed, noteTyped, noteSoon, reading, failed };
}
