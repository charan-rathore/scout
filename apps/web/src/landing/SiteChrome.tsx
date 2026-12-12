import { useEffect, useRef, useState, type ReactNode } from "react";
import { chirp } from "../lib/feel";
import { businessCallsShown } from "../lib/features";
import { Bird } from "./Bird";
import { BlockPrint } from "./BlockPrint";
import { GitHubMark, MadeFor } from "./Sections";

/** The navbar and footer that "/" and "/how" share, so moving between them never changes the chrome. */
export type SitePage = "home" | "how";

function TabIcon({ children }: { children: ReactNode }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const SECTIONS: Array<{ id: string; label: string; icon: ReactNode }> = [
  { id: "this-week", label: "Find a shop", icon: <><path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></> },
  { id: "story", label: "How it works", icon: <><circle cx="12" cy="12" r="9" /><path d="m10 8.5 5.5 3.5-5.5 3.500z" /></> },
  { id: "impact", label: "Who it's for", icon: <><circle cx="9" cy="8" r="3.2" /><path d="M3.5 20a5.5 5.5 0 0 1 11 0M16 5a3.2 3.2 0 0 1 0 6M17.5 14.800a5.500 5.500 0 0 1 3 5.200" /></> },
  { id: "/how", label: "Inside Scout", icon: <><path d="m12 3 9 5-9 5-9-5z" /><path d="m3 13 9 5 9-5" /></> },
];

/** Which section is under the middle of the screen, for the segmented control. An observer, never a layout read per scroll. */
function useActiveSection() {
  const [active, setActive] = useState("");
  useEffect(() => {
    const ids = SECTIONS.map((s) => s.id).filter((id) => !id.startsWith("/"));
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

export function SiteNav({ page }: { page: SitePage }) {
  const section = useActiveSection();
  const active = page === "how" ? "/how" : section;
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
  return (
    <header className="nav" onKeyDown={e => {
      if (menu && e.key === "Escape") { setMenu(false); trigger.current?.focus(); }
    }}>
      <a href="/" className="brand" aria-label="Scout home" onPointerEnter={(e) => chirp(e.currentTarget)}>
        <Bird size={34} />
        <span>Scout</span>
      </a>
      <button type="button" className="nav-browse" ref={trigger} aria-controls="shop-sections" aria-expanded={menu} onClick={() => setMenu(!menu)}>
        Menu <span aria-hidden="true">⌄</span>
      </button>
      <nav id="shop-sections" aria-label="Sections" className="nav-links" data-open={menu}>
        {SECTIONS.map(({ id, label, icon }) => (
          <a
            key={id}
            onClick={() => setMenu(false)}
            href={id.startsWith("/") ? id : page === "home" ? `#${id}` : `/#${id}`}
            className={active === id ? "is-on" : ""}
            aria-current={active === id ? (id === "/how" ? "page" : "true") : undefined}
          >
            <TabIcon>{icon}</TabIcon>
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
  );
}

export function SiteFooter({ page }: { page: SitePage }) {
  const [narrow, setNarrow] = useState(() => typeof matchMedia === "function" && matchMedia("(max-width: 760px)").matches);
  // The footer columns stay open on a desktop, the way he decided; the disclosure is for a phone, where it saves a scroll.
  const [footOpen, setFootOpen] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(max-width: 760px)");
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const home = page === "home" ? "" : "/";
  return (
    <footer className="foot">
      <div className="foot-top">
        <div className="foot-l">
          <a href="/" className="brand" aria-label="Scout home">
            <Bird size={26} />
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
              <a href={`${home}#story`}>How it works</a>
              {businessCallsShown && <a href={`${home}#business-calls`}>Business calls</a>}
              <a href={`${home}#impact`}>Who it's for</a>
              <a href="/app/sign-in?demo=1">See the demo</a>
              <a href="/app/sign-in">Sign in</a>
            </nav>
            <nav className="foot-col" aria-label="Resources">
              <h2>Resources</h2>
              <a href="/how">Inside Scout</a>
              <a href="/feed">Scout feed</a>
              <a href="/doubts">Free buyer-doubts prompt</a>
              {/* both pages carry the questions, so this stays on the page you are reading */}
              <a href="#faq">Questions</a>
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
  );
}
