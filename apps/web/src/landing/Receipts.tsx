/** "Your curiosity, with receipts": how Scout shows its work. Lives on /how (Inside Scout), not on the seller's landing. */
import { useEffect, useRef } from "react";

export function Receipts() {
  // Each card shows its promise once, as it comes into view: the meter stops at the cap, the stamp lands.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { el.classList.add("is-in"); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
        <section className="band receipts" id="receipts" aria-labelledby="receipts-h">
      <header className="sec-head">
        <h2 id="receipts-h">Your curiosity, <em className="accent">with receipts.</em></h2>
        <p className="sec-lede">What you can control stays in your hands. Everything else is visible. Scout shows its work the way an accountant would.</p>
      </header>
      <div className="receipt-row">
        <article className="receipt" aria-label="Example receipt for one finding">
          <header>
            <b>Finding</b>
            <span className="badge-k">Customer said</span>
          </header>
          <p className="receipt-q">“Colour ran in the first wash. Was it even hand block?”</p>
          <dl>
            <dt>Source</dt>
            <dd>Illustrative customer comment</dd>
            <dt>Found by</dt>
            <dd>Treg · Reddit search</dd>
            <dt>Retrieved</dt>
            <dd className="num">29 Nov 2026, 18:04</dd>
            <dt>Mode</dt>
            <dd>Fictional example</dd>
            <dt>Why it's here</dt>
            <dd>Doubts “hand block”, your angle</dd>
          </dl>
          <p className="receipt-foot">Sample receipt. Real ones link to the post.</p>
        </article>
        <ul className="controls" ref={list}>
          <li className="ctl ctl-budget">
            <div className="ctl-viz" aria-hidden="true">
              <div className="meter"><i className="meter-fill" /><i className="meter-cap" /></div>
              <p className="meter-k num"><span>6 of 8 searches</span><span>stopped at your cap</span></p>
            </div>
            <h3>You set the budget</h3>
            <p>A cap on searches and spend per question. Scout stops at the line and tells you what it couldn't finish.</p>
          </li>
          <li className="ctl ctl-diff">
            <div className="ctl-viz" aria-hidden="true">
              <span className="chip k-kept">kept 4</span><span className="chip k-new">+1 added</span><span className="chip k-ref">refreshed 2</span>
              <span className="chip k-off"><s>₹1,890</s> over ₹1,500</span>
            </div>
            <h3>You see what changed</h3>
            <p>Every revision lists what was kept, refreshed, added or set aside, and why: “₹1,890 is above your ₹1,500 cap.”</p>
          </li>
          <li className="ctl ctl-send">
            <div className="ctl-viz" aria-hidden="true">
              <span className="sw"><i /></span><span className="sw-k">Nothing sent yet</span>
              <span className="sw-btn">Make the brief</span>
            </div>
            <h3>You choose what leaves</h3>
            <p>Nothing is sent anywhere until you press Make the brief. Your brief and vault are plain files you own.</p>
          </li>
          <li className="ctl ctl-check">
            <div className="ctl-viz" aria-hidden="true">
              <span className="ctl-price">Brand origin: <b>?</b></span>
              <span className="stamp">needs a check</span>
            </div>
            <h3>Unknown stays unknown</h3>
            <p>If a price or a brand's origin can't be verified, the card says “needs a check”. Scout doesn't guess.</p>
          </li>
        </ul>
      </div>
    </section>
  );
}
