import { useEffect, useState } from "react";
import { Architecture } from "./Architecture";
import { Faq } from "./Faq";
import { Receipts } from "./Receipts";
import { Stack } from "./Stack";
import { Mark } from "./Landing";
import { GitHubMark, Roadmap, Team } from "./Sections";
import { play } from "../lib/sound";
import "../styles/voice-first.css";
import "../styles/landing-v4.css";
import "../styles/landing-v5.css";
import "../styles/how.css";

/**
 * /how: "Inside Scout". The landing speaks to a seller and stops at who Scout is for; this page holds
 * the machinery, the roadmap, the team and the questions, for judges and engineers who want to dig.
 * Each chapter tells you what you will find in it before you open it.
 */
const CHAPTERS: Array<{ id: string; label: string; teaser: string }> = [
  { id: "under-the-hood", label: "Under the hood", teaser: "Follow one sentence from your voice to a sourced answer, with live counts." },
  { id: "roadmap", label: "Roadmap", teaser: "What ships next, and what a shop owner gets from each step." },
  { id: "team", label: "Team", teaser: "Who builds Scout, and where to find the code." },
  { id: "receipts", label: "Receipts", teaser: "Every finding shows where it came from, when, and why it's there." },
  { id: "faq", label: "Questions", teaser: "Privacy, cost, languages, weak signal. Straight answers." },
];

function useChapter() {
  const [on, setOn] = useState(CHAPTERS[0]!.id);
  useEffect(() => {
    const els = CHAPTERS.map((c) => document.getElementById(c.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (es) => {
        const hit = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setOn(hit.target.id);
      },
      { rootMargin: "-30% 0px -60% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return on;
}

export function How() {
  const on = useChapter();
  useEffect(() => {
    // old landing links (#roadmap, #team, #faq) land on the right chapter
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);
  return (
    <div className="landing how">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="nav is-scrolled">
        <a href="/" className="brand" aria-label="Scout home">
          <Mark />
          <span>Scout</span>
        </a>
        <nav aria-label="Back to the shop lookup" className="nav-links">
          <a href="/">Try Scout on your shop</a>
        </nav>
        <div className="nav-end">
          <a className="btn btn-primary" href="/app/sign-in">
            Talk to Scout
          </a>
        </div>
      </header>
      <main id="main" className="how-main">
        <header className="how-head">
          <p className="how-k">Inside Scout</p>
          <h1>How a sentence becomes a weekly move.</h1>
          <p className="how-lede">Four chapters. Open whichever you are curious about; each one is live, clickable and sourced.</p>
        </header>
        <div className="how-grid">
          <nav className="how-toc" aria-label="Chapters">
            <ol>
              {CHAPTERS.map((c, i) => (
                <li key={c.id}>
                  <a
                    href={`#${c.id}`}
                    className={on === c.id ? "is-on" : ""}
                    aria-current={on === c.id ? "true" : undefined}
                    onPointerEnter={() => play("tick", 0.5)}
                  >
                    <span className="how-n num">{String(i + 1).padStart(2, "0")}</span>
                    <span className="how-l">{c.label}</span>
                    <span className="how-t">{c.teaser}</span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <div className="how-body">
            <Architecture />
            <Roadmap />
            <Team />
            <Receipts />
            <Faq />
            <Stack />
          </div>
        </div>
      </main>
      <footer className="foot">
        <div className="foot-l">
          <a href="/" className="brand" aria-label="Scout home">
            <Mark size={22} />
            <span>Scout</span>
          </a>
          <p>Turn what you notice into what you know.</p>
        </div>
        <div className="foot-r">
          <a href="https://github.com/charan-rathore/scout">
            <GitHubMark /> Source
          </a>
        </div>
      </footer>
    </div>
  );
}
