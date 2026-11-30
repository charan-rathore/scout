import { useEffect, useState } from "react";
import { onFirstGesture, play } from "../lib/sound";
import { HeroDemo } from "./HeroDemo";
import { Bird } from "./Bird";
import { CameraStory } from "./CameraStory";
import { StoryMobile } from "./StoryMobile";
import { Architecture } from "./Architecture";
import { AskBox } from "./AskBox";
import { SoundToggle } from "./SoundToggle";
import { Contrast } from "./Contrast";
import { Faq } from "./Faq";
import { GitHubMark, MadeFor, Roadmap, Sayings, Team, WhoFor } from "./Sections";

export function Mark({ size = 34 }: { size?: number }) {
  return <Bird size={size} />;
}

/** The bird says hello: a chirp and an open beak on the first click or key, and again on hover. */
function chirp() {
  play("chirp");
  for (const el of document.querySelectorAll(".brand .bird")) {
    el.classList.remove("is-chirp");
    void (el as SVGElement).getBoundingClientRect();
    el.classList.add("is-chirp");
    setTimeout(() => el.classList.remove("is-chirp"), 700);
  }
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
  useEffect(() => onFirstGesture(chirp), []);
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
        <a href="/" className="brand" aria-label="Scout home" onPointerEnter={chirp}>
          <Mark />
          <span>Scout</span>
        </a>
        <nav aria-label="Sections" className="nav-links">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`} className={active === id ? "is-on" : ""} aria-current={active === id ? "true" : undefined}>
              {label}
            </a>
          ))}
        </nav>
        <div className="nav-end">
          <SoundToggle />
          <a className="nav-quiet" href="/app/profile">
            Business profile
          </a>
          <a className="btn btn-primary" href="/app?demo=sunscreen">
            Try Scout
          </a>
        </div>
      </header>

      <main id="main">
        <section className="hero">
          <div className="hero-copy">
            <MadeFor compact />
            <h1>
              <span>Say what you saw.</span>
              <em>Know what works.</em>
            </h1>
            <p className="hero-sub">
              Spot an ad that stops your thumb. Say why, in English, हिन्दी or Hinglish. Scout brings back comparable ads, what real customers say and
              verified prices, each with a receipt. Change your mind out loud and nothing starts over.
            </p>
            <AskBox />
            <ul className="hero-proof" aria-label="What makes Scout different">
              <li>
                <b>Voice first</b> mic or Wispr Flow, in your language
              </li>
              <li>
                <b>Every finding sourced</b> no link, no finding
              </li>
              <li>
                <b>Revisions, not restarts</b> going back is free
              </li>
            </ul>
          </div>
          <div className="hero-stage">
            <HeroDemo />
            <p className="hero-hint">Pick a language, click a step, flip a card for its receipt.</p>
          </div>
        </section>

        <Sayings />

        <Contrast />

        <div id="story">
          {narrow ? <StoryMobile /> : <CameraStory />}
        </div>

        <Architecture />

        <section className="band receipts" id="receipts" aria-labelledby="receipts-h">
          <header className="sec-head">
            <p className="eyebrow">Receipts</p>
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
                ["01", "You set the budget", "A cap on searches and spend per question. Scout stops at the line and tells you what it couldn't finish."],
                ["02", "You see what changed", "Every revision lists what was kept, refreshed, added or set aside, and why: “₹1,890 is above your ₹1,500 cap.”"],
                ["03", "You choose what leaves", "Nothing is sent anywhere until you press Make the brief. Your brief and vault are plain files you own."],
                ["04", "Unknown stays unknown", "If a price or a brand's origin can't be verified, the card says “needs a check”. Scout doesn't guess."],
              ].map(([n, h, p]) => (
                <li key={n}>
                  <span className="num">{n}</span>
                  <h3>{h}</h3>
                  <p>{p}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <WhoFor />
        <Roadmap />
        <Team />
        <Faq />

        <section className="closing" aria-labelledby="closing-h">
          <h2 id="closing-h">
            Noticed something today?
            <em>Say it.</em>
          </h2>
          <p>Scout will bring back the receipts.</p>
          <AskBox compact />
        </section>
      </main>

      <footer className="foot">
        <div className="foot-l">
          <a href="/" className="brand" aria-label="Scout home">
            <Mark size={22} />
            <span>Scout</span>
          </a>
          <p>Turn what you notice into what you know.</p>
        </div>
        <MadeFor />
        <div className="foot-r">
          <a href="https://github.com/charan-rathore/scout">
            <GitHubMark /> Source
          </a>
          <a href="/app?demo=sunscreen">Try it</a>
          <a href="/app/profile">Business profile</a>
        </div>
      </footer>
    </div>
  );
}
