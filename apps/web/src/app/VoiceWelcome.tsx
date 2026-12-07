import { useEffect, useRef, useState, type ReactNode } from "react";
import type { StreetReport } from "@scout/contracts";
import { Bird } from "../landing/Bird";
import { api } from "../lib/api";
import { isMapsLink, roleFromSpeech } from "../lib/onboarding-intent";
import { speakSmart, stopSpeaking, useVoiceInput } from "../lib/voice";
import "../styles/voice-first.css";

type Language = "hi-IN" | "en-IN";
type Step = "role" | "shop" | "confirm";
type CreateInput = { name: string; sourceLink: string; language: Language; goal: string };
const prompts = {
  "hi-IN": { role: "नमस्ते! क्या यह आपकी अपनी दुकान है, या आप किसी और के लिए काम करते हैं?", shop: "अपनी दुकान का नाम और इलाका बताइए।", confirm: "क्या यह आपकी दुकान है?", mic: "स्काउट से बात करें", next: "आगे", yes: "हाँ, यही दुकान है" },
  "en-IN": { role: "Hello! Is this your own shop, or do you work for another business?", shop: "Tell me your shop’s name and area.", confirm: "Is this your shop?", mic: "Talk to Scout", next: "Continue", yes: "Yes, this is my shop" },
} as const;

export function VoiceWelcome({ controls, knownBusiness, onCreate }: {
  controls: ReactNode; knownBusiness: boolean; onCreate: (input: CreateInput, requestId: string) => Promise<void>;
}) {
  const [lang, setLang] = useState<Language>("hi-IN");
  const [step, setStep] = useState<Step>(knownBusiness ? "shop" : "role");
  const [draft, setDraft] = useState("");
  const [report, setReport] = useState<Pick<StreetReport, "mode" | "shop">>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [talking, setTalking] = useState(false);
  const request = useRef<{ key: string; id: string }>(undefined);
  const pending = useRef(false);
  const lookup = useRef<AbortController>(undefined);
  useEffect(() => () => lookup.current?.abort(), []);
  const p = prompts[lang];
  const voice = useVoiceInput({ lang, onInterim: setDraft, onFinal: setDraft });
  useEffect(() => () => stopSpeaking(), []);
  function say(text: string) {
    setTalking(true);
    void speakSmart(text, lang, false, () => setTalking(false));
  }
  function activate() {
    if (busy) return;
    if (voice.listening) { voice.stop(); return; }
    stopSpeaking();
    setTalking(false);
    setError("");
    if (voice.supported) voice.start();
    else document.getElementById("welcome-answer")?.focus();
  }
  async function submit() {
    if (pending.current || voice.listening) return;
    const answer = draft.trim();
    if (!answer) return;
    setError("");
    if (step === "role") {
      const role = roleFromSpeech(answer);
      if (role === "agency" || role === "freelancer") {
        location.assign("/app/account/" + role + location.search);
        return;
      }
      if (role !== "business" && !/^(yes|haan|han|हाँ|हां|जी)$/i.test(answer)) {
        setError(lang === "hi-IN" ? "अपनी दुकान है या किसी और के लिए काम करते हैं?" : "Is it your own shop, or another business?");
        return;
      }
      setStep("shop"); setDraft(""); say(p.shop); return;
    }
    if (step !== "shop" || answer.length < 3) return;
    pending.current = true; setBusy(true);
    try {
      const controller = new AbortController();
      lookup.current = controller;
      const timer = window.setTimeout(() => controller.abort(), 12_000);
      let found: Pick<StreetReport, "mode" | "shop">;
      try { found = await api.shopLookup(answer, controller.signal); }
      finally { window.clearTimeout(timer); }
      if (controller.signal.aborted) return;
      if (found.mode !== "live") {
        setError("This server returned replay data, not a real shop. Use the demo or enter a link in manual setup.");
        return;
      }
      if (!found.shop.mapsUrl || !isMapsLink(found.shop.mapsUrl)) {
        setError("Scout couldn’t verify a Maps listing. Try the shop name and area again, or use manual setup.");
        return;
      }
      setReport(found); setStep("confirm"); setDraft("");
      say(found.shop.title + ". " + p.confirm);
    } catch (e) { setError(e instanceof Error && e.name === "AbortError" ? "The lookup took too long. Try again or use manual setup." : e instanceof Error ? e.message : "Scout couldn’t find your shop. Try again."); }
    finally { pending.current = false; setBusy(false); }
  }
  async function confirm() {
    if (pending.current || !report || report.mode !== "live" || !report.shop.mapsUrl || !isMapsLink(report.shop.mapsUrl)) return;
    const input = { name: report.shop.title.slice(0, 100), sourceLink: report.shop.mapsUrl, language: lang, goal: "Find the next profitable growth action for this shop." };
    const key = JSON.stringify(input);
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    pending.current = true; setBusy(true); setError("");
    try { await onCreate(input, request.current.id); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not create the workspace."); }
    finally { pending.current = false; setBusy(false); }
  }
  return <div className="account-screen voice-welcome">
    <header className="creative-header"><a href="/" className="creative-brand" aria-label="Scout home"><Bird size={32} /></a>{controls}</header>
    <main className="welcome-main" aria-labelledby="welcome-title">
      <div className="welcome-lang" role="group" aria-label="Conversation language">
        {(["hi-IN", "en-IN"] as const).map(l => <button type="button" key={l} className="btn btn-quiet" aria-pressed={lang === l} disabled={busy || voice.listening} onClick={() => { stopSpeaking(); setTalking(false); setLang(l); }}>{l === "hi-IN" ? "हिन्दी" : "English"}</button>)}
      </div>
      <Bird size={148} tile={false} look={busy ? "scan" : voice.listening ? "left" : talking ? "right" : undefined} title="Scout" />
      <p className="welcome-status" role="status">{busy ? step === "confirm" ? "Setting up your workspace…" : "Finding your business…" : voice.listening ? "Listening…" : talking ? "Scout is speaking…" : "Scout"}</p>
      <h1 id="welcome-title">{p[step]}</h1>
      {step === "confirm" && report ? <div className="welcome-match">
        <strong>{report.shop.title}</strong><p>{report.shop.address ?? "Check the listing before continuing."}</p>
        <a href={report.shop.mapsUrl} target="_blank" rel="noreferrer">Check Google Maps</a>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void confirm()}>{p.yes}</button>
        <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => { setStep("shop"); setReport(undefined); setError(""); say(p.shop); }}>Not my shop</button>
      </div> : <>
        <button type="button" className="btn btn-primary welcome-mic" disabled={busy} aria-pressed={voice.listening} onClick={activate} onKeyDown={e => { if (e.key === " " && e.repeat) e.preventDefault(); }}>
          {voice.listening ? "Stop listening" : voice.supported ? p.mic : "Type or use Wispr Flow"}
        </button>
        <p className="welcome-hint">{voice.supported ? "Tap or press Enter to speak. Check what Scout heard before continuing." : "Use your keyboard or Wispr Flow’s dictation shortcut."}</p>
        <form className="welcome-form" onSubmit={e => { e.preventDefault(); void submit(); }}>
          <label htmlFor="welcome-answer" className="sr-only">Your answer</label>
          <input id="welcome-answer" value={draft} maxLength={500} disabled={busy} onChange={e => setDraft(e.target.value)} placeholder={step === "role" ? "Meri apni dukaan hai" : "Shop name, area, city"} />
          <button className="btn btn-quiet" disabled={busy || voice.listening || !draft.trim()}>{p.next}</button>
        </form>
        <button className="btn btn-quiet" type="button" disabled={busy || voice.listening} onClick={() => say(p[step])}>Hear the question</button>
      </>}
      {(error || voice.error) && <p className="creative-error" role="alert">{error || voice.error}</p>}
      <a className="welcome-manual" href={"/app/account" + location.search}>Use manual setup instead</a>
    </main>
  </div>;
}
