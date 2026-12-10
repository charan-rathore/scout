import { useEffect, useState } from "react";
import { onFirstGesture } from "../lib/sound";
import { chirp } from "../lib/feel";
import { HeroDemo } from "./HeroDemo";
import { Bird } from "./Bird";
import { CameraStory } from "./CameraStory";
import { StoryMobile } from "./StoryMobile";
import { Architecture } from "./Architecture";
import "../styles/voice-first.css";
import "../styles/landing-v4.css";
import "../styles/landing-v5.css";
import { BlockPrint } from "./BlockPrint";
import { BusinessCalls } from "./BusinessCalls";
import { Contrast } from "./Contrast";
import { Faq } from "./Faq";
import { GitHubMark, MadeFor, Roadmap, Sayings, Team, WhoFor } from "./Sections";
import { Stack } from "./Stack";
import { businessCallsShown } from "../lib/features";

export function Mark({ size = 34 }: { size?: number }) {
  return <Bird size={size} />;
}


const SECTIONS: Array<[string, string]> = [
  ["story", "How it works"],
  ["under-the-hood", "Under the hood"],
  ["impact", "Who it's for"],
  ["roadmap", "Roadmap"],
  ["team", "Team"],
];

/** Which section is under the middle of the screen, for the segmented control. */
function useActiveSection() {
  const [active, setActive] = useState("");
  useEffect(() => {
    const on = () => {
      const mid = innerHeight * 0.45;
      let cur = "";
      for (const [id] of SECTIONS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top < mid) cur = id;
      }
      setActive(cur);
    };
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  return active;
}

export function Landing() {
  const active = useActiveSection();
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
    const el = document.querySelector(".story-pin");
    const onScroll = () => setScrolled(scrollY > 24);
    addEventListener("scroll", onScroll, { passive: true });
    if (!el) return () => removeEventListener("scroll", onScroll);
    const io = new IntersectionObserver(([e]) => setOnStage(!!e && e.intersectionRatio > 0.5), { threshold: [0, 0.5, 1] });
    io.observe(el);
    return () => {
      io.disconnect();
      removeEventListener("scroll", onScroll);
    };
  }, [narrow]);
  return (
    <div className="landing">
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
        <section className="band move move-primary" id="this-week" aria-labelledby="move-h">
          <header className="move-head">
            <h1 id="move-h">
              <span>Is hafte dukaan mein kya chalega?</span>
              <em>Scout batayega, aapki dukaan ke liye.</em>
            </h1>
            <p className="sec-lede">
              Scout reads your Google reviews, the shops on your street and the festivals ahead, then tells you in your language what to
              put in front of customers this week, and makes the reel for it.
            </p>
          </header>
        </section>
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
        <Roadmap />
        <Team />
        <Architecture />
        <Faq />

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
          <nav className="foot-col" aria-labelledby="foot-product">
            <h2 id="foot-product">Product</h2>
            <a href="#story">How it works</a>
            {businessCallsShown && <a href="#business-calls">Business calls</a>}
            <a href="#impact">Who it's for</a>
            <a href="#under-the-hood">Under the hood</a>
            <a href="#roadmap">Roadmap</a>
          </nav>
          <nav className="foot-col" aria-labelledby="foot-company">
            <h2 id="foot-company">Company</h2>
            <a href="#team">Team</a>
            <a href="#faq">Questions</a>
            <a href="https://github.com/charan-rathore/scout">
              <GitHubMark /> Source
            </a>
          </nav>
          <nav className="foot-col" aria-labelledby="foot-resources">
            <h2 id="foot-resources">Resources</h2>
            <a href="/feed">Scout feed</a>
            <a href="/doubts">Free buyer-doubts prompt</a>
            <a href="/app/sign-in?demo=1">See the demo</a>
            <a href="/app/sign-in">Sign in</a>
          </nav>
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
