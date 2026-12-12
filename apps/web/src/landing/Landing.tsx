import { Fold } from "./Fold";
import { useEffect, useRef, useState } from "react";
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
import { MarketLane } from "./MarketLane";
import { BlockPrint } from "./BlockPrint";
import { BusinessCalls } from "./BusinessCalls";
import { Contrast } from "./Contrast";
import { GitHubMark, MadeFor, Sayings, WhoFor } from "./Sections";
import { businessCallsShown } from "../lib/features";

export function Mark({ size = 34 }: { size?: number }) {
  return <Bird size={size} />;
}


const SECTIONS: Array<[string, string]> = [
  ["this-week", "Find a shop"],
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
    // Observer percentages resolve against width. Use the actual viewport height, including after rotation.
    let io: IntersectionObserver;
    const observe = () => {
      io?.disconnect();
      const edge = Math.floor(innerHeight * 0.35);
      io = new IntersectionObserver(entries => {
        for (const e of entries) {
          setActive(previous => e.isIntersecting ? e.target.id : previous === e.target.id ? "" : previous);
        }
      }, { rootMargin: `-${edge}px 0px -${Math.max(0, innerHeight - edge - 8)}px 0px` });
      els.forEach(el => io.observe(el));
    };
    observe();
    window.addEventListener("resize", observe);
    return () => { io.disconnect(); window.removeEventListener("resize", observe); };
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
  const [menu, setMenu] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menu) return;
    const dismiss = (event: Event) => {
      if (!(event.target instanceof Element && event.target.closest(".nav"))) setMenu(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [menu]);
  usePauseOffscreen();
  useEffect(() => onFirstGesture(() => chirp()), []);
  const [narrow, setNarrow] = useState(() => typeof matchMedia === "function" && matchMedia("(max-width: 760px)").matches);
  // The footer columns stay open on a desktop, the way he decided; the disclosure is for a phone, where it saves a scroll.
  const [footOpen, setFootOpen] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(max-width: 760px)");
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return (
    <div className="landing">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="nav" onKeyDown={e => {
        if (menu && e.key === "Escape") { setMenu(false); trigger.current?.focus(); }
      }}>
        <a href="/" className="brand" aria-label="Scout home" onPointerEnter={(e) => chirp(e.currentTarget)}>
          <Mark />
          <span>Scout</span>
        </a>
        <button type="button" className="nav-browse" ref={trigger} aria-controls="shop-sections" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          Menu <span aria-hidden="true">⌄</span>
        </button>
        <nav id="shop-sections" aria-label="Sections" className="nav-links" data-open={menu}>
          {SECTIONS.map(([id, label]) => (
            <a key={id} onClick={() => setMenu(false)} href={id.startsWith("/") ? id : `#${id}`} className={active === id ? "is-on" : ""} aria-current={active === id ? "true" : undefined}>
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
        <MarketLane />
        <div className="hero-badge">
          <MadeFor compact />
        </div>
        {/* The free shop lookup is the hero: one field, a real answer, the reason to sign up. Never remove it. */}
        <WeeklyMove primary />
        <section className="demo-stage" aria-label="How Scout works, shown with an invented shop">
          {/* The pain and the use case in one glance, before the demo plays it out. */}
          <div className="demo-why">
            <p className="demo-before"><b>Today</b> Milk sells every day, but leaves little profit. What else would regulars come back for?</p>
            <span className="demo-arrow" aria-hidden="true">→</span>
            <p className="demo-after"><b>With Scout</b> Check what customers praise nearby. Pick something you have in stock, then plan a reel around it.</p>
          </div>
          <details className="shop-sources">
            <summary>Why this example?</summary>
            <p>Two families describe <a href="https://www.reddit.com/r/mumbai/comments/1rlke1x/subject_advice_needed_how_to_revivepivot_my_dads/">thin margins in Parel</a> and <a href="https://www.reddit.com/r/IndiaBusiness/comments/1popxo5/need_ideas_to_upgrade_my_fathers_kirane_ki_dukan/">nearby competition in Madhya Pradesh</a>. These are personal accounts. For a broader view, see <a href="https://economictimes.indiatimes.com/tech/technology/kirana-stores-see-dip-in-business-as-consumers-shift-to-quick-commerce-report/articleshow/130085941.cms">reporting on Grant Thornton Bharat’s research</a> into changing shopping habits.</p>
          </details>
          <div className="hero-stage">
            <HeroDemo />
            <p className="hero-hint">Illustration with an invented shop. Pick a language, click a step, flip a card for its receipt.</p>
          </div>
          <ul className="hero-proof" aria-label="What makes Scout different">
            <li>
              <b>Your language</b> in the browser or on a phone call
            </li>
            <li>
              <b>Check the evidence</b> open a finding to see its source
            </li>
            <li>
              <b>Change your mind</b> revisit an earlier research version
            </li>
          </ul>
        </section>

        <Sayings />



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
        {/* The longer explanations wait behind one line each, at the very end, next to the footer's own toggles. */}
        <div className="folds">
          <Fold id="why" title="Nine tabs, or one sentence" teaser="What a shop owner does today, and what Scout does instead">
            <Contrast />
          </Fold>
          <Fold id="story" title="How it works" teaser="One evening, from a reel she liked to her own reel, in four steps">
            {narrow ? <StoryMobile /> : <CameraStory />}
          </Fold>
        </div>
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
