import { useEffect, useState } from "react";
import { AppBrand, inDemo } from "./AccountGate";
import { currentWorkspace } from "../lib/accounts";
import { project } from "../lib/api";
import { CampaignOutcome } from "./CampaignOutcome";
import { buildOffer, emptyOffer, offerShareLink, paise, type OfferInput } from "../lib/price-offer";
import { useVoiceInput } from "../lib/voice";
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
  return <div className="account-screen">
    <header className="creative-header"><AppBrand /><a className="btn btn-quiet" href="/app">Back to Scout</a></header>
    <main className="offer-main">
      <h1>What arrived at your shop?</h1>
      <p>Make one pickup offer for customers who asked for it. Scout checks the numbers before you share.</p>
      <div className="offer-grid">
        <section aria-label="Offer details">
          <div className="offer-say">
            {voice.supported && (
              <button type="button" className={voice.listening ? "offer-mic is-on" : "offer-mic"} aria-pressed={voice.listening} aria-label={voice.listening ? "Stop listening" : "Say the product name"} onClick={() => voice.listening ? voice.stop() : voice.start()}>
                <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden>
                  <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                  <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            )}
            <p role="status">{voice.listening ? "Listening…" : voice.supported ? "Tap and say what arrived" : "Type what arrived"}</p>
            {voice.error && <p role="alert">{voice.error}</p>}
          </div>
          {field("product", "Product, brand and pack size")}
          {field("price", "Selling price (₹)")}
          {field("cost", "Your total variable cost per unit (₹)")}
          {field("stock", "Available units")}
          {field("until", "Offer ends (your device time)", "datetime-local")}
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
          <h2>WhatsApp message</h2>
          <label className="offer-field">Language<select aria-label="Language" value={lang} onChange={e => { setLang(e.target.value === "hi-IN" ? "hi-IN" : "en-IN"); setApproved(""); }}><option value="hi-IN">हिन्दी</option><option value="en-IN">English</option></select></label>
          {ready ? <>
            <p>Contribution per unit: ₹{(ready.contribution / 100).toFixed(2)} (before fixed costs)</p>
            {ready.savings !== null ? <p>Owner-checked item price gap: ₹{(ready.savings / 100).toFixed(2)}</p> : <p>No verified-by-owner lower-price comparison included.</p>}
            <div className="offer-message">{ready.message}</div>
            <label className="offer-check"><input type="checkbox" checked={approved === approvalKey} disabled={inDemo() || voice.listening} onChange={e => setApproved(e.target.checked ? approvalKey : "")} /> I confirm the stock, price and terms, and will share only with customers who opted in.</label>
            {share ? <a className="btn btn-primary" href={offerShareLink(ready.message)} target="_blank" rel="noreferrer">Open WhatsApp</a> : <button className="btn btn-primary" disabled>Open WhatsApp</button>}
          </> : <p role="status">{result.error}</p>}
          <p>Draft only. WhatsApp opens its chat picker; you choose the recipient and tap send. Scout does not send or reserve stock. This draft is not saved; optional manual campaign records below also last only in this tab.</p>
        </section>
      </div>
      {!inDemo() && <CampaignOutcome key={scope} scope={scope} approved={!!share} now={now} snapshot={ready ? { message: ready.message, price: paise(input.price)!, contribution: ready.contribution, stock: Number(input.stock), expires: ready.until, shareUntil: Math.min(ready.until, ready.checkedUntil ?? ready.until) } : undefined} />}
    </main>
  </div>;
}
