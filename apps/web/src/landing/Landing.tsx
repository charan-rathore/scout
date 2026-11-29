import { useEffect, useState } from "react";
import { ScrollRider } from "./ScrollRider";
import { Hero } from "./Hero";
import { CameraStory } from "./CameraStory";
import { Metrics } from "./Metrics";
import { LiveBoard } from "./LiveBoard";
import { AskBox } from "./AskBox";

const OLD_WAY = ["Screenshot the ad", "Copy the link", "Open the ad library", "Search Reddit", "Open ChatGPT", "Re-explain what you saw", "Paste five links", "Start again when the budget changes", "Rebuild the brief"];

const FAQ: Array<[string, string]> = [
  ["Is this live research or a demo?", "Both modes exist and Scout always tells you which one you're seeing. Live mode calls real ad-library, Reddit and marketplace sources through Treg. Replay mode uses recorded data and every card says so."],
  ["Will it post, message or spend anything on my behalf?", "No. Scout only reads public sources within the search budget you set. It writes to Google Docs only when you press the button."],
  ["Can I trust the findings?", "Every finding links to where it came from, with when it was retrieved. Scout separates what exists (an ad), what someone said (a post), what it counted, and what it suggests you test, and never presents an ad's existence as proof it works."],
  ["Do I need to write prompts in English?", "No. Speak or type the way you think: English, Hindi or Hinglish. If you're vague, Scout asks one short question instead of guessing."],
  ["What happens when I change my mind?", "Scout works out which research depends on what you changed, redoes only that, and keeps every earlier version. Going back costs nothing."],
];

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
        </nav>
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

        <section className="band contrast" aria-labelledby="contrast-h">
          <h2 id="contrast-h">Nine tabs, or one sentence.</h2>
          <div className="contrast-grid">
            <div className="old">
              <p className="contrast-label">Today, every time</p>
              <ul className="tabs">
                {OLD_WAY.map((s, i) => (
                  <li key={s} style={{ ["--i" as string]: i }}>
                    <i aria-hidden />
                    {s}
                  </li>
                ))}
              </ul>
            </div>
            <div className="new">
              <p className="contrast-label">With Scout</p>
              <p className="said">“Yeh opening interesting hai. Find similar ads, check if customers complain about white cast.”</p>
              <p className="then">Then, when the budget changes: “Only under ₹500. Keep the customer research.”</p>
            </div>
          </div>
        </section>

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
              <p className="receipt-q">“Every sunscreen under 500 leaves a white cast on me.”</p>
              <dl>
                <dt>Source</dt>
                <dd>reddit.com/r/IndianSkincareAddicts</dd>
                <dt>Found by</dt>
                <dd>Treg · Reddit search</dd>
                <dt>Retrieved</dt>
                <dd className="num">29 Nov 2026, 18:04</dd>
                <dt>Mode</dt>
                <dd>Live search</dd>
                <dt>Why it's here</dt>
                <dd>Mentions “white cast”, your angle</dd>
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
                <p>Every revision lists what was kept, refreshed, added or set aside, and why: “₹549 is above your ₹500 cap.”</p>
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

        <section className="band faq" id="faq" aria-labelledby="faq-h">
          <h2 id="faq-h">Fair questions.</h2>
          <div className="faq-list">
            {FAQ.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="closing" aria-labelledby="closing-h">
          <h2 id="closing-h">Noticed something today?</h2>
          <p>Say it. Scout will bring back the receipts.</p>
          <AskBox compact />
        </section>
      </main>

      <ScrollRider dark={onStage} />
      <footer className="foot">
        <span>Made for Build for Bharat, the Scaler × Wispr Flow hackathon.</span>
        <a href="https://github.com/charan-rathore/scout">Source on GitHub</a>
      </footer>
    </div>
  );
}
