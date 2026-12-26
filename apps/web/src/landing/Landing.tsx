import { useEffect, useState } from "react";
import { onFirstGesture } from "../lib/sound";
import { chirp } from "../lib/feel";
import { HeroDemo } from "./HeroDemo";
import { WeeklyMove } from "./WeeklyMove";
import { Bird } from "./Bird";
import { GaliBackdrop } from "../app/GaliBackdrop";
import "../styles/voice-scene.css";
import "../styles/voice-first.css";
import "../styles/landing-v4.css";
import "../styles/landing-v5.css";
import "../styles/landing-hero.css";
import { Fold } from "./Fold";
import { Contrast } from "./Contrast";
import { BusinessCalls } from "./BusinessCalls";
import { HowSteps, MadeFor, RewindExample, Sayings, WhoFor } from "./Sections";
import { SiteFooter, SiteNav } from "./SiteChrome";
import { businessCallsShown } from "../lib/features";

export function Mark({ size = 34 }: { size?: number }) {
  return <Bird size={size} />;
}


/** Marks each top-level block that is off screen, so its looping CSS animations pause (see [data-offscreen]). */
function usePauseOffscreen() {
  useEffect(() => {
    const blocks = [...document.querySelectorAll("#main > *, .hero-map, .landing > .foot")];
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
  usePauseOffscreen();
  useEffect(() => onFirstGesture(() => chirp()), []);
  const [narrow, setNarrow] = useState(() => typeof matchMedia === "function" && matchMedia("(max-width: 760px)").matches);
  useEffect(() => {
    const mq = matchMedia("(max-width: 760px)");
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  // A link from /how arrives as /#story before React has drawn the section, so the browser cannot scroll to it by itself.
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);
  return (
    <div className="landing">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <SiteNav page="home" />

      <main id="main">
        <div className="shop-intro">
          {/* the hero opens on a living street map, the owner's kind of gali: shops, an auto, a bus, people walking */}
          <div className="hero-map" aria-hidden="true"><GaliBackdrop phase="idle" /></div>
          <div className="hero-badge">
            <MadeFor compact />
          </div>
          {/* The free shop lookup is the hero: one field, a real answer, the reason to sign up. Never remove it. */}
          <WeeklyMove primary />
        </div>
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
        {!narrow && (
          <section id="story" className="how-four" aria-labelledby="how-four-h">
            <h2 id="how-four-h">How it works</h2>
            <HowSteps />
          </section>
        )}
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
            <RewindExample />
          </Fold>
          {narrow && (
            <Fold id="story" title="How it works, in four steps" teaser="From one sentence to a reel with its receipts">
              <HowSteps />
            </Fold>
          )}
        </div>
      </main>

      <SiteFooter page="home" />
    </div>
  );
}
