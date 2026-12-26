import { useEffect, useState } from "react";
import { onFirstGesture } from "../lib/sound";
import { chirp } from "../lib/feel";
import { HeroDemo } from "./HeroDemo";
import { WeeklyMove } from "./WeeklyMove";
import { Bird } from "./Bird";
import "../styles/voice-first.css";
import "../styles/landing-v4.css";
import "../styles/landing-v5.css";
import "../styles/landing-hero.css";
import { Fold } from "./Fold";
import { Contrast } from "./Contrast";
import { BusinessCalls } from "./BusinessCalls";
import { HowSteps, RewindExample, Sayings, WhoFor } from "./Sections";
import { SiteFooter, SiteNav } from "./SiteChrome";
import { businessCallsShown } from "../lib/features";

export function Mark({ size = 34 }: { size?: number }) {
  return <Bird size={size} />;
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
        {/* The free shop lookup is the hero: one field, a real answer, the reason to sign up. Never remove it. */}
        <WeeklyMove primary aside={<HeroDemo />} />

        <Sayings />

        {businessCallsShown && <BusinessCalls />}

        <WhoFor />
        {!narrow && (
          <section id="story" className="how-four" aria-labelledby="how-four-h">
            <h2 id="how-four-h">How it works</h2>
            <HowSteps />
          </section>
        )}
        {narrow && (
          <div className="folds">
            <Fold id="why" title="Nine tabs, or one sentence">
              <Contrast />
              <RewindExample />
            </Fold>
            <Fold id="story" title="How it works, in four steps">
              <HowSteps />
            </Fold>
            <a className="inside-link" href="/how">
              Inside Scout: roadmap and questions <span aria-hidden="true">→</span>
            </a>
          </div>
        )}

        <section className="closing" aria-labelledby="closing-h">
          <h2 id="closing-h">
            Your shop has a story.
            <em>Say it.</em>
          </h2>
          <a className="btn btn-lg" href="/app/sign-in">
            Talk to Scout
          </a>
        </section>
      </main>

      <SiteFooter page="home" />
    </div>
  );
}
