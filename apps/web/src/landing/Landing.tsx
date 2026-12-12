import { Fold } from "./Fold";
import { useEffect, useState } from "react";
import { onFirstGesture } from "../lib/sound";
import { chirp } from "../lib/feel";
import { HeroDemo } from "./HeroDemo";
import { WeeklyMove } from "./WeeklyMove";
import { Bird } from "./Bird";
import { GaliBackdrop } from "../app/GaliBackdrop";
import "../styles/voice-scene.css";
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
  // The footer columns stay open on a desktop, the way he decided; the disclosure is for a phone, where it saves a scroll.
  const [footOpen, setFootOpen] = useState(false);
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
        {/* the hero opens on a living street map, the owner's kind of gali: shops, an auto, a bus, people walking */}
        <div className="hero-map" aria-hidden="true"><GaliBackdrop phase="idle" /></div>
        <div className="hero-badge">
          <MadeFor compact />
        </div>
        {/* The free shop lookup is the hero: one field, a real answer, the reason to sign up. Never remove it. */}
        <WeeklyMove primary />
        <section className="demo-stage" aria-label="How Scout works, shown with an invented shop">
          {/* The pain and the use case in one glance, before the demo plays it out. */}
          <div className="demo-why">
            <p className="demo-before"><b>Today</b> Two hours across nine tabs of rival ads, reviews and prices, and still a guess.</p>
            <span className="demo-arrow" aria-hidden="true">→</span>
            <p className="demo-after"><b>With Scout</b> Say one sentence in your language. Get the ads, what buyers say and a reel, every claim with its source.</p>
          </div>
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

        <Sayings />

        {/* The longer explanations wait behind one line each, so the page leads with the use case. */}
        <div className="folds">
          <Fold id="why" title="Nine tabs, or one sentence" teaser="What a shop owner does today, and what Scout does instead">
            <Contrast />
          </Fold>
          <Fold id="story" title="How it works" teaser="One evening, from a reel she liked to her own reel, in four steps">
            {narrow ? <StoryMobile /> : <CameraStory />}
          </Fold>
        </div>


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
          <details className="foot-more" open={!narrow || footOpen} onToggle={(e) => { if (narrow) setFootOpen(e.currentTarget.open); }}>
            <summary>
              Product and resources <span aria-hidden="true" className="foot-chev">⌄</span>
            </summary>
          <div className="foot-cols foot-cols-2">
            <nav className="foot-col" aria-label="Product">
              <h2>Product</h2>
              <a href="#story">How it works</a>
              {businessCallsShown && <a href="#business-calls">Business calls</a>}
              <a href="#impact">Who it's for</a>
              <a href="/app/sign-in?demo=1">See the demo</a>
              <a href="/app/sign-in">Sign in</a>
            </nav>
            <nav className="foot-col" aria-label="Resources">
              <h2>Resources</h2>
              <a href="/how">Inside Scout</a>
              <a href="/feed">Scout feed</a>
              <a href="/doubts">Free buyer-doubts prompt</a>
              <a href="/how#faq">Questions</a>
              <a href="https://github.com/charan-rathore/scout">
                <GitHubMark /> Source
              </a>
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
