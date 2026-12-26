import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bird } from "../landing/Bird";
import { linksFromText } from "../lib/onboarding-intent";
import { speakSmart, stopSpeaking, useVoiceInput } from "../lib/voice";
import { chirp } from "../lib/feel";
import { bindSpaceHold } from "../lib/space-shortcut";
import { lookUpShop, ReadingShop, SayBubble, ShopMatch, type ShopFound } from "./SetupParts";
import { quickReply } from "../lib/turn-taking";
import { LiveMap } from "../landing/LiveMap";
import "../styles/voice-first.css";

type Language = "hi-IN" | "en-IN";
type Step = "shop" | "confirm";
type CreateInput = { name: string; sourceLink: string; language: Language; goal: string };
const prompts = {
  "hi-IN": { title: "आपकी दुकान कौन सी है?", shop: "अपनी दुकान का नाम और इलाका बताइए।", confirm: "क्या यह आपकी दुकान है?", yes: "हाँ, यही दुकान है" },
  "en-IN": { title: "Which shop is yours?", shop: "Tell me your shop’s name and area.", confirm: "Is this your shop?", yes: "Yes, this is my shop" },
} as const;

export function VoiceWelcome({ controls, onCreate }: {
  controls: ReactNode; onCreate: (input: CreateInput, requestId: string) => Promise<void>;
}) {
  const [lang, setLang] = useState<Language>("hi-IN");
  const [step, setStep] = useState<Step>("shop");
  const [draft, setDraft] = useState("");
  const [maps, setMaps] = useState("");
  const [shop, setShop] = useState<ShopFound>();
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState("");
  const [error, setError] = useState("");
  const [talking, setTalking] = useState(false);
  const request = useRef<{ key: string; id: string }>(undefined);
  const pending = useRef(false);
  const p = prompts[lang];
  const voice = useVoiceInput({ lang, onInterim: setDraft, onFinal: (text, isFinal) => {
    setDraft(text);
    if (!isFinal) return; // interim-only speech is editable, never an automatic action
    const instant = quickReply(text, lang);
    if (step === "shop" && instant) {
      // "Namaste" or "aap kya kar sakte ho?" is not a shop name: answer it, then ask for the shop again.
      setDraft("");
      say(`${instant} ${p.shop}`);
      return;
    }
    if (step === "shop") void submit(text, true);
    else if (/^(yes|yes this is my shop|haan|han|हाँ|हां|जी|हाँ यही दुकान है|हां यही दुकान है)[.!।]?$/i.test(text.trim())) void confirm();
    else if (/^(no|not my shop|nahi|नहीं|नही)[.!।]?$/i.test(text.trim())) retryShop();
  } });
  useEffect(() => () => stopSpeaking(), []);
  function say(text: string) {
    setTalking(true);
    void speakSmart(text, lang, false, () => setTalking(false));
  }
  function activate(from?: Element, hold = false) {
    if (busy) return;
    if (voice.listening) { voice.stop(); return; }
    stopSpeaking();
    setTalking(false);
    setError("");
    if (from) chirp(from);
    if (voice.supported) voice.start({ hold });
    else document.getElementById("welcome-answer")?.focus();
  }
  // The same keys as the workspace: hold Space to talk (finishes on release), tap Space to start or stop.
  const spaceHandlers = useRef({ onHoldStart: () => {}, onHoldEnd: () => {}, onTap: (_now: number) => {} });
  spaceHandlers.current = {
    onHoldStart: () => { if (!voice.listening) activate(undefined, true); },
    onHoldEnd: () => { if (voice.listening || voice.pending) voice.stop(); },
    onTap: () => activate(),
  };
  useEffect(() => bindSpaceHold(spaceHandlers), []);
  async function submit(text = draft, fromVoice = false) {
    if (pending.current || (!fromVoice && voice.listening)) return;
    const answer = text.trim();
    if (!answer) return;
    setError("");
    if (step !== "shop" || answer.length < 3) return;
    pending.current = true; setBusy(true); setSearching(answer);
    try {
      const found = await lookUpShop(answer);
      setShop(found); setStep("confirm"); setDraft("");
      say(found.title + ". " + p.confirm);
    } catch (e) { setError(e instanceof Error ? e.message : "Scout couldn’t find your shop. Try again."); }
    finally { pending.current = false; setBusy(false); setSearching(""); }
  }
  function retryShop() { setStep("shop"); setShop(undefined); setDraft(""); setError(""); say(p.shop); }
  async function create(input: CreateInput) {
    const key = JSON.stringify(input);
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    pending.current = true; setBusy(true); setError("");
    try { await onCreate(input, request.current.id); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not create the workspace."); }
    finally { pending.current = false; setBusy(false); }
  }
  const goal = "Find the next profitable growth action for this shop.";
  async function confirm() {
    if (pending.current || !shop) return;
    await create({ name: shop.title.slice(0, 100), sourceLink: shop.mapsUrl, language: lang, goal });
  }
  /** A pasted Maps link is the listing itself: no lookup. Share text around the link is fine. */
  function send() {
    const link = maps.trim() ? linksFromText(maps).maps : undefined;
    if (maps.trim() && !link) { setError("That isn’t a Google Maps link. Check it, or leave it empty."); return; }
    if (!link) { void submit(); return; }
    if (pending.current) return;
    const sourceLink = link.includes("://") ? link : `https://${link}`;
    void create({ name: draft.trim().slice(0, 100) || "My business", sourceLink, language: lang, goal });
  }
  if (busy && !searching) return <div className="account-screen shop-setup">
    <header className="creative-header"><a href="/" className="creative-brand" aria-label="Scout home"><Bird size={28} />Scout</a>{controls}</header>
    <main className="shop-main"><ReadingShop name={shop?.title ?? draft.trim()} from="maps" /></main>
  </div>;
  return <div className="account-screen shop-setup voice-welcome">
    <header className="creative-header"><a href="/" className="creative-brand" aria-label="Scout home"><Bird size={28} />Scout</a>{controls}</header>
    <main className="shop-main" aria-labelledby="welcome-title">
      <div className="shop-panel">
      <SayBubble look={voice.listening ? "scan" : undefined} listening={voice.listening}>{step === "shop" ? p.shop : p.confirm}</SayBubble>
      <h1 id="welcome-title">{p.title}</h1>
      <div className="welcome-lang" role="group" aria-label="Conversation language">
        {(["hi-IN", "en-IN"] as const).map(l => <button type="button" key={l} aria-pressed={lang === l} disabled={busy || voice.listening} onClick={() => { stopSpeaking(); setTalking(false); setLang(l); }}>{l === "hi-IN" ? "हिन्दी" : "English"}</button>)}
      </div>
      {step === "confirm" && shop ? <div className="shop-actions">
        <ShopMatch shop={shop} />
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void confirm()}>{p.yes}</button>
        <button type="button" className="text-link" disabled={busy} onClick={retryShop}>Not my shop</button>
        {voice.supported && <button type="button" className="text-link" disabled={busy} aria-pressed={voice.listening} onClick={() => activate()}>{voice.listening ? "Stop listening" : "Say yes or no"}</button>}
        {draft && <p role="status">{draft}</p>}
      </div> : <form className="account-form" onSubmit={e => { e.preventDefault(); send(); }}>
        <label className="creative-field">Shop name and area
          <input id="welcome-answer" value={draft} maxLength={500} disabled={busy} onChange={e => setDraft(e.target.value)} placeholder="Masala & Co., Indiranagar" />
        </label>
        <div className="onb-say">
          {voice.supported ? <button type="button" className={voice.listening ? "onb-mic is-on" : "onb-mic"} aria-pressed={voice.listening} disabled={busy} onClick={(e) => activate(e.currentTarget)}>
            <span className="onb-mic-dot" aria-hidden="true" />{voice.listening ? "Listening… tap to stop" : "Or say it to Scout"}
          </button> : <span className="shop-why">Type it, or dictate with Wispr Flow.</span>}
          <button className="text-link" type="button" disabled={busy || voice.listening} onClick={() => say(p.shop)}>Hear the question</button>
        </div>
        <label className="creative-field"><span>Google Maps link <small>(optional)</small></span>
          <input value={maps} inputMode="url" maxLength={500} disabled={busy} onChange={e => setMaps(e.target.value)} placeholder="maps.app.goo.gl/…" />
        </label>
        <p className="shop-why">Brings your real reviews.</p>
        <div className="shop-actions"><button className="btn btn-primary" disabled={busy || voice.listening || (!draft.trim() && !maps.trim())}>{busy ? "Finding your shop…" : "Let Scout read it"}</button></div>
      </form>}
      <p className="welcome-status" role="status">{busy ? "Finding your business…" : voice.listening ? "Listening…" : talking ? "Scout is speaking…" : ""}</p>
      {step === "shop" && searching && <LiveMap query={searching} step="Finding your shop on Google Maps" />}
      {step === "confirm" && shop && <LiveMap query={shop.title} found={{ title: shop.title, address: shop.address }} />}
      {(error || voice.error) && <p className="creative-error" role="alert">{error || voice.error}</p>}
      <a className="welcome-manual" href={"/app/account" + location.search}>Other business, agency or manual setup</a>
      </div>
    </main>
  </div>;
}
