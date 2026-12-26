import { useEffect, useState, type ReactNode } from "react";
import { inDemo } from "./AccountGate";
import { WorkflowShell } from "./WorkflowShell";
import { currentWorkspace } from "../lib/accounts";
import { project } from "../lib/api";
import { CampaignOutcome } from "./CampaignOutcome";
import { buildOffer, emptyOffer, offerShareLink, paise, type OfferInput } from "../lib/price-offer";
import { useVoiceInput } from "../lib/voice";
import { usePhone } from "../lib/phone";
import "../styles/offer.css";

export function OfferPage() {
  const scope = currentWorkspace()?.projectId ?? project();
  const [input, setInput] = useState<OfferInput>(emptyOffer);
  const [lang, setLang] = useState<"hi-IN" | "en-IN">(currentWorkspace()?.language ?? "hi-IN");
  const [approved, setApproved] = useState("");
  const [now, setNow] = useState(Date.now);
  const voice = useVoiceInput({ lang, onInterim: text => update("product", text), onFinal: text => update("product", text) });
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  function update<K extends keyof OfferInput>(key: K, value: OfferInput[K]) {
    setInput(prev => ({ ...prev, [key]: value })); setApproved("");
  }
  const result = buildOffer(input, now, lang);
  const ready = "message" in result && result.message !== undefined ? result : undefined;
  const approvalKey = JSON.stringify({ input, lang, message: ready?.message });
  const share = ready && approved === approvalKey && !inDemo() && !voice.listening;
  const field = (key: Exclude<keyof OfferInput, "samePack">, label: string, type = "text", maxLength = 100) =>
    <label className="offer-field">{label}<input type={type} maxLength={maxLength} value={input[key]} onChange={e => update(key, e.target.value)} /></label>;
  const phone = usePhone();
  const fact = (key: "product" | "price" | "cost" | "stock", label: string, note?: ReactNode, more?: ReactNode) => (
    <div className={`offer-fact offer-${key}`}>
      <label id={`offer-${key}-label`} htmlFor={`offer-${key}`}>{label}</label>
      <span className="offer-value">{(key === "price" || key === "cost") && <b aria-hidden="true">₹</b>}
        {key === "product" && !phone
          ? <textarea id="offer-product" rows={2} maxLength={100} placeholder="Product, brand and pack size" value={input.product} onChange={e => update("product", e.target.value.replace(/[\r\n]+/g, " "))} />
          : <input id={`offer-${key}`} maxLength={100} inputMode={key === "product" ? "text" : "decimal"} placeholder={key === "product" ? "Product, brand and pack size" : "0"} value={input[key]} onChange={e => update(key, e.target.value)} />}</span>
      <button type="button" className="offer-edit" aria-describedby={`offer-${key}-label`} onClick={() => document.getElementById(`offer-${key}`)?.focus()}>Edit</button>
      {note && <small>{note}</small>}
      {more}
    </div>
  );
  return <WorkflowShell page="offer" title="Price and stock">
    <div className="offer-main">
      {!phone && <div className="page-head"><h1>Price and stock</h1></div>}
      <div className="offer-grid">
        <section aria-label="Offer details">
          <h2>What arrived today?</h2>
          <div className="offer-say">
            {voice.supported && (
              <button type="button" className={voice.listening ? "offer-mic is-on" : "offer-mic"} aria-pressed={voice.listening} aria-label={voice.listening ? "Stop listening" : "Say the product name"} onClick={() => voice.listening ? voice.stop() : voice.start()}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
                  <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                  <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            )}
            <p role="status">{voice.listening ? "Listening…" : voice.supported ? "Tap and say what arrived" : "Type what arrived"}</p>
            {voice.error && <p role="alert">{voice.error}</p>}
          </div>
          <div className="offer-facts">
            {fact("product", "Product, brand and pack size")}
            {fact("price", "Selling price (₹)")}
            {fact("cost", "Your total variable cost per unit (₹)", ready && `You keep ₹${(ready.contribution / 100).toFixed(2)} a unit, before fixed costs`)}
            {fact("stock", "Available units", undefined,
              <label className="offer-until">Offer ends (your device time)<input type="datetime-local" value={input.until} onChange={e => update("until", e.target.value)} /></label>)}
          </div>
          <details>
            <summary>Compare an item price (optional)</summary>
            {field("comparisonPrice", "Other shop/app item price (₹)")}
            {field("comparisonSource", "Source name")}
            {field("comparisonArea", "Area where checked")}
            {field("checkedAt", "When you checked (your device time)", "datetime-local")}
            <label className="offer-check"><input type="checkbox" checked={input.samePack} onChange={e => update("samePack", e.target.checked)} /> I checked the identical brand, pack, location and item-price basis.</label>
            <p>Scout does not fetch or independently verify this price. Comparisons older than 24 hours are omitted.</p>
          </details>
        </section>
        <section aria-label="Message preview">
          <header>
            <h2>Your WhatsApp message</h2>
            <div className="offer-lang" role="group" aria-label="Language">
              {(["hi-IN", "en-IN"] as const).map(l => (
                <button key={l} type="button" lang={l === "hi-IN" ? "hi" : undefined} aria-pressed={lang === l} onClick={() => { setLang(l); setApproved(""); }}>{l === "hi-IN" ? "हिन्दी" : "English"}</button>
              ))}
            </div>
          </header>
          {ready ? <>
            <div className="offer-message">{ready.message}</div>
            <p>{ready.savings !== null ? `Owner-checked item price gap: ₹${(ready.savings / 100).toFixed(2)}` : "No verified-by-owner lower-price comparison included."}</p>
          </> : <p role="status">{result.error}</p>}
          <p>You choose who gets it. Scout does not send or hold stock. This draft is not saved; optional manual campaign records below also last only in this tab.</p>
          {ready && <label className="offer-check"><input type="checkbox" checked={approved === approvalKey} disabled={inDemo() || voice.listening} onChange={e => setApproved(e.target.checked ? approvalKey : "")} /> I confirm the stock, price and terms, and will share only with customers who opted in.</label>}
          <div className="pin-action">
            {share ? <a className="btn btn-primary" href={offerShareLink(ready.message)} target="_blank" rel="noreferrer">Open WhatsApp</a> : <button className="btn btn-primary" disabled>Open WhatsApp</button>}
          </div>
        </section>
      </div>
      {!inDemo() && <CampaignOutcome key={scope} scope={scope} approved={!!share} now={now} snapshot={ready ? { message: ready.message, price: paise(input.price)!, contribution: ready.contribution, stock: Number(input.stock), expires: ready.until, shareUntil: Math.min(ready.until, ready.checkedUntil ?? ready.until) } : undefined} />}
    </div>
  </WorkflowShell>;
}
