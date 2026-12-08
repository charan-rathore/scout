import { useEffect, useRef, useState } from "react";
import { campaignStorageKey, channelCode, channels, clearCampaignInStore, fulfill, fulfillInStore, makeCampaign, readCampaign, recordInquiry, recordInquiryInStore, restoreCampaign, startCampaignInStore, sourceLabels, summarize, taggedMessage, type Campaign, type CampaignStore, type Channel, type Inquiry, type Model } from "../lib/campaign-outcomes";
import { offerShareLink } from "../lib/price-offer";
import { copyLink } from "../lib/share";

const money = (paise: number) => "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function resolveStore(scope: string): CampaignStore | undefined {
  try {
    const key = campaignStorageKey(scope);
    localStorage.getItem(key);
    return localStorage;
  } catch {
    return undefined;
  }
}
/** Owner-typed records kept on this device only (localStorage, scoped by workspace): no customer identifiers, webhooks or analytics SDK. */
export function CampaignOutcome({ approved, snapshot, now, scope }: { approved: boolean; snapshot?: Omit<Campaign, "code">; now: number; scope: string }) {
  const storeRef = useRef<CampaignStore | undefined>(undefined);
  if (storeRef.current === undefined) storeRef.current = resolveStore(scope);
  const initial = (() => {
    const store = storeRef.current;
    if (!store) return undefined;
    try { return readCampaign(store, scope, Date.now()); } catch { return undefined; }
  })();
  const [campaign, setCampaign] = useState<Campaign | undefined>(() => initial?.campaign);
  const [rows, setRows] = useState<Inquiry[]>(() => initial?.rows ?? []);
  const [ref, setRef] = useState("");
  const [code, setCode] = useState("");
  const [earlier, setEarlier] = useState<Channel | "">("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [model, setModel] = useState<Model>("last");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const key = campaignStorageKey(scope);
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== key) return;
      const next = e.key === null ? undefined : restoreCampaign(e.newValue, Date.now(), scope);
      setCampaign(next?.campaign);
      setRows(next?.rows ?? []);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [scope]);
  function clearAll() {
    try { if (storeRef.current) clearCampaignInStore(storeRef.current, scope); } catch { /* ignore */ }
    setCampaign(undefined); setRows([]); setNotice("");
  }
  function start() {
    if (!approved || !snapshot || Date.now() >= snapshot.shareUntil || campaign) return;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    const store = storeRef.current;
    if (store) {
      try {
        const res = startCampaignInStore(store, scope, snapshot, id, Date.now());
        setCampaign(res.state.campaign); setRows(res.state.rows);
        setNotice(res.existed ? "Loaded the active campaign already started in another tab." : "");
        return;
      } catch { /* fall back to tab-local state when storage writes fail */ }
    }
    setCampaign(makeCampaign(snapshot, id)); setNotice("");
  }
  if (!campaign) return <section className="offer-campaign" aria-label="Campaign measurement">
    <h2>Know what happened next</h2>
    <p>Give each channel a reference code. Record replies and actual fulfilled orders, not estimated sales.</p>
    <button type="button" className="btn btn-quiet" disabled={!approved || !snapshot} onClick={start}>Start measurable campaign</button>
  </section>;
  const c = campaign;
  const m = summarize(c, rows, model);
  const share = approved && !!snapshot && snapshot.message === c.message && snapshot.price === c.price && snapshot.contribution === c.contribution && snapshot.stock === c.stock && snapshot.expires === c.expires && snapshot.shareUntil === c.shareUntil && now < c.shareUntil;
  function add() {
    const ts = Date.now();
    const store = storeRef.current;
    if (store) {
      try {
        const next = recordInquiryInStore(store, scope, ref, code, earlier || undefined, ts);
        setCampaign(next.campaign); setRows(next.rows); setRef(""); setCode(""); setEarlier(""); setNotice("");
        return;
      } catch (e) {
        if (!readCampaign(store, scope, ts)) { setCampaign(undefined); setRows([]); }
        setNotice(e instanceof Error ? e.message : "Could not record inquiry.");
        return;
      }
    }
    if (ts >= c.expires) { setNotice("Offer expired."); return; }
    try { setRows(recordInquiry(c, rows, ref, code, earlier || undefined, ts)); setRef(""); setCode(""); setEarlier(""); setNotice(""); }
    catch (e) { setNotice(e instanceof Error ? e.message : "Could not record inquiry."); }
  }
  function sold(row: Inquiry) {
    const ts = Date.now();
    const qty = Number(quantities[row.ref] ?? "1");
    const store = storeRef.current;
    if (store) {
      try {
        const next = fulfillInStore(store, scope, row.ref, qty, ts);
        setCampaign(next.campaign); setRows(next.rows); setNotice("");
        return;
      } catch (e) {
        if (!readCampaign(store, scope, ts)) { setCampaign(undefined); setRows([]); }
        else { const latest = readCampaign(store, scope, ts); if (latest) { setCampaign(latest.campaign); setRows(latest.rows); } }
        setNotice(e instanceof Error ? e.message : "Could not record order.");
        return;
      }
    }
    try { setRows(fulfill(c, rows, row.ref, qty, ts)); setNotice(""); }
    catch (e) { setNotice(e instanceof Error ? e.message : "Could not record order."); }
  }
  return <section className="offer-campaign" aria-label="Campaign measurement">
    <h2>Your campaign · {c.code}</h2>
    <p>Manual owner records, saved on this device only so a week-long offer survives reloads (cleared a week after it ends). No automatic reply tracking or delivery confirmation.</p>
    <p>{money(c.price)} per unit · {c.stock} campaign units</p>
    {!share && <p role="status">Sharing paused: offer changed, approval removed or comparison expired. Existing records still refer to the original offer.</p>}
    <div className="offer-codes">
      {channels.map(ch => <div key={ch}>
        <strong>{sourceLabels[ch]}</strong><code>{channelCode(c, ch)}</code>
        {share && (ch === "whatsapp" ? <a className="btn btn-quiet" href={offerShareLink(taggedMessage(c, ch))} target="_blank" rel="noreferrer">Open tagged WhatsApp</a> :
          <button type="button" className="btn btn-quiet" onClick={() => void copyLink(taggedMessage(c, ch)).then(ok => setNotice(ok ? "Copied. Paste in your chosen channel." : "Copy failed; copy the reference shown above manually."))}>Copy tagged message</button>)}
      </div>)}
    </div>
    <h3>Record an actual customer inquiry</h3>
    <p>Use an anonymous receipt/reference, not a name or phone number. A blank campaign code remains unknown; record an earlier channel only if the customer tells you.</p>
    <form className="offer-record" onSubmit={e => { e.preventDefault(); add(); }}>
      <label className="offer-field">Anonymous reference<input value={ref} maxLength={24} onChange={e => setRef(e.target.value)} required /></label>
      <label className="offer-field">Code from customer (optional)<input value={code} maxLength={30} onChange={e => setCode(e.target.value)} /></label>
      <label className="offer-field">Earlier source (customer-reported)<select aria-label="Earlier source (customer-reported)" value={earlier} onChange={e => setEarlier(e.target.value as Channel | "")}><option value="">Not known</option>{channels.map(ch => <option key={ch} value={ch}>{sourceLabels[ch]}</option>)}</select></label>
      <button className="btn btn-primary" disabled={now >= c.expires}>Record inquiry</button>
    </form>
    {rows.map(row => <div className="offer-record-row" key={row.ref}>
      <span>{row.ref} · {row.earlier ? sourceLabels[row.earlier] + " → " : ""}{sourceLabels[row.codeSource]}</span>
      {row.fulfilledUnits !== undefined ? <strong>Fulfilled · {row.fulfilledUnits} units</strong> : <>
        <label className="offer-field">Units fulfilled<input type="number" min="1" step="1" max={c.stock - m.units} value={quantities[row.ref] ?? "1"} onChange={e => setQuantities(old => ({ ...old, [row.ref]: e.target.value }))} /></label>
        <button type="button" className="btn btn-quiet" disabled={m.units >= c.stock} onClick={() => sold(row)}>Confirm fulfilled order</button>
      </>}
    </div>)}
    <div className="offer-outcomes" aria-live="polite">
      <div><strong>{m.inquiries}</strong><span>Recorded inquiries</span></div>
      <div><strong>{m.orders}</strong><span>Fulfilled orders</span></div>
      <div><strong>{money(m.revenue)}</strong><span>Recorded revenue</span></div>
      <div><strong>{money(m.contribution)}</strong><span>Contribution before fixed / campaign costs</span></div>
    </div>
    <label className="offer-field">Revenue credit model<select aria-label="Revenue credit model" value={model} onChange={e => setModel(e.target.value as Model)}><option value="last">Last recorded source</option><option value="first">First recorded source</option><option value="linear">Equal credit per recorded touch</option></select></label>
    <dl className="offer-credit">{([...channels, "unknown"] as const).map(ch => <div key={ch}><dt>{sourceLabels[ch]}</dt><dd><span>{money(m.credit[ch])}</span> <small>· {m.funnel[ch].inquiries} {m.funnel[ch].inquiries === 1 ? "inquiry" : "inquiries"} → {m.funnel[ch].orders} {m.funnel[ch].orders === 1 ? "order" : "orders"}</small></dd></div>)}</dl>
    {m.mostlyUnattributed && <p role="status">Most recorded revenue came without a code. Ask customers to quote the Ref line from the message, or this report will mostly say "Unknown".</p>}
    <p>Source codes can be forwarded. Earlier touches are self-reported. This allocates recorded revenue, not incremental sales or verified advertising exposure. Stock is a campaign cap, not live inventory.</p>
    {notice && <p role="status">{notice}</p>}
    <button type="button" className="btn btn-quiet" onClick={() => { if (window.confirm("Delete this campaign and its records from this device?")) clearAll(); }}>Delete campaign records</button>
  </section>;
}
