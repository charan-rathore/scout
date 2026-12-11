/** "Your curiosity, with receipts": how Scout shows its work. Lives on /how (Inside Scout), not on the seller's landing. */
export function Receipts() {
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
        <ul className="controls">
          {[
            ["You set the budget", "A cap on searches and spend per question. Scout stops at the line and tells you what it couldn't finish."],
            ["You see what changed", "Every revision lists what was kept, refreshed, added or set aside, and why: “₹1,890 is above your ₹1,500 cap.”"],
            ["You choose what leaves", "Nothing is sent anywhere until you press Make the brief. Your brief and vault are plain files you own."],
            ["Unknown stays unknown", "If a price or a brand's origin can't be verified, the card says “needs a check”. Scout doesn't guess."],
          ].map(([h, p]) => (
            <li key={h}>
              <h3>{h}</h3>
              <p>{p}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
