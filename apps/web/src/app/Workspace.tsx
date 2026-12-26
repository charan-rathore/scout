import { moveAnswer, moveStreet } from "../lib/move-answer";
import { MoveCard } from "../landing/MoveCard";
import { MOVE_QUESTION, readMoveIntent, withoutMoveIntent } from "../lib/move-reel";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useScoutHotkey } from "../lib/hotkey";
import { bindSpaceHold } from "../lib/space-shortcut";
import { RailToggle, useRail } from "./rail";

import {
  TASK_LABEL,
  type EvidenceView,
  type InvestigationView,
  type StreetReport,
  type TaskKind,
  type WeeklyMove,
} from "@scout/contracts";
import {
  aiApi,
  api,
  subscribe,
  ScoutApiError,
  type AiCapabilities,
  type ExportResult,
  type Health,
} from "../lib/api";
import { download, zip } from "../lib/zip";
import { Markdown } from "./Markdown";
import { grabScreen, imageFrom, linkSnapshot, type Capt, grabWatching } from "./capture";
import { scopeChips } from "../lib/scope-chips";
import { answerWith } from "../lib/clarify-option";
import { askForReel, lastResearch, readResearchLocation, rememberResearch, RESEARCH_CALL_BUDGET, weeklyMoveStoryboardHref, workflowHref } from "../lib/workflow";
import { ResearchNext } from "./ResearchNext";
import { APPLICABILITY, CLAIM, ResearchFindings } from "./ResearchFindings";
import { findingSource } from "./finding-source";
import { SourceMark } from "../landing/SourceMark";
import ResearchVoiceStage from "./ResearchVoiceStage";
import { CallStage } from "./CallStage";
import { FoundSoFar, partlyFound, Searching, TalkAside, TalkProblem } from "./TalkStates";
import { takeCallIntent } from "../lib/call-intent";
import { setShowLang } from "../landing/street-viz";
import { fixScoutWords } from "../lib/turn-taking";
import { useRealtimeScout, type ToolResult } from "../lib/realtime";
import { replyLanguage, researchFacts } from "../lib/realtime-call";
import { ownerLanguage } from "@scout/creative/language";
import { WorkspaceNav } from "./WorkspaceNav";
import { useOwnerLang, usePhone } from "../lib/phone";
import "../styles/workflow.css";
import { currentWorkspace } from "../lib/accounts";
import { AccountControls, AppBrand, inDemo } from "./AccountGate";
import { chirp, useCue } from "../lib/feel";
import { play } from "../lib/sound";
import "../styles/app.css";
import "../styles/research-page.css";
import {
  recorderSupported,
  speakSmart,
  stopSpeaking,
  synthesisSupported,
  useRecorderInput,
  useVoiceInput,
} from "../lib/voice";
import {
  isVoiceLang,
  spokenAck,
  spokenSummary,
  VOICE_LANGS,
  type VoiceLang,
} from "../lib/voice-text";


const pref = <T,>(key: string, fallback: T, ok: (v: unknown) => v is T): T => {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const v = JSON.parse(raw) as unknown;
    return ok(v) ? v : fallback;
  } catch {
    return fallback;
  }
};
const savePref = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode: preferences just won't persist */
  }
};
const isBool = (v: unknown): v is boolean => typeof v === "boolean";

const DEMO = {
  capture: {
    url: "https://fixtures.scout.invalid/ads/kesari-skin",
    title: "Kesari Skin sunscreen ad (sample)",
    selectedText: "Tired of the white cast? Invisible in 10 seconds.",
    playbackSeconds: 3,
    interval: [0, 4] as [number, number],
    source: "sample" as const,
  } as Capt,
  first:
    "Yeh opening interesting hai. Find similar Indian sunscreen ads and check whether customers actually complain about white cast.",
  next: [
    "Actually, focus on products below ₹500, but keep the earlier customer research.",
    "Make it Indian brands only",
  ],
  // only worth suggesting once there is an earlier revision to return to
  undo: "Go back to the original",
};

const COLUMNS: TaskKind[] = [
  "comparable_ads",
  "consumer_discussions",
  "price_check",
  "search_trends",
];

const host = (u?: string) => {
  if (!u) return "";
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};
const fmtTime = (s?: number) =>
  s === undefined
    ? ""
    : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const SPOKEN_TRIES: Array<{ label: string; text: string; sample?: boolean }> = [
  { label: "The sample sunscreen ad", text: DEMO.first, sample: true },
  { label: "What to promote this week", text: MOVE_QUESTION },
  {
    label: "Block-print kurtas under ₹1,500",
    text: "What do buyers complain about in block-print kurtas under ₹1,500?",
  },
  {
    label: "Kesar kaju katli ke ads",
    text: "Kesar kaju katli ke ads dikhao, aur log kya shikayat karte hain",
  },
];

/** What one request to Scout came to. */
type Ran =
  | { kind: "view"; view: InvestigationView }
  | { kind: "move"; move: WeeklyMove; view: InvestigationView }
  | { kind: "export" }
  | { kind: "ask"; question: string; options?: string[] }
  | { kind: "error"; message: string };

export function Workspace() {
  const workspace = currentWorkspace();
  const account = useContext(AccountControls);
  const phone = usePhone();
  const params = new URLSearchParams(location.search);
  const entry = readResearchLocation(params);
  const [health, setHealth] = useState<Health | null>(null);
  const [healthErr, setHealthErr] = useState<string | null>(null);
  const [list, setList] = useState<
    Array<{ id: string; title: string; activeRevision: number }>
  >([]);
  const [view, setView] = useState<InvestigationView | null>(null);
  const [viewing, setViewing] = useState<number | null>(null); // a past revision, read-only
  const [text, setText] = useState(params.get("q") ?? "");
  // A question in the address is one to read and send, so the text box opens under Scout. "Make this reel" (`move=1`) is
  // asked for the owner, so there is nothing to show them.
  const [keyboard, setKeyboard] = useState(() => params.has("q") && !readMoveIntent());
  const orbRef = useRef<HTMLDivElement>(null);
  const [capture, setCapture] = useState<Capt | null>(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(Boolean(entry));
  const [notice, setNotice] = useState<{
    waiting?: boolean;
    tone: "ask" | "error" | "info";
    text: string;
    options?: string[];
    storyboardHref?: string;
  } | null>(null);
  /** This week's move with its street report, shown as the same card as the home page (kept on the move's revision). */
  const [moveCard, setMoveCard] = useState<{ move: WeeklyMove; report: StreetReport; reelHref?: string } | null>(null);
  const moveCardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (moveCard) moveCardRef.current?.focus({ preventScroll: false });
  }, [moveCard]);
  const [selected, setSelected] = useState<EvidenceView | null>(null);
  const [exported, setExported] = useState<ExportResult | null>(null);
  const [showOut, setShowOut] = useState(false);
  const [linkDraft, setLinkDraft] = useState("");
  const [optsOpen, setOptsOpen] = useState(false);
  const [dropping, setDropping] = useState(false);
  const rail = useRail();
  const askRef = useRef<HTMLTextAreaElement>(null);
  const inspectorRef = useRef<HTMLElement>(null);
  // the panel scrolls by itself, so each new finding starts at its heading
  useEffect(() => {
    if (inspectorRef.current) inspectorRef.current.scrollTop = 0;
  }, [selected, showOut]);
  // and sits right under the sticky bar, which wraps to two lines when the account controls don't fit
  const topRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = topRef.current;
    if (!bar) return;
    const watch = new ResizeObserver(() => bar.parentElement?.style.setProperty("--ws-top-h", `${bar.offsetHeight}px`));
    watch.observe(bar);
    return () => watch.disconnect();
  }, []);
  const listening = useScoutHotkey(askRef, () => handleKeyboard());
  const [voiceLang, setVoiceLang] = useState<VoiceLang>(() =>
    pref("scout.voiceLang", workspace?.language ?? "hi-IN", isVoiceLang),
  );
  // The language Scout speaks in right now, read by replies made in the same tick as a switch.
  const langNow = useRef(voiceLang);
  langNow.current = voiceLang;
  const [autoSend, setAutoSend] = useState(() =>
    pref("scout.autoSend", true, isBool),
  );
  const [readAloud, setReadAloud] = useState(() =>
    pref("scout.readAloud", true, isBool),
  );
  // The revision a dictated request produced. Armed only once that revision exists, and spoken only for exactly that one,
  // so a re-render with the previous (already finished) view can never read out the wrong result.
  const speakNext = useRef<{ id: string; rev: number } | null>(null);
  const [heard, setHeard] = useState<{
    id: string;
    rev: number;
    text: string;
  } | null>(null); // what the user said, shown beside what Scout understood
  const [caps, setCaps] = useState<AiCapabilities | null>(null); // which AI tier serves speech and understanding
  const [serverFailed, setServerFailed] = useState(false); // server speech failed once: stay on browser speech this session
  const micRef = useRef<HTMLButtonElement>(null);
  // The talk screen speaks the language the owner chose, or their workspace's; otherwise the one the app already shows them.
  const [chosenLang] = useState(() => !!(pref("scout.voiceLang", null, (v): v is VoiceLang => typeof v === "string" && isVoiceLang(v)) ?? workspace?.language));
  const ownerLang = useOwnerLang();
  const lang = chosenLang ? (voiceLang === "hi-IN" ? "hi" : "en") : ownerLang;
  const t = (en: string, hi: string) => (lang === "hi" ? hi : en);
  useEffect(() => { if (chosenLang) setShowLang(lang); }, [chosenLang, lang]); // the tab bar follows
  /** Why the owner is looking at a problem screen instead of Scout. */
  const [trouble, setTrouble] = useState<{ kind: "mic" | "call"; text?: string } | null>(null);
  /** A tap (or a start by the page) that arrived before the server said what it can do. */
  const wanted = useRef<{ auto: boolean } | null>(null);
  const [tapToStart, setTapToStart] = useState(false);
  /** The research asked for on this screen: it gets the searching screen, and says so if it only partly finishes. */
  const fromTalk = useRef<{ id: string; request: string; lang?: "hi-IN" | "en-IN" }>(undefined);
  const [asked, setAsked] = useState("");
  const [seenRun, setSeenRun] = useState<string>();
  const [retrying, setRetrying] = useState(false); // "Search again": the old results give way to the searching screen
  // "Tap again in a moment" goes once that moment has passed.
  useEffect(() => { if (!busy && !opening) setNotice((n) => (n?.waiting ? null : n)); }, [busy, opening]);

  useEffect(() => {
    api.health().then(setHealth, (e: Error) => setHealthErr(e.message));
    void aiApi.capabilities().then(setCaps);
    api.list().then(
      (r) => {
        setList(r.investigations);
        // The demo opens on its research, not on an empty "New investigation"
        const latest = r.investigations[0];
        if (!entry && !params.has("talk") && inDemo() && latest) {
          history.replaceState(null, "", workflowHref("/app", { id: latest.id }));
          setOpening(true);
          setAutoId(latest.id);
        }
      },
      () => undefined,
    );
    // entry is read once, from the URL the page opened with
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [autoId, setAutoId] = useState<string>();
  const entryId = entry?.id ?? autoId;
  const entryRevision = entry?.revision;
  useEffect(() => {
    if (!entryId) return;
    const controller = new AbortController();
    api.get(entryId, entryRevision, controller.signal).then(
      (saved) => {
        if (controller.signal.aborted) return;
        setView(saved);
        setViewing(
          saved.revision.number === saved.investigation.activeRevision
            ? null
            : saved.revision.number,
        );
        setOpening(false);
      },
      (e: Error) => {
        if (controller.signal.aborted) return;
        setNotice({ tone: "error", text: e.message });
        setOpening(false);
      },
    );
    return () => controller.abort();
  }, [entryId, entryRevision]);

  const id = view?.investigation.id;
  const research = view
    ? { id: view.investigation.id, revision: view.revision.number }
    : undefined;
  // the Storyboard step stays reachable from the other pages
  useEffect(() => rememberResearch(research), [research?.id, research?.revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const running = view?.run?.status === "running" || view?.run?.status === "queued";
  // Results landing is the moment the landing page celebrates: a chime and the receipt printer, once per run.
  useCue(view?.run?.status, { completed: ["done", "print"], partial: ["done", "print"], failed: "land" }, view?.run?.id);
  const shownId = useRef<string | undefined>(undefined);
  shownId.current = id;

  // `background` refreshes (polling, events) must never undo the user's navigation: if they clicked
  // "New investigation" or opened another one while the request was in flight, drop the answer.
  const refresh = useCallback(
    async (invId: string, rev?: number, background = false) => {
      const v = await api.get(invId, rev);
      if (background && shownId.current !== invId) return v;
      setView(v);
      return v;
    },
    [],
  );

  // live progress: events are hints, state comes from GET; polling is the fallback
  useEffect(() => {
    if (!id || !running) return;
    const off = subscribe(
      id,
      () => void refresh(id, undefined, true).catch(() => undefined),
    );
    const poll = setInterval(
      () => void refresh(id, undefined, true).catch(() => undefined),
      900,
    );
    return () => {
      off();
      clearInterval(poll);
    };
  }, [id, running, refresh]);

  const ensureCapture = async (): Promise<string | undefined> => {
    if (!capture) return undefined;
    if (capture.id) return capture.id;
    if (!capture.url && !capture.title && !capture.selectedText)
      return undefined; // a bare screenshot: nothing to send
    const { image: _local, id: _id, ...sent } = capture; // the screenshot never leaves this tab
    const c = await api.capture(sent);
    setCapture({ ...capture, id: c.id });
    return c.id;
  };

  const setShot = useCallback((blob: Blob, how: string) => {
    setCapture((prev) => {
      if (prev?.image) URL.revokeObjectURL(prev.image);
      return {
        ...(prev?.source === "web" ? prev : {}),
        id: undefined,
        source: "web",
        image: URL.createObjectURL(blob),
        title: prev?.source === "web" && prev.title ? prev.title : how,
      };
    });
  }, []);
  const addLink = (raw = linkDraft) => {
    const snap = linkSnapshot(raw);
    if (!snap)
      return setNotice({
        tone: "error",
        text: "That doesn't look like a link. Paste the full address, for example instagram.com/reel/…",
      });
    setCapture((prev) => ({
      ...snap,
      image: prev?.image,
      selectedText: prev?.selectedText,
    }));
    setLinkDraft("");
    setNotice(null);
    askRef.current?.focus();
  };
  const shootScreen = async () => {
    try {
      const b = await grabScreen();
      if (b) setShot(b, "Screen snapshot");
    } catch (e) {
      setNotice({ tone: "error", text: (e as Error).message });
    }
  };
  /**
   * Watching a reel? One tap: Scout captures the tab the owner picks (a frame and its title), takes the reel's link if
   * one is copied, and starts listening, so "is reel jaisa banao" has the reel attached.
   */
  const captureAndTalk = async () => {
    try {
      const got = await grabWatching();
      if (got) setShot(got.blob, got.title ? `Screen: ${got.title}` : "Screen snapshot");
      try {
        const copied = (await navigator.clipboard.readText()).trim();
        if (copied && linkSnapshot(copied)) addLink(copied);
      } catch { /* clipboard not allowed: the frame alone is enough */ }
      if (got) setNotice({ tone: "info", text: "Scout has your screen. Now say what you want from it." });
    } catch (e) {
      setNotice({ tone: "error", text: (e as Error).message });
    }
    startCall();
  };
  // Paste a screenshot anywhere on the page.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = imageFrom(e.clipboardData?.items);
      if (f) {
        e.preventDefault();
        setShot(f, "Pasted screenshot");
        setKeyboard(true);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [setShot]);

  const serverSpeech =
    !!caps && caps.transcribe !== "off" && recorderSupported() && !serverFailed;
  const serverVoiceOut = !!caps && caps.speak !== "off" && !serverFailed;
  const tell = (line: string) => {
    if (readAloud) void speakSmart(line, langNow.current, serverVoiceOut);
  };

  /** A weekly-move answer: the full card when its street report was kept, otherwise the spoken line with a link to the storyboard. */
  const showMove = (reply: InvestigationView, move: WeeklyMove) => {
    const report = moveStreet(reply);
    const reelHref = weeklyMoveStoryboardHref(reply);
    if (report) {
      setNotice(null);
      setMoveCard({ move, report, reelHref });
    } else {
      setMoveCard(null);
      setNotice({ tone: "info", text: move.spoken, storyboardHref: reelHref });
    }
  };

  /**
   * Runs one request through Scout: a new research, or a change to the one open. Updates the page and returns what happened,
   * so the typed box, dictation and the live call can each say it their own way.
   */
  const runAsk = async (words: string, fresh = !view || !!viewing, lang?: "hi-IN" | "en-IN", shown = words): Promise<Ran> => {
    stopSpeaking();
    setBusy(true);
    setNotice(null);
    play("whoosh", 0.6);
    speakNext.current = null;
    setTrouble(null);
    if (fresh || !view) setAsked(shown);
    try {
      const captureId = await ensureCapture();
      if (fresh || !view) {
        const v = await api.create(words, captureId, RESEARCH_CALL_BUDGET, lang);
        setText("");
        const move = moveAnswer(v);
        if (move) {
          showMove(v, move);
          return { kind: "move", move, view: v };
        }
        fromTalk.current = { id: v.investigation.id, request: words, lang };
        setView(v);
        setViewing(null);
        setHeard({ id: v.investigation.id, rev: v.revision.number, text: words });
        setList((l) => [
          { id: v.investigation.id, title: v.investigation.title, activeRevision: 1 },
          ...l.filter((x) => x.id !== v.investigation.id),
        ]);
        return { kind: "view", view: v };
      }
      const r = await api.revise(view.investigation.id, words, view.investigation.activeRevision, captureId, RESEARCH_CALL_BUDGET, lang);
      setText("");
      const move = moveAnswer(r);
      if (move && "investigation" in r) {
        showMove(r, move);
        return { kind: "move", move, view: r };
      }
      if ("export" in r) {
        setExported(r.export);
        setShowOut(true);
        return { kind: "export" };
      }
      setView(r);
      setHeard({ id: r.investigation.id, rev: r.revision.number, text: words });
      return { kind: "view", view: r };
    } catch (e) {
      const err = e as ScoutApiError;
      if (err.code === "clarification_needed") {
        const d = err.details as { options?: string[] } | undefined;
        setNotice({ tone: "ask", text: err.message, options: d?.options });
        return { kind: "ask", question: err.message, options: d?.options };
      }
      if (err.code === "revision_conflict" && view) {
        await refresh(view.investigation.id);
        const message = "This investigation changed while you were speaking. You're on the latest revision now; say it again if it still applies.";
        setNotice({ tone: "info", text: message });
        return { kind: "error", message };
      }
      setNotice({ tone: "error", text: err.message });
      return { kind: "error", message: err.message };
    } finally {
      setBusy(false);
    }
  };

  /** The ask box: typed, or dictated with the mic in it (then the result is read aloud when it lands). */
  const submit = async (said = text, viaVoice = false) => {
    const words = said.trim();
    if (!words || busy || opening) return;
    const r = await runAsk(words);
    if (!viaVoice || !readAloud) return;
    if (r.kind === "view") speakNext.current = { id: r.view.investigation.id, rev: r.view.revision.number };
    else if (r.kind === "move") tell(r.move.spoken);
    else if (r.kind === "export") tell(spokenAck("export", langNow.current));
    else if (r.kind === "ask")
      tell([r.question, r.options?.length ? (langNow.current === "hi-IN" ? `विकल्प: ${r.options.join(", ")}।` : `For example: ${r.options.join(", ")}.`) : ""].filter(Boolean).join(" "));
  };

  // The landing page's "Make this reel" brings the owner here (through sign-in and the profile if needed) to ask this week's move
  // once. The one-time words leave the address first, so a reload or a back-tap doesn't ask, and pay for, the street again.
  const askMove = useRef(readMoveIntent() && !entry);
  useEffect(() => {
    if (!askMove.current || !health) return;
    askMove.current = false;
    history.replaceState(null, "", withoutMoveIntent(location.href));
    void submit(MOVE_QUESTION);
    // runs once, when the server has answered; submit reads the state of that first render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [health]);

  // Shop memory: what the owner states (a price, timings, a plan, what not to show) is filed for this workspace only,
  // and Scout says so in one line, so remembering is never silent.
  const [remembered, setRemembered] = useState<string[]>([]);
  const remember = (said: string) => {
    if (said.trim().length < 6) return;
    api.rememberSaid(said).then((r) => {
      if (!r.added.length) return;
      setRemembered(r.added.map((f) => f.text));
      setTimeout(() => setRemembered([]), 6000);
    }, () => undefined);
  };

  // The mic in the ask box is plain dictation: the words go in the box, and are sent when "Send when I stop" is on.
  const onSaid = (said: string) => {
    const words = fixScoutWords(said).trim();
    if (!words) return;
    remember(words);
    setText(words);
    if (autoSend) void submit(words, true);
  };
  const browserVoice = useVoiceInput({ lang: voiceLang, onInterim: setText, onFinal: (t) => onSaid(t) });
  const recorder = useRecorderInput({
    lang: voiceLang,
    onFinal: (t) => onSaid(t),
    onInterim: setText,
    onUnavailable: () => {
      setServerFailed(true);
      setNotice({
        tone: "info",
        text: "Cloud speech isn't available right now, so I'm using your browser's speech recognition. Tap the mic again.",
      });
    },
    onLevel: (v) => micRef.current?.style.setProperty("--level", String(v)),
  });
  // Server speech (Sarvam Saaras) when the ladder offers it, otherwise the browser's recogniser.
  const useServer = serverSpeech;
  const voice = useServer ? recorder : browserVoice;
  const micOk = useServer || browserVoice.supported;
  const toggleMic = (event?: { currentTarget: Element }) => {
    if (voice.listening || voice.pending) return voice.stop();
    setNotice(null);
    setText("");
    // Scout answers the tap the way the logo does: a chirp and an open beak, then it stands up to listen.
    if (event) chirp(event.currentTarget);
    else play("pop", 0.5);
    voice.start();
  };

  // Talk to Scout is one live call (VOICE-RT): the model hears the owner in Hindi, Hinglish or English, answers at once, and
  // starts the research itself through a tool. Once Scout has said the result, the call ends on the research page.
  const ownerSaid = useRef(""); // the owner's last finished sentence in the call
  const callNo = useRef(0); // bumped when a call starts or ends, so a research finishing later speaks only into its own call
  const isReplay = (v: InvestigationView) => v.evidence.some((e) => e.provenance.mode === "replay") || health?.mode === "replay";
  // The voice stage unmounts as the call ends; the card is focused once the page under it is back (retried once if not yet).
  const landOn = (target: () => HTMLElement | null) => () => {
    const go = (retry: boolean) => requestAnimationFrame(() => requestAnimationFrame(() => {
      const card = target();
      if (card && !card.closest("[hidden]")) {
        card.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
        card.focus({ preventScroll: true });
      }
      if (retry && document.activeElement !== card) setTimeout(() => go(false), 200);
    }));
    go(true);
  };
  const unfinished = (v: InvestigationView) => v.run?.status === "running" || v.run?.status === "queued";
  /** Follows a research until it has finished (or `seconds` pass), or until its call has ended. */
  const settle = async (v: InvestigationView, call: number, seconds = 180) => {
    let now = v;
    for (let i = 0; i < seconds && unfinished(now); i++) {
      await new Promise((r) => setTimeout(r, 1000));
      if (callNo.current !== call) return null;
      now = await refresh(now.investigation.id, undefined, true);
    }
    return callNo.current === call ? now : null;
  };
  /** Every result tells Scout which language to say it in: the owner's, not the English the facts are written in. */
  const sayIn = (output: Record<string, unknown>) => {
    const lang = replyLanguage(ownerSaid.current);
    return lang ? { ...output, say_in: lang } : output;
  };
  const callTool = async (name: string, args: Record<string, unknown>): Promise<ToolResult> => {
    const r = await runTool(name, args);
    return { ...r, output: sayIn(r.output) };
  };
  const runTool = async (name: string, args: Record<string, unknown>): Promise<ToolResult> => {
    const words = String(args.request ?? args.change ?? "").trim();
    if (!words) return { output: { error: "No request was given. Ask the owner what they want to promote." } };
    const call = callNo.current;
    // The request is the model's words, often English; the reel follows the language the owner actually spoke.
    const r = await runAsk(words, name === "start_research" ? true : undefined, ownerSaid.current.trim() ? ownerLanguage(ownerSaid.current) : undefined, ownerSaid.current || words);
    // "I heard" shows the owner's own sentence, not the search words the model wrote from it.
    if ((r.kind === "view" || r.kind === "move") && ownerSaid.current)
      setHeard({ id: r.view.investigation.id, rev: r.view.revision.number, text: ownerSaid.current });
    if (r.kind === "ask") return { output: { needs_more: r.question, options: r.options ?? [] } };
    if (r.kind === "error") return { output: { error: r.message } };
    if (r.kind === "export") return { output: { brief_ready: true, where: "open on the right of the screen" } };
    if (r.kind === "move") return { output: { weekly_move: r.move.spoken }, land: landOn(() => moveCardRef.current) };
    // A quick research is said in one go; a long one gets a "started" line now and its result as a message later.
    const quick = unfinished(r.view) ? await settle(r.view, call, 8) : r.view;
    if (!quick) return { output: { error: "The call ended." } };
    if (!unfinished(quick)) return { output: researchFacts(quick, isReplay(quick)), land: landOn(() => nextRef.current) };
    void settle(quick, call).then((done) => {
      if (done) realtime.tell(`The research has finished. Tell the owner what it found: ${JSON.stringify(sayIn(researchFacts(done, isReplay(done))))}`, landOn(() => nextRef.current));
    }, () => undefined);
    return { output: { status: "searching", research: quick.investigation.title, note: "The search has started and usually takes under a minute. Say so in one short line; the results will arrive as a message." } };
  };
  const realtime = useRealtimeScout({
    onTool: callTool,
    onHeard: (said) => {
      ownerSaid.current = said;
      remember(said);
    },
    onLevel: (v) => orbRef.current?.style.setProperty("--level", String(v)),
    onEnd: (reason, error) => {
      callNo.current++;
      if (reason === "no-mic") setTrouble({ kind: "mic", text: error });
      else if (reason === "error" && error) setTrouble({ kind: "call", text: error });
      // a call the page started was refused mic or sound: Scout stands ready, one tap away
      else if (reason === "blocked") setTapToStart(true);
    },
  });
  const inCall = realtime.view !== null;
  // The call needs the server's live voice, a mic and WebRTC; without them Talk to Scout opens the chat box and its dictation mic.
  const callOk = caps?.realtime === "on" && !!navigator.mediaDevices?.getUserMedia && typeof RTCPeerConnection !== "undefined";
  const startCall = (auto = false) => {
    if (inCall) return;
    setTrouble(null);
    setTapToStart(false);
    if (!caps) {
      wanted.current = { auto }; // starts as soon as the server has answered
      return;
    }
    if (busy || opening) {
      setNotice({ tone: "info", waiting: true, text: busy
        ? t("Scout is still searching. Tap again when this is done.", "Scout अभी खोज रही है। पूरा होने पर फिर टैप करें।")
        : t("Still opening your research. Tap again in a moment.", "आपकी खोज खुल रही है। ज़रा रुककर फिर टैप करें।") });
      return;
    }
    if (!callOk) {
      // No live voice on this server: the chat box, with its dictation mic, does the same job.
      setNotice({ tone: "info", text: "Live voice isn't available right now. Type to Scout, or tap the mic in the box to dictate." });
      setKeyboard(true);
      requestAnimationFrame(() => askRef.current?.focus());
      return;
    }
    if (voice.listening || voice.pending) voice.cancel();
    stopSpeaking();
    setNotice(null);
    setText("");
    callNo.current++;
    ownerSaid.current = "";
    play("pop", 0.5);
    realtime.start({ lang: voiceLang, auto, ...(view && !viewing ? { research: { title: view.investigation.title } } : {}) });
  };

  // Scout was tapped on another page: try once, after the server has said what it can do. The demo never starts by itself.
  useEffect(() => {
    if (takeCallIntent() && params.has("talk") && !inDemo()) startCall(true);
    // taken once, as the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const want = wanted.current;
    if (!caps || !want) return;
    wanted.current = null;
    if (want.auto && document.hidden) return setTapToStart(true);
    startCall(want.auto);
    // startCall reads the state of the render that brought the capabilities
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caps]);

  function handleKeyboard() {
    realtime.stop();
    wanted.current = null;
    setTrouble(null);
    setKeyboard(true);
  }
  const typeInstead = () => { handleKeyboard(); requestAnimationFrame(() => askRef.current?.focus()); };
  const closeChat = () => { voice.cancel(); setKeyboard(false); };

  // Space: on the first screen a tap (or a hold) starts or ends the call; beside a result, holding it dictates into the box.
  const startHeld = () => {
    if (inCall || voice.listening || voice.pending || busy) return;
    if (!view && !keyboard) return startCall();
    if (covered) return; // the box it would dictate into is hidden
    if (!micOk || (useServer && recorder.transcribing)) return;
    play("pop", 0.5);
    setNotice(null);
    setText("");
    voice.start({ hold: true });
  };
  const finishHeld = () => { if (voice.listening || voice.pending) voice.stop(); };
  // Two quick presses also put the cursor in the composer, so a dictation app can type into it while Scout listens.
  const lastTap = useRef<number | undefined>(undefined);
  const spaceHandlers = useRef({ onHoldStart: startHeld, onHoldEnd: finishHeld, onTap: (_now: number) => {} });
  spaceHandlers.current = {
    onHoldStart: startHeld,
    onHoldEnd: finishHeld,
    onTap: (now: number) => {
      const canListen = !covered && micOk && !busy && !(useServer && recorder.transcribing);
      if (lastTap.current !== undefined && now - lastTap.current <= 350) {
        lastTap.current = undefined;
        if (inCall) realtime.stop();
        if (canListen && !voice.listening && !voice.pending) {
          if (!view && !keyboard) handleKeyboard();
          toggleMic();
        }
        requestAnimationFrame(() => askRef.current?.focus());
        return;
      }
      lastTap.current = now;
      if (inCall) realtime.stop();
      else if (!view && !keyboard) startCall();
      else if (canListen) toggleMic();
    },
  };
  useEffect(() => bindSpaceHold(spaceHandlers), []);

  function pickLang(l: VoiceLang) {
    setShowLang(l === "hi-IN" ? "hi" : "en");
    langNow.current = l;
    setVoiceLang(l);
    savePref("scout.voiceLang", l);
    if (voice.listening) voice.stop();
  }

  const openRevision = async (n: number) => {
    if (!view) return;
    const v = await refresh(view.investigation.id, n);
    setViewing(n === v.investigation.activeRevision ? null : n);
    setSelected(null);
  };

  const bringBack = async (n: number) => {
    if (!view) return;
    setBusy(true);
    try {
      const v = await api.restore(
        view.investigation.id,
        view.investigation.activeRevision,
        n,
      );
      setView(v);
      setViewing(null);
    } catch (e) {
      setNotice({ tone: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const doExport = async (format: ExportResult["format"]) => {
    if (!view) return;
    const r = await api.exportBrief(
      view.investigation.id,
      view.revision.number,
      format,
    );
    setExported(r.export);
    setShowOut(true);
    play("print");
    if (r.export.format === "obsidian")
      download("Scout-Vault.zip", zip(r.export.files));
  };

  const grouped = useMemo(() => {
    const g = new Map<TaskKind, EvidenceView[]>();
    for (const k of COLUMNS) g.set(k, []);
    for (const e of view?.evidence ?? []) g.get(e.taskKind)?.push(e);
    return g;
  }, [view]);

  const plan = view?.revision.plan ?? [];
  const taskState = (k: TaskKind) => {
    const d = plan.find((p) => p.kind === k);
    if (!d) return null;
    const failed = view?.run?.errors.find((e) => e.task === k);
    if (failed)
      return { label: "Couldn't finish", tone: "out", why: failed.message };
    if (d.action === "reuse") return { label: "Reused", tone: "kept" };
    if (d.action === "preserve")
      return { label: "Kept as you asked", tone: "kept" };
    if (view?.revision.summary.includes(`${TASK_LABEL[k]} added.`) && !running)
      return { label: "Added", tone: "new" };
    if (
      running &&
      (grouped.get(k)?.filter((e) => e.applicability === "active").length ??
        0) === 0
    )
      return { label: "Searching", tone: "run" };
    return {
      label: d.changedDependencies.length ? "Refreshed" : "Searched",
      tone: "new",
    };
  };

  const replay =
    view?.evidence.some((e) => e.provenance.mode === "replay") ||
    health?.mode === "replay";

  // Read the result out once the run that dictation started has finished.
  useEffect(() => {
    const target = speakNext.current;
    if (!view || !target) return;
    if (view.investigation.id !== target.id || view.revision.number !== target.rev) return; // not the revision we asked for
    const st = view.run?.status;
    if (st === "running" || st === "queued") return;
    speakNext.current = null;
    void speakSmart(spokenSummary(view, voiceLang, { replay: !!replay }), voiceLang, serverVoiceOut);
  }, [view, voiceLang, replay, serverVoiceOut]);
  useEffect(() => () => stopSpeaking(), []);

  // Leaving the tab ends the call and closes the mic; Escape ends the call.
  const micStops = useRef<(escape: boolean) => void>(() => {});
  micStops.current = (escape) => {
    if (realtime.view) return realtime.stop();
    if (escape) return;
    wanted.current = null;
    browserVoice.cancel();
    recorder.cancel();
  };
  useEffect(() => {
    const hide = () => { if (document.hidden) micStops.current(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") micStops.current(true); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("keydown", escape);
    };
  }, []);

  const micDisabled = !micOk || busy || (useServer && recorder.transcribing);
  const micControl = (
    <button
      type="button"
      ref={micRef}
      className={`mic mic-icon${voice.listening ? " is-live" : ""}`}
      onClick={toggleMic}
      disabled={micDisabled}
      aria-pressed={voice.listening}
      aria-label={voice.listening || voice.pending ? "Stop listening" : "Start speaking"}
    >
      <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden>
        <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
        <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      {useServer && <i className="meter" aria-hidden />}
    </button>
  );
  const voiceOptions = (
    <>
      <span
        className={`ai-badge ai-${serverFailed || !caps ? "off" : caps.transcribe === "off" && caps.speak === "off" ? "off" : "on"}`}
        title={
          serverFailed
            ? "Cloud speech failed; using browser speech and rules"
            : caps
              ? `Speech and understanding: ${caps.label}`
              : "Checking AI…"
        }
      >
        {serverFailed || !caps
          ? "Offline mode"
          : caps.transcribe === "off" && caps.speak === "off"
            ? "Offline mode"
            : `AI · ${caps.label}`}
      </span>
      <div className="seg" role="group" aria-label="Speech language">
        {VOICE_LANGS.map((l) => (
          <button
            key={l.code}
            type="button"
            className={voiceLang === l.code ? "is-on" : ""}
            aria-pressed={voiceLang === l.code}
            title={l.hint}
            onClick={() => pickLang(l.code)}
          >
            {l.label}
          </button>
        ))}
      </div>
      <label className="chk">
        <input
          type="checkbox"
          checked={autoSend}
          onChange={(e) => {
            setAutoSend(e.target.checked);
            savePref("scout.autoSend", e.target.checked);
          }}
        />
        Send when I stop
      </label>
      {synthesisSupported() && (
        <label className="chk">
          <input
            type="checkbox"
            checked={readAloud}
            onChange={(e) => {
              setReadAloud(e.target.checked);
              savePref("scout.readAloud", e.target.checked);
              if (!e.target.checked) stopSpeaking();
            }}
          />
          Read results aloud
        </label>
      )}
    </>
  );

  const researchMode = health && (
    <span className={`mode mode-${health.mode}`} title={`${health.provider} · ${health.store}`}>
      {health.mode === "live"
        ? "Live research"
        : `Replay${health.provider.includes("synthetic") ? ": sample data" : health.provider.includes("captured") ? ": recorded live data" : ""}`}
    </span>
  );

  const hasRail = !!view || list.length > 0;

  const runState = view?.run?.status;
  const talkRun = !!view && !viewing && view.revision.number === 1 && fromTalk.current?.id === view.investigation.id;
  const searching = !inCall && !trouble && ((busy && (!view || retrying)) || (talkRun && running));
  const partly = !inCall && !trouble && !busy && !notice && talkRun && (runState === "partial" || runState === "failed") && view.run?.id !== seenRun;
  const covered = searching || partly || !!trouble; // one of those screens stands in for the thread; a notice brings the thread back
  const fresh = !view && !opening;
  const headerToggle = hasRail && !(phone && fresh && !trouble); // the phone talk screen has "Past searches" instead
  const chat = fresh && keyboard && !covered;
  const tries = !view && !opening && !busy && (
    <div className="voice-tries" role="group" aria-label="Example investigations">
      {SPOKEN_TRIES.map((q) => (
        <button key={q.label} type="button" disabled={voice.listening} onClick={() => {
          if (q.sample) setCapture(DEMO.capture);
          setText(q.text);
          askRef.current?.focus({ preventScroll: true });
        }}>{q.label}</button>
      ))}
    </div>
  );

  // The ask box: under Scout before a research, and a card in the side column beside one.
  const askForm = (
          <form
            hidden={inCall || covered || (!view && !keyboard)}
            className={`ask ${view ? "rp-card rp-ask" : "is-dock"} ${busy ? "is-busy" : ""}`}
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {listening && (
              <p className="ask-live" role="status">
                <i aria-hidden /> Scout is listening. Bolte rahiye.
              </p>
            )}
            <div className="sr-only" aria-live="polite">
              {voice.listening ? "Listening" : useServer && recorder.transcribing ? "Understanding" : ""}
            </div>
            {view && !micOk && (
              <p className="voice-note" role="status">
                This browser can't record audio. You can still type here, or dictate with Wispr Flow.
              </p>
            )}
            {voice.error && (
              <p className="voice-note voice-note-error" role="alert">
                {voice.error}
              </p>
            )}
            {view && <h2 className="rp-card-title">{viewing ? "Start a new research" : "Change this research"}</h2>}
            {tries}
            <div className="ask-shell">
              <label htmlFor="ask" className="sr-only">
                {view && !viewing ? "Change this investigation" : "What caught your attention?"}
              </label>
              <textarea
                id="ask"
                ref={askRef}
                rows={1}
                value={text}
                placeholder={
                  voice.listening
                    ? "Listening…"
                    : view && !viewing
                      ? "Say it or type it: only under ₹500, Indian brands only…"
                      : "Describe your research idea…"
                }
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    void submit();
                  }
                }}
              />
              <div className="ask-row">
                {micControl}
                {view && (
                  <button
                    type="button"
                    className="opts-toggle text-link"
                    aria-expanded={optsOpen}
                    onClick={() => setOptsOpen((o) => !o)}
                  >
                    {optsOpen ? "Fewer options" : `${VOICE_LANGS.find((l) => l.code === voiceLang)?.label ?? ""} · Options`}
                  </button>
                )}
                <button
                  className={view ? "btn btn-quiet rp-send" : "ask-send"}
                  disabled={busy || opening || !text.trim()}
                  aria-label={view ? undefined : "Investigate"}
                >
                  {view ? (busy ? "Working" : !viewing ? "Update" : "Investigate")
                    : <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5" /></svg>}
                </button>
              </div>
              {view && optsOpen && <div className="voice-opts">{voiceOptions}</div>}
            </div>
            {!view && (
              <details className="ask-more">
                <summary>Voice options</summary>
                <div className="voice-opts">{voiceOptions}</div>
                <p className="ask-hint">
                  Press <kbd>/</kbd> to focus this box, then hold your Wispr Flow key and speak. <kbd>⌘</kbd>{" "}
                  <kbd>Enter</kbd> sends.
                </p>
              </details>
            )}
            {!view && !capture && (
              <details className="ask-more">
                <summary>Add a link or a picture</summary>
                <div className="tray" aria-label="Show Scout what you saw">
                  <div className="tray-link">
                    <label htmlFor="link">Paste a link</label>
                    <div>
                      <input
                        id="link"
                        inputMode="url"
                        placeholder="instagram.com/reel/… or an Amazon page"
                        value={linkDraft}
                        onChange={(e) => setLinkDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addLink();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-quiet"
                        disabled={!linkDraft.trim()}
                        onClick={() => addLink()}
                      >
                        Add
                      </button>
                    </div>
                  </div>
                  <div className="tray-shot">
                    <span>Or a screenshot</span>
                    <div>
                      <button type="button" className="btn btn-quiet" onClick={() => void shootScreen()}>
                        Snap a screen
                      </button>
                      <label className="text-link">
                        Choose image
                        <input
                          type="file"
                          accept="image/*"
                          hidden
                          onChange={(e) => {
                            const f = imageFrom(e.target.files);
                            if (f) setShot(f, "Uploaded screenshot");
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                    <small>Paste with ⌘V or choose an image above. It stays in this browser.</small>
                  </div>
                </div>
              </details>
            )}
            {view && !viewing && !running && (
              <ul className="suggest rp-suggest" aria-label="Try saying">
                {(view.investigation.activeRevision > 1 ? [...DEMO.next, DEMO.undo] : DEMO.next).map((s) => (
                  <li key={s}>
                    <button type="button" onClick={() => setText(s)}>
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>
  );

  return (
    <div className={`ws${inCall ? " is-voice-session" : ""}`}>
      <a className="skip" href="#main">Skip to content</a>
      <header ref={topRef} className="ws-top workspace-header">
        {headerToggle && !phone && <RailToggle open={rail.open} toggle={rail.toggle} buttonRef={rail.toggleRef} />}
        {phone && chat ? (
          <div className="chat-bar">
            <button type="button" aria-label="Back" onClick={closeChat}>‹</button>
            <span aria-hidden="true">{t("Type to Scout", "Scout को लिखिए")}</span>
          </div>
        ) : <AppBrand className="ws-brand" />}
        {headerToggle && phone && <RailToggle open={rail.open} toggle={rail.toggle} buttonRef={rail.toggleRef} />}
        <div className="ws-actions">
          {phone && !view && !chat && researchMode}
          {view && <details className="research-export account-menu">
            <summary>Export</summary>
            <div className="account-menu-panel">
              <button type="button" className="account-text-action" disabled={running} onClick={() => void doExport(health?.googleDocs ? "google_docs" : "markdown")}>
                {health?.googleDocs ? "Send brief to Google Docs" : "Make the brief"}
              </button>
              <button type="button" className="account-text-action" disabled={running} onClick={() => void doExport("obsidian")}>
                Download Obsidian vault
              </button>
            </div>
          </details>}
          {account}
        </div>
      </header>

      {!inCall && <WorkspaceNav page="research" research={research ?? lastResearch()} talk={fresh || covered} onTalk={() => startCall()} />}

      <div className={!inCall && hasRail && rail.open ? "ws-body has-rail" : "ws-body"}>
        {healthErr && (
          <div className="banner banner-error" role="alert">
            {healthErr}
          </div>
        )}
        {rail.drawer && <div className="rail-scrim" aria-hidden="true" onClick={rail.close} />}
        {hasRail && <aside id="ws-rail" className="rail" hidden={!rail.open} aria-label="Investigations and history">
          <button
            className="rail-new"
            disabled={opening}
            onClick={() => {
              rail.close();
              setView(null);
              setViewing(null);
              setSelected(null);
              setText("");
              setKeyboard(false);
              setNotice(null);
              setTrouble(null);
              wanted.current = null;
            }}
          >
            New investigation
          </button>
          {list.length > 0 && (
            <nav className="rail-list" aria-label="Your investigations">
              {list.map((i) => (
                <button
                  key={i.id}
                  disabled={opening}
                  className={`rail-item ${i.id === id ? "is-on" : ""}`}
                  onClick={() => {
                    rail.close();
                    setTrouble(null);
                    void refresh(i.id).then(() => setViewing(null));
                  }}
                >
                  {i.title}
                </button>
              ))}
            </nav>
          )}
          {view && (
            <section className="history" aria-label="Revision history">
              <h2>History</h2>
              <ol>
                {[...view.revisions].reverse().map((r) => {
                  const active = r.number === view.investigation.activeRevision;
                  const shown = r.number === view.revision.number;
                  return (
                    <li
                      key={r.number}
                      className={`hist ${active ? "is-active" : ""} ${shown ? "is-shown" : ""}`}
                    >
                      <button
                        onClick={() => {
                          rail.close();
                          setTrouble(null);
                          void openRevision(r.number);
                        }}
                        aria-current={shown ? "true" : undefined}
                      >
                        <span className="hist-node" aria-hidden />
                        <span className="hist-body">
                          <b>
                            Revision {r.number}
                            {active ? <em>current</em> : null}
                          </b>
                          {r.summary.slice(0, 3).map((s) => (
                            <span key={s}>{s}</span>
                          ))}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
        </aside>}

        <main className={`desk ${fresh || covered ? "is-fresh" : "has-thread"}`} id="main" tabIndex={-1}>
          {remembered.length > 0 && (
            <p className="memory-toast" role="status">
              <b>Scout yaad rakhega</b> {remembered.join(" · ")}
            </p>
          )}
          {realtime.view && <CallStage call={realtime.view} lang={lang} levelRef={orbRef} sourceMode={researchMode} onEnd={realtime.stop}
            found={view && <FoundSoFar view={view} lang={lang} />} />}
          <div className="desk-scroll" hidden={inCall}>
          {searching && <Searching lang={lang} asked={asked} view={retrying ? null : view} note={notice?.text} sourceMode={view && researchMode}
            onStop={view?.run && running ? () => void api.cancel(view.run!.id).then(() => refresh(view.investigation.id)).catch((e: Error) => setNotice({ tone: "error", text: e.message })) : undefined} />}
          {partly && <TalkProblem lang={lang} icon="warn" title={t("Some of it did not load", "कुछ चीज़ें नहीं मिलीं")} body={partlyFound(view, lang)} sourceMode={researchMode}
            primary={{ label: t("Search again", "फिर से खोजिए"), onClick: () => { setRetrying(true); void runAsk(fromTalk.current!.request, true, fromTalk.current!.lang, asked).finally(() => setRetrying(false)); } }}
            secondary={{ label: t("See what was found", "जो मिला वह देखिए"), onClick: () => setSeenRun(view.run?.id) }} />}
          {trouble && <TalkProblem lang={lang} icon={trouble.kind === "mic" ? "mic" : "warn"}
            title={trouble.kind === "mic" ? t("Scout cannot hear you", "Scout आपको सुन नहीं पा रही") : t("The call did not go through", "कॉल नहीं लग पाई")}
            body={trouble.kind === "mic" && !/No microphone/.test(trouble.text ?? "")
              ? t("Allow the microphone in your browser, or type instead.", "ब्राउज़र में माइक की अनुमति दीजिए, या लिखकर बताइए।")
              : trouble.text ?? ""}
            primary={{ label: trouble.kind === "mic" ? t("Try the mic again", "माइक फिर आज़माइए") : t("Try again", "फिर कोशिश कीजिए"), onClick: () => startCall() }}
            secondary={view
              ? { label: t("Back to findings", "नतीजों पर वापस"), onClick: () => setTrouble(null) }
              : { label: t("Type instead", "लिखकर बताइए"), onClick: typeInstead }} />}
          <div className="desk-thread" hidden={covered}>
          {opening && <p role="status">Opening investigation…</p>}
          {capture && (
            <section className="context" aria-label="What you were looking at">
              {capture.image ? (
                <a
                  className="context-shot"
                  href={capture.image}
                  target="_blank"
                  rel="noreferrer"
                  title="Open the screenshot"
                >
                  <img src={capture.image} alt="Your screenshot" width={56} height={56} />
                </a>
              ) : (
                <div className="context-thumb" aria-hidden>
                  <span className="num">
                    {fmtTime(capture.playbackSeconds)}
                  </span>
                </div>
              )}
              <div className="context-body">
                <b>{capture.title ?? "What you saw"}</b>
                {capture.source === "sample" ? (
                  <span>
                    {capture.selectedText} · {host(capture.url)}
                  </span>
                ) : (
                  <input
                    className="context-note"
                    value={capture.selectedText ?? ""}
                    maxLength={4000}
                    placeholder={
                      capture.image
                        ? "What's on it? A line of copy, a brand, a price (in any language)"
                        : "A line you noticed (optional)"
                    }
                    onChange={(e) =>
                      setCapture({
                        ...capture,
                        id: undefined,
                        selectedText: e.target.value,
                      })
                    }
                    aria-label="What's on the screenshot or page"
                  />
                )}
                {capture.source !== "sample" && (
                  <span className="context-meta">
                    {capture.url ? host(capture.url) : "No link yet"}
                    {capture.image
                      ? " · the picture stays in this browser"
                      : ""}
                  </span>
                )}
              </div>
              {capture.playbackSeconds !== undefined && (
                <label className="context-interval">
                  <span>Moment</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(15, Math.ceil(capture.playbackSeconds + 5))}
                    step={0.5}
                    value={capture.playbackSeconds}
                    onChange={(e) =>
                      setCapture({
                        ...capture,
                        id: undefined,
                        playbackSeconds: Number(e.target.value),
                        interval: [
                          Math.max(0, Number(e.target.value) - 2),
                          Number(e.target.value) + 1,
                        ],
                      })
                    }
                    aria-label="Adjust the moment you're referring to, in seconds"
                  />
                  <span className="num">
                    {fmtTime(capture.playbackSeconds)}
                  </span>
                </label>
              )}
              <button
                className="context-x"
                onClick={() => {
                  if (capture.image) URL.revokeObjectURL(capture.image);
                  setCapture(null);
                }}
                aria-label="Remove captured context"
              >
                ×
              </button>
            </section>
          )}


          {notice && (
            <div
              className={`banner banner-${notice.tone}`}
              role={notice.tone === "error" ? "alert" : "status"}
            >
              <p>{notice.text}</p>
              {notice.storyboardHref && (
                <a className="btn btn-primary" href={notice.storyboardHref}>Make this reel</a>
              )}
              {notice.options?.length ? (
                <div className="banner-options">
                  {notice.options.map((o) => (
                    <button
                      key={o}
                      className="btn btn-quiet"
                      onClick={() => void submit(answerWith(text, o))}
                    >
                      {o}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          )}

          {moveCard && <MoveCard report={moveCard.report} move={moveCard.move} reelHref={moveCard.reelHref} onClose={() => setMoveCard(null)} cardRef={moveCardRef} />}

          {viewing && view && (
            <div className="banner banner-info" role="status">
              <p>
                You're looking at revision {viewing}. Your current work is still
                revision {view.investigation.activeRevision}.
              </p>
              <div className="banner-options">
                <button
                  className="btn btn-primary"
                  onClick={() => void bringBack(viewing)}
                  disabled={busy}
                >
                  Bring back revision {viewing}
                </button>
                <button
                  className="btn btn-quiet"
                  onClick={() =>
                    void openRevision(view.investigation.activeRevision)
                  }
                >
                  Back to current
                </button>
              </div>
            </div>
          )}

          {fresh && !inCall && !covered && (
            <ResearchVoiceStage
              lang={lang} typing={keyboard}
              status={tapToStart ? t("Tap Scout to start talking.", "बात शुरू करने के लिए Scout को टैप करें।")
                : !caps ? t("Checking microphone support…", "माइक देखा जा रहा है…")
                  : callOk || micOk ? "" : t("Voice input is unavailable in this browser.", "इस ब्राउज़र में आवाज़ नहीं चलेगी।")}
              error={voice.error} available={!!caps && (callOk || micOk)} busy={busy} language={voiceLang} onLanguage={pickLang}
              onStart={() => startCall()} onCaptureTalk={typeof navigator.mediaDevices?.getDisplayMedia === "function" ? () => void captureAndTalk() : undefined}
              sourceMode={phone && !keyboard ? undefined : researchMode}
              past={phone && list.length > 0 ? { open: rail.open, toggle: rail.toggle, ref: rail.toggleRef } : undefined}
              aside={!phone && <TalkAside lang={lang} latest={list[0]?.id} />}
              onKeyboard={keyboard ? closeChat : typeInstead}
              dropping={dropping}
              onDragOver={(e) => { e.preventDefault(); setDropping(true); }}
              onDragLeave={() => setDropping(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDropping(false);
                const file = imageFrom(e.dataTransfer.files);
                if (file) setShot(file, "Dropped screenshot");
                else {
                  const link = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
                  if (link) addLink(link);
                }
                handleKeyboard();
              }}
            />
          )}

          {view && (
            <div className="rp">
              <header className="rp-head research-heading">
                <h1>{view.investigation.title}</h1>
                <p className="research-meta"><span>Revision {view.revision.number}</span>{researchMode}</p>
              </header>
              <aside className="rp-side" aria-label="Next step and what Scout searched">
                {research && !running && !viewing && (
                  <ResearchNext view={view} href={workflowHref("/app/storyboard", research)} cardRef={nextRef}
                    onCreate={() => askForReel(research.id)}
                    onAskAgain={typeInstead} />
                )}
                {askForm}
                <section className="rp-card rp-searched heard" aria-label="What I understood">
                  <h2 className="rp-card-title">What Scout searched</h2>
                  <dl>
                    {heard && heard.id === view.investigation.id && heard.rev === view.revision.number && (
                      <div>
                        <dt>You said</dt>
                        <dd className="heard-said">“{heard.text}”</dd>
                      </div>
                    )}
                    <div>
                      <dt>Searched for</dt>
                      <dd>
                        <ul className="scope-chips rp-chips" aria-label="What I am searching for">
                          {scopeChips(view.revision.scope).map((c) => <li key={c}>{c}</li>)}
                        </ul>
                      </dd>
                    </div>
                    {view.revision.number > 1 && (
                      <div>
                        <dt>This revision</dt>
                        <dd className="diff" aria-label="What changed in this revision">
                          {view.revision.summary.map((s) => (
                            <span key={s} className={/retained|kept|Restored/i.test(s) ? "is-kept" : /refresh|will run/i.test(s) ? "is-run" : ""}>{s}</span>
                          ))}
                        </dd>
                      </div>
                    )}
                    {view.run && (
                      <div>
                        <dt>Receipt</dt>
                        <dd className="receipt-line num" aria-label="Run receipt">
                          <span>{running ? "Searching" : view.run.status === "partial" ? "Partly finished" : view.run.status === "failed" ? "Couldn't finish" : "Done"}</span>
                          <span>{view.run.stats.externalCalls}{view.run.stats.maxCalls ? ` of ${view.run.stats.maxCalls}` : ""} searches</span>
                          {view.run.stats.cacheHits > 0 && <span>{view.run.stats.cacheHits} from cache</span>}
                          <span>{view.run.stats.reusedEvidence} reused</span>
                          <span>${(view.run.stats.costMicroUsd / 1e6).toFixed(4)} spent</span>
                          {view.run.status !== "running" && <span>{(view.run.stats.durationMs / 1000).toFixed(1)} s</span>}
                          <span>{view.run.mode === "live" ? "live" : "replay"} · {health?.provider ?? ""}</span>
                        </dd>
                      </div>
                    )}
                  </dl>
                </section>
              </aside>
              <div className="rp-main">
              {view.insights.length > 0 && (
                <section
                  className="insights"
                  aria-label="What the evidence suggests"
                >
                  {view.insights.map((i) => (
                    <article
                      key={i.text}
                      className={`insight insight-${i.claimType}`}
                    >
                      <p>{i.text}</p>
                      <button
                        className="insight-basis"
                        onClick={() => {
                          play("flip", 0.7);
                          setSelected(view.evidence.find((e) => e.id === i.basis[0]) ?? null);
                        }}
                        aria-label={`Show the ${i.basis.length} sources behind this`}
                      >
                        {i.claimType === "hypothesis" ? "Hypothesis" : "Inferred"}
                        {" · "}
                        {i.basis.length} source{i.basis.length === 1 ? "" : "s"}
                      </button>
                    </article>
                  ))}
                </section>
              )}

              <ResearchFindings
                key={view.investigation.id}
                kinds={COLUMNS.filter((k) => plan.some((p) => p.kind === k) || (grouped.get(k)?.length ?? 0) > 0)}
                grouped={grouped}
                stateOf={taskState}
                revision={view.revision.number}
                running={running}
                selectedId={selected?.id}
                onSelect={(e) => { play("flip", 0.7); setSelected(e); }}
              />
              {replay && (
                <p className="fine">
                  Replay mode: these findings come from recorded data
                  {health?.provider.includes("synthetic")
                    ? " with invented brands"
                    : ""}
                  , not a live search. Same engine, same rules.
                </p>
              )}
              </div>
            </div>
          )}
          </div>
          </div>
          {!view && askForm}
        </main>

        <aside
          ref={inspectorRef}
          className={`inspector ${selected || showOut ? "is-open" : ""}`}
          aria-label="Details"
        >
          {showOut && exported ? (
            <div className="out">
              <header>
                <h2>
                  {exported.format === "obsidian"
                    ? "Obsidian vault"
                    : "Creative brief"}
                </h2>
                <button
                  className="x"
                  onClick={() => setShowOut(false)}
                  aria-label="Close"
                >
                  ×
                </button>
              </header>
              {exported.fallbackFrom && (
                <p className="banner banner-info">
                  {exported.reason} Here's the brief as Markdown instead.
                </p>
              )}
              {exported.url && (
                <a
                  className="btn btn-primary"
                  href={exported.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open in Google Docs
                </a>
              )}
              {exported.format === "obsidian" ? (
                <>
                  <p>
                    Downloaded Scout-Vault.zip with {exported.files.length}{" "}
                    files. Unzip it into your vault.
                  </p>
                  <ul className="files">
                    {exported.files.map((f) => (
                      <li key={f.path}>{f.path.replace("Scout-Vault/", "")}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <>
                  <button
                    className="btn btn-quiet"
                    onClick={() =>
                      download(
                        "scout-brief.md",
                        new Blob([exported.files[0]!.content], {
                          type: "text/markdown",
                        }),
                      )
                    }
                  >
                    Download brief.md
                  </button>
                  <div className="brief">
                    <Markdown source={exported.files[0]?.content ?? ""} />
                  </div>
                </>
              )}
            </div>
          ) : selected ? (
            <div className="insp">
              <header>
                <span
                  className={`badge badge-${APPLICABILITY[selected.applicability].tone}`}
                >
                  {APPLICABILITY[selected.applicability].label}
                </span>
                <button
                  className="x"
                  onClick={() => setSelected(null)}
                  aria-label="Close"
                >
                  ×
                </button>
              </header>
              <h2>{selected.title}</h2>
              {selected.snippet && (
                <p className="insp-snip">{selected.snippet}</p>
              )}
              {selected.note && <p className="card-note">{selected.note}</p>}
              <dl>
                <dt>Kind</dt>
                <dd>{CLAIM[selected.claimType]}</dd>
                {selected.attributes.brand && (
                  <>
                    <dt>Brand</dt>
                    <dd>
                      {selected.attributes.brand}
                      {selected.attributes.brandOrigin &&
                      selected.attributes.brandOrigin !== "unknown"
                        ? `, ${selected.attributes.brandOrigin}`
                        : ""}
                    </dd>
                  </>
                )}
                {selected.attributes.priceInr && (
                  <>
                    <dt>Price</dt>
                    <dd className="num">
                      ₹{selected.attributes.priceInr.toLocaleString("en-IN")}
                    </dd>
                  </>
                )}
                {selected.attributes.matchedTopics?.length ? (
                  <>
                    <dt>Mentions</dt>
                    <dd>{selected.attributes.matchedTopics.join(", ")}</dd>
                  </>
                ) : null}
                {selected.attributes.variants ? (
                  <>
                    <dt>Variants</dt>
                    <dd>
                      The same creative runs as {selected.attributes.variants}{" "}
                      ads from this advertiser; shown once.
                    </dd>
                  </>
                ) : null}
                <dt>Source</dt>
                <dd className="insp-src">
                  {(({ mark, name, where }) => (
                    <><SourceMark of={mark} />{name}{where ? ` · ${where}` : ""}</>
                  ))(findingSource(selected))}
                </dd>
                <dt>Found by</dt>
                <dd>
                  {selected.provenance.provider} using{" "}
                  {selected.provenance.endpoint}
                </dd>
                <dt>Retrieved</dt>
                <dd className="num">
                  {new Date(selected.provenance.retrievedAt).toLocaleString(
                    "en-IN",
                  )}
                </dd>
                <dt>Mode</dt>
                <dd>
                  {selected.provenance.mode === "live"
                    ? "Live search"
                    : "Recorded replay"}
                </dd>
              </dl>
              <a
                className="btn btn-quiet"
                href={selected.url}
                target="_blank"
                rel="noreferrer"
              >
                Open the source
              </a>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
