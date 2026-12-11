import { useEffect, useState } from "react";
import { onFirstGesture } from "../lib/sound";
import { chirp } from "../lib/feel";
import { HeroDemo } from "./HeroDemo";
import { WeeklyMove } from "./WeeklyMove";
import { Bird } from "./Bird";
import { CameraStory } from "./CameraStory";
import { StoryMobile } from "./StoryMobile";
import "../styles/voice-first.css";
import "../styles/landing-v4.css";
import "../styles/landing-v5.css";
import "../styles/landing-hero.css";
import { BlockPrint } from "./BlockPrint";
import { BusinessCalls } from "./BusinessCalls";
import { Contrast } from "./Contrast";
import { GitHubMark, MadeFor, Sayings, WhoFor } from "./Sections";
import { Stack } from "./Stack";
import { businessCallsShown } from "../lib/features";

export function Mark({ size = 34 }: { size?: number }) {
  return <Bird size={size} />;
}


const SECTIONS: Array<[string, string]> = [
  ["story", "How it works"],
  ["impact", "Who it's for"],
  ["/how", "Inside Scout"],
];

/** Which section is under the middle of the screen, for the segmented control. An observer, never a layout read per scroll. */
function useActiveSection() {
  const [active, setActive] = useState("");
  useEffect(() => {
    const ids = SECTIONS.map(([id]) => id).filter((id) => !id.startsWith("/"));
    const els = ids.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: "-45% 0px -54% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return active;
}

/** Marks each top-level block that is off screen, so its looping CSS animations pause (see [data-offscreen]). */
function usePauseOffscreen() {
  useEffect(() => {
    const blocks = [...document.querySelectorAll("#main > *, .landing > .foot")];
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) e.target.toggleAttribute("data-offscreen", !e.isIntersecting);
      },
      { rootMargin: "120px 0px" },
    );
    blocks.forEach((b) => io.observe(b));
    return () => io.disconnect();
  }, []);
}

export function Landing() {
  const active = useActiveSection();
  usePauseOffscreen();
  useEffect(() => onFirstGesture(() => chirp()), []);
  const [onStage, setOnStage] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [narrow, setNarrow] = useState(() => typeof matchMedia === "function" && matchMedia("(max-width: 760px)").matches);
  useEffect(() => {
    const mq = matchMedia("(max-width: 760px)");
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  useEffect(() => {
    // Observers, not a scroll handler: reading scrollY while the story writes its camera forced a layout per event.
    const el = document.querySelector(".story-pin");
    const top = document.querySelector(".top-sentinel");
    const seen = new IntersectionObserver(([e]) => setScrolled(!!e && !e.isIntersecting));
    if (top) seen.observe(top);
    const io = new IntersectionObserver(([e]) => setOnStage(!!e && e.intersectionRatio > 0.5), { threshold: [0, 0.5, 1] });
    if (el) io.observe(el);
    return () => {
      io.disconnect();
      seen.disconnect();
    };
  }, [narrow]);
  return (
    <div className="landing">
      <div className="top-sentinel" aria-hidden="true" />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className={`nav ${onStage ? "is-dark" : ""} ${scrolled ? "is-scrolled" : ""}`}>
        <a href="/" className="brand" aria-label="Scout home" onPointerEnter={(e) => chirp(e.currentTarget)}>
          <Mark />
          <span>Scout</span>
        </a>
        <nav aria-label="Sections" className="nav-links">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={id.startsWith("/") ? id : `#${id}`} className={active === id ? "is-on" : ""} aria-current={active === id ? "true" : undefined}>
              {label}
            </a>
          ))}
        </nav>
        <div className="nav-end">
          {/* taste-allow banned:two-button-row: the nav pairs Sign in with the demo, as every product nav does */}
          <a className="btn btn-quiet nav-quiet" href="/app/sign-in?demo=1">
            See the demo
          </a>
          <a className="btn btn-primary" href="/app/sign-in">
            Sign in
          </a>
        </div>
      </header>

      <main id="main">
        <div className="hero-badge">
          <MadeFor compact />
        </div>
        {/* The free shop lookup is the hero: one field, a real answer, the reason to sign up. Never remove it. */}
        <WeeklyMove primary />
        <section className="demo-stage" aria-label="How Scout works, shown with an invented shop">
          <div className="hero-stage">
            <HeroDemo />
            <p className="hero-hint">Illustration with an invented shop. Pick a language, click a step, flip a card for its receipt.</p>
          </div>
          <ul className="hero-proof" aria-label="What makes Scout different">
            <li>
              <b>Your language</b> in the browser or on a phone call
            </li>
            <li>
              <b>Every claim sourced</b> no link, no claim
            </li>
            <li>
              <b>Change your mind</b> going back is free
            </li>
          </ul>
        </section>

        <Stack />

        <Sayings />

        <Contrast />

        <div id="story">
          {narrow ? <StoryMobile /> : <CameraStory />}
        </div>

        <section className="band receipts" id="receipts" aria-labelledby="receipts-h">
          <header className="sec-head">
            <h2 id="receipts-h">Your curiosity, with receipts.</h2>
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

        {businessCallsShown && <BusinessCalls />}

        <WhoFor />
        <a className="inside-link" href="/how">
          <span>Under the hood, roadmap, team and questions</span>
          <b>
            Inside Scout <span aria-hidden="true">→</span>
          </b>
        </a>

        <section className="closing" aria-labelledby="closing-h">
          <h2 id="closing-h">
            Your shop has a story.
            <em>Say it.</em>
          </h2>
          <p>Scout turns it into a reel, with the receipts.</p>
          <div className="hero-cta closing-cta">
            <a className="btn btn-primary btn-lg" href="/app/sign-in">
              Talk to Scout
            </a>
            <a className="text-link" href="/app/sign-in?demo=1">
              Try the research demo <span aria-hidden="true">→</span>
            </a>
          </div>
        </section>
      </main>

      <footer className="foot">
        <div className="foot-top">
          <div className="foot-l">
            <a href="/" className="brand" aria-label="Scout home">
              <Mark size={26} />
              <span>Scout</span>
            </a>
            <p>Turn what you notice into what you know.</p>
          </div>
          <details className="foot-more">
            <summary>
              Product, company and resources <span aria-hidden="true" className="foot-chev">⌄</span>
            </summary>
            <div className="foot-cols">
              <nav className="foot-col" aria-label="Product">
                <h2>Product</h2>
                <a href="#story">How it works</a>
                {businessCallsShown && <a href="#business-calls">Business calls</a>}
                <a href="#impact">Who it's for</a>
                <a href="/how#under-the-hood">Under the hood</a>
                <a href="/how#roadmap">Roadmap</a>
              </nav>
              <nav className="foot-col" aria-label="Company">
                <h2>Company</h2>
                <a href="/how#team">Team</a>
                <a href="/how#faq">Questions</a>
                <a href="https://github.com/charan-rathore/scout">
                  <GitHubMark /> Source
                </a>
              </nav>
              <nav className="foot-col" aria-label="Resources">
                <h2>Resources</h2>
                <a href="/feed">Scout feed</a>
                <a href="/doubts">Free buyer-doubts prompt</a>
                <a href="/app/sign-in?demo=1">See the demo</a>
                <a href="/app/sign-in">Sign in</a>
              </nav>
            </div>
          </details>
        </div>
        <div className="foot-base">
          <span>© 2026 Scout</span>
          <MadeFor compact />
        </div>
        <BlockPrint />
      </footer>
    </div>
  );
}
