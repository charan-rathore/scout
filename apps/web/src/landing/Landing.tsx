import { useEffect, useState } from "react";
import { Hero } from "./Hero";
import { CameraStory } from "./CameraStory";
import { Metrics } from "./Metrics";
import { LiveBoard } from "./LiveBoard";
import { AskBox } from "./AskBox";
import { SoundToggle } from "./SoundToggle";
import { Contrast } from "./Contrast";
import { Faq } from "./Faq";



function Mark() {
  return (
    <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden>
      <rect width="32" height="32" rx="10" fill="var(--ink)" />
      <path d="M9 21c4-1 6-5 9-8s5-3 6-2" fill="none" stroke="var(--paper)" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="9" cy="21" r="3.2" fill="var(--haldi)" />
    </svg>
  );
}

export function Landing() {
  const [onStage, setOnStage] = useState(false);
  useEffect(() => {
    const el = document.querySelector(".story-pin");
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOnStage(!!e && e.intersectionRatio > 0.5), { threshold: [0, 0.5, 1] });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div className="landing">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className={`nav ${onStage ? "is-dark" : ""}`}>
        <a href="/" className="brand" aria-label="Scout home">
          <Mark />
          <span>Scout</span>
        </a>
        <nav aria-label="Sections" className="nav-links">
          <a href="#story">How it works</a>
          <a href="#receipts">Receipts</a>
          <a href="#faq">Questions</a>
          <a href="/app/profile">Business profile</a>
        </nav>
        <SoundToggle />
        <a className="btn btn-primary" href="/app?demo=sunscreen">
          Try Scout
        </a>
      </header>

      <main id="main">
        <Hero />
        <Metrics />

        <div id="story">
          <CameraStory />
        </div>

        <LiveBoard />

        <Contrast />

        <section className="band receipts" id="receipts" aria-labelledby="receipts-h">
          <div className="band-head">
            <h2 id="receipts-h">Your curiosity, with receipts.</h2>
            <p>What you can control stays in your hands. Everything else is visible. Scout shows its work the way an accountant would.</p>
          </div>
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
              <li>
                <h3>You set the budget</h3>
                <p>A cap on searches and spend per question. Scout stops at the line and tells you what it couldn't finish.</p>
              </li>
              <li>
                <h3>You see what changed</h3>
                <p>Every revision lists what was kept, refreshed, added or set aside, and why: “₹1,890 is above your ₹1,500 cap.”</p>
              </li>
              <li>
                <h3>You choose what leaves</h3>
                <p>Nothing is sent anywhere until you press Make the brief. Your brief and vault are plain files you own.</p>
              </li>
              <li>
                <h3>Unknown stays unknown</h3>
                <p>If a price or a brand's origin can't be verified, the card says “needs a check”. Scout doesn't guess.</p>
              </li>
            </ul>
          </div>
        </section>

        <Faq />

        <section className="closing" aria-labelledby="closing-h">
          <h2 id="closing-h">Noticed something today?</h2>
          <p>Say it. Scout will bring back the receipts.</p>
          <AskBox compact />
        </section>
      </main>

      <footer className="foot">
        <span>Made for Build for Bharat, the Scaler × Wispr Flow hackathon.</span>
        <a className="foot-gh" href="https://github.com/charan-rathore/scout" aria-label="Scout on GitHub">
          <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden fill="currentColor">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
          </svg>
        </a>
      </footer>
    </div>
  );
}
