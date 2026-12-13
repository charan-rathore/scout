/**
 * Scout guiding a new owner through a setup screen (VOICE-ONB): one live call (the same one Talk to Scout uses) that speaks
 * first and works the screen through tools.
 *
 * It starts by itself for a new owner, so the browser asks for the microphone on arrival. Ending it keeps it off for the tab;
 * leaving the tab (to copy a link from Google Maps, say) hangs up and coming back dials again; ninety quiet seconds hang up.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { AccountType } from "../lib/accounts";
import { aiApi } from "../lib/api";
import type { GuideLang } from "../lib/guide";
import { useRealtimeScout, type CallView, type ToolResult } from "../lib/realtime";

const PREF = "scout.guide";
const IDLE_MS = 90_000;
const pref = () => { try { return sessionStorage.getItem(PREF); } catch { return null; } };
const setPref = (value: "on" | "off" | null) => {
  try { if (value) sessionStorage.setItem(PREF, value); else sessionStorage.removeItem(PREF); } catch { /* storage disabled */ }
};

/** The server's last answer in this tab, so later screens don't hold space for a button that will never come. */
const SERVER = "scout.guide.server";
const lastAnswer = () => { try { const v = sessionStorage.getItem(SERVER); return v ? v === "on" : undefined; } catch { return undefined; } };

function browserSupportsVoice(): boolean {
  return !!navigator.mediaDevices?.getUserMedia && typeof RTCPeerConnection !== "undefined";
}

const micBlocked = async () => {
  try { return (await navigator.permissions.query({ name: "microphone" as PermissionName })).state === "denied"; } catch { return false; }
};

/** Why the call stopped, in the owner's language: a blocked mic is theirs to fix, anything else can simply be tried again. */
function trouble(error: string, lang: GuideLang): string {
  const mic = /microphone/i.test(error);
  if (lang === "en-IN") return mic ? error : "Scout’s voice couldn’t connect. Tap the button to try again, or type.";
  return mic
    ? "Mic बंद है। Address bar के lock से allow कीजिए, या नीचे type कर दीजिए।"
    : "आवाज़ नहीं जुड़ पाई। Button दबाकर फिर कोशिश कीजिए, या type कर दीजिए।";
}

export interface Guide {
  /** The server has live voice and this browser can carry a call. Undefined while asking. */
  available: boolean | undefined;
  /** The call on screen, or null. */
  view: CallView | null;
  /** Why the call ended when the owner did not end it, in words for the screen. */
  note: string;
  /** The owner's button: start, or end and stay off. */
  toggle: () => void;
  /** Hang up without turning the guide off (a card was tapped, the form was sent). */
  silence: () => void;
  /** Dial again if the call is down and the owner hasn't turned the guide off (a new step, the phone call is over). */
  wake: () => void;
  /** Waits for Scout to finish what it is saying, so a page change doesn't cut it off. */
  said: (maxMs: number) => Promise<void>;
  /** Setup is over: the next screens don't start talking by themselves. */
  finish: () => void;
  /** Something changed on screen. */
  tell: (text: string) => void;
}

export function useGuide(o: {
  screen: "role" | "setup" | "steps";
  accountType?: AccountType;
  lang: GuideLang;
  /** The account has no workspace yet. */
  firstTime: boolean;
  /** Read when a call opens: what Scout should know and do first. */
  opening: (why: "arrive" | "back") => string;
  onTool: (name: string, args: Record<string, unknown>, asked: boolean) => Promise<ToolResult>;
}): Guide {
  const { screen, accountType, lang, firstTime } = o;
  const [cachedAvailability] = useState(lastAnswer);
  const [available, setAvailable] = useState<boolean>();
  const [note, setNote] = useState("");
  const voiceReady = useRef(false);
  const canDial = useCallback(() => voiceReady.current && browserSupportsVoice(), []);
  const handlers = useRef(o);
  handlers.current = o;

  const scout = useRealtimeScout({
    onTool: (name, args, asked) => handlers.current.onTool(name, args, asked),
    onEnd: (reason, error) => {
      if (error) setNote(trouble(error, handlers.current.lang));
      if (reason === "done") setPref("off"); // they said bye
    },
  });
  const { view, stop, tell: send } = scout;
  const viewRef = useRef(view);
  viewRef.current = view;

  const dial = useCallback((why: "arrive" | "back") => {
    if (!canDial()) return;
    setNote("");
    scout.start({ lang, guide: { screen, ...(accountType ? { accountType } : {}) }, opening: () => handlers.current.opening(why) });
  }, [canDial, scout.start, lang, screen, accountType]);
  const dialRef = useRef(dial);
  dialRef.current = dial;

  useEffect(() => {
    if (!browserSupportsVoice()) return setAvailable(false);
    let live = true;
    aiApi.guideStatus().then((s) => {
      if (!live) return;
      try { sessionStorage.setItem(SERVER, s.realtime); } catch { /* storage disabled */ }
      voiceReady.current = s.realtime === "on";
      setAvailable(voiceReady.current);
    }, () => { if (live) setAvailable(false); });
    return () => { live = false; voiceReady.current = false; };
  }, []);

  useEffect(() => {
    if (!available) return;
    const chosen = pref();
    if (chosen === "off" || (!firstTime && chosen !== "on")) return;
    let live = true;
    void micBlocked().then((blocked) => { if (live && !blocked) dialRef.current("arrive"); });
    return () => { live = false; };
  }, [available, firstTime]);

  // The owner switched Scout's language mid-call: dial again in the new one.
  const spoken = useRef(lang);
  useEffect(() => {
    if (spoken.current === lang) return;
    spoken.current = lang;
    if (!viewRef.current) return;
    stop();
    dialRef.current("arrive");
  }, [lang, stop]);

  const paused = useRef(false);
  useEffect(() => {
    const seen = () => {
      if (document.hidden) {
        if (!viewRef.current) return;
        paused.current = true;
        stop();
      } else if (paused.current) {
        paused.current = false;
        dialRef.current("back");
      }
    };
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [stop]);

  // Any event in the call makes a new view, which starts the quiet clock again.
  useEffect(() => {
    if (view?.phase !== "listening") return;
    const timer = setTimeout(() => {
      stop();
      setNote(handlers.current.lang === "hi-IN" ? "बात करनी हो तो नीचे वाला button दबाइए।" : "Tap the button when you want to talk again.");
    }, IDLE_MS);
    return () => clearTimeout(timer);
  }, [view, stop]);

  const toggle = useCallback(() => {
    if (viewRef.current) {
      setPref("off");
      stop();
    } else {
      setPref("on");
      dialRef.current("arrive");
    }
  }, [stop]);
  const silence = useCallback(() => { paused.current = false; stop(); }, [stop]);
  const finish = useCallback(() => { setPref(null); paused.current = false; stop(); }, [stop]);
  const wake = useCallback(() => {
    if (!canDial()) return;
    const chosen = pref();
    if (viewRef.current || document.hidden || chosen === "off" || (!handlers.current.firstTime && chosen !== "on")) return;
    void micBlocked().then((blocked) => { if (!blocked && !viewRef.current && pref() !== "off") dialRef.current("back"); });
  }, [canDial]);
  const said = useCallback((maxMs: number) => new Promise<void>((resolve) => {
    const began = Date.now();
    let quiet = 0;
    const check = () => {
      const now = viewRef.current;
      // "Listening" twice running, a moment in, is a finished sentence rather than the gap before one.
      quiet = now?.phase === "listening" && Date.now() - began > 2000 ? quiet + 1 : 0;
      if (!now || quiet > 1 || Date.now() - began > maxMs) return resolve();
      setTimeout(check, 300);
    };
    check();
  }), []);
  // Before the line is open there is nothing to tell: the opening reads the screen as it is then.
  const tell = useCallback((text: string) => { if (viewRef.current && viewRef.current.phase !== "connecting") send(text); }, [send]);

  return { available: available ?? cachedAvailability, view, note, toggle, silence, wake, said, finish, tell };
}
