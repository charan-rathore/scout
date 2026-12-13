import { useEffect, useRef, useState } from "react";
import { play } from "../lib/sound";

/* ------------------------------------------------------------------ things you could say */

const SAYINGS: Array<[lang: string, text: string]> = [
  ["Hinglish", "Meri bakery ke liye reel kaise shuru karun?"],
  ["हिन्दी", "ग्राहक हमारी फ़िल्टर कॉफ़ी के बारे में क्या कहते हैं?"],
  ["English", "Do buyers complain about white cast under ₹500?"],
  ["Hinglish", "Mithai ki dukaan ke liye gift ideas dhoondo"],
  ["English", "How do other cafes show their coffee?"],
  ["English", "What do people hate about sticky moisturisers?"],
  ["Hinglish", "Diwali wale gifting ads kaise open karte hain?"],
];

/** How far a row drifts each second, in px: slow enough to read a question before it leaves. */
const DRIFT = 28;
/** Copies of each row: the first is the real list, the others (hidden from screen readers and Tab) fill the loop. */
const COPIES = 3;

/**
 * The row drifts on its own, a little like a ticker, so the questions pass by without a click. It is still an ordinary
 * scroll row: a hover, a touch or keyboard focus stops it (so a question can be read and picked), a swipe or trackpad
 * scroll moves it by hand, and it picks up from there. It stops while off screen or in a background tab, and with
 * reduced motion it never moves. `dir` 1 drifts left, -1 drifts right.
 */
function useDrift(dir: 1 | -1) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current;
    const list = el?.querySelector("ul");
    if (!el || !list || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let held = false, seen = false, touchTimer = 0, raf = 0, last = 0;
    const copy = () => list.scrollWidth / COPIES;
    let pos = dir === 1 ? 0 : copy();
    el.scrollLeft = pos;
    el.classList.add("is-drifting");
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = last ? Math.min(t - last, 64) : 0;
      last = t;
      if (held || !seen || document.hidden) return;
      // a swipe or trackpad scroll moved it: carry on from where the owner left it
      if (Math.abs(el.scrollLeft - pos) > 2) pos = el.scrollLeft;
      const w = copy();
      pos += (dir * DRIFT * dt) / 1000;
      if (pos >= w) pos -= w;
      if (pos <= 0) pos += w;
      el.scrollLeft = pos;
    };
    raf = requestAnimationFrame(tick);
    const io = new IntersectionObserver(([e]) => { seen = !!e?.isIntersecting; });
    io.observe(el);
    const hold = () => { clearTimeout(touchTimer); held = true; };
    const free = () => { held = false; };
    const freeLater = () => { clearTimeout(touchTimer); touchTimer = window.setTimeout(free, 2500); };
    const blur = (e: FocusEvent) => { if (!el.contains(e.relatedTarget as Node | null)) free(); };
    el.addEventListener("pointerenter", hold);
    el.addEventListener("pointerleave", free);
    el.addEventListener("touchstart", hold, { passive: true });
    el.addEventListener("touchend", freeLater);
    el.addEventListener("focusin", hold);
    el.addEventListener("focusout", blur);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(touchTimer);
      io.disconnect();
      el.classList.remove("is-drifting");
      el.removeEventListener("pointerenter", hold);
      el.removeEventListener("pointerleave", free);
      el.removeEventListener("touchstart", hold);
      el.removeEventListener("touchend", freeLater);
      el.removeEventListener("focusin", hold);
      el.removeEventListener("focusout", blur);
    };
  }, [dir]);
  return row;
}

function SayRow({ row, dir }: { row: typeof SAYINGS; dir: 1 | -1 }) {
  const ref = useDrift(dir);
  return (
    <div ref={ref} className="say-row">
      <ul>
        {Array.from({ length: COPIES }, (_, c) => row.map(([lang, text]) => (
          <li key={`${c}-${text}`} aria-hidden={c > 0 || undefined}>
            <a
              href={`/app/sign-in?q=${encodeURIComponent(text)}`}
              tabIndex={c > 0 ? -1 : undefined}
              onFocus={({ currentTarget }) => {
                if (currentTarget.matches(":focus-visible")) {
                  currentTarget.scrollIntoView({ block: "nearest", inline: "center", behavior: "instant" });
                }
              }}
              lang={lang === "हिन्दी" ? "hi" : lang === "Hinglish" ? "hi-Latn" : "en"}>
              <i>{lang}</i>
              {text}
            </a>
          </li>
        )))}
      </ul>
    </div>
  );
}

export function Sayings() {
  return (
    <section className="say" aria-labelledby="say-h">
      <h2 id="say-h" className="say-h">
        No prompts. <em>Start with a question.</em>
      </h2>
      <SayRow row={SAYINGS.slice(0, 4)} dir={1} />
      <SayRow row={SAYINGS.slice(4)} dir={-1} />
    </section>
  );
}

/* ------------------------------------------------------------------ who it's for */

type Person = {
  label: string; who: string; role: string; said: string; lang: string; langLabel: string;
  gets: Array<[string, string]>; tone: "rani" | "haldi" | "indigo"; art: "block" | "cafe" | "tube";
};
const PEOPLE: Person[] = [
  {
    label: "Studio",
    who: "Block-print studio",
    role: "Jaipur",
    said: "अगर लोग पूछें कि प्रिंट हाथ से बना है, तो क्या दिखाऊँ?",
    lang: "hi",
    langLabel: "हिन्दी",
    gets: [["Check", "Look for questions about the printing process."], ["Show", "Press the block, then lift it in one uncut shot."], ["Verify", "Only call it handmade if that’s how you print it."]],
    tone: "rani",
    art: "block",
  },
  {
    label: "Café",
    who: "Filter coffee café",
    role: "Bengaluru",
    said: "Breakfast khatam hai. Ab filter coffee kaise dikhaun?",
    lang: "hi-Latn",
    langLabel: "Hinglish",
    gets: [["Keep", "Use the café’s own photos and menu."], ["Change", "Leave breakfast out of today’s post."], ["Show", "Film the coffee pour. Check stock before posting."]],
    tone: "haldi",
    art: "cafe",
  },
  {
    label: "Skincare",
    who: "Skincare brand",
    role: "Mumbai",
    said: "Find Indian sunscreen ads under ₹500 and check if people complain about white cast.",
    lang: "en",
    langLabel: "English",
    gets: [["Compare", "Check the pack size and listed price."], ["Read", "Look for reviews that mention a white cast."], ["Show", "Film a real application in daylight, without a filter."]],
    tone: "indigo",
    art: "tube",
  },
];

/** Small original drawings for each case: a carved print block, a filter-coffee tumbler, a sunscreen tube. */
function CaseArt({ art }: { art: Person["art"] }) {
  const ink = "#141414";
  if (art === "block") return <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
    <rect x="9" y="20" width="30" height="16" rx="3" fill="#fff6ea" stroke={ink} strokeWidth="1.5" />
    <rect x="19" y="9" width="10" height="12" rx="3" fill="#f4c9a0" stroke={ink} strokeWidth="1.5" />
    <path d="M15 28c2-3 4-3 6 0s4 3 6 0 4-3 6 0" stroke="#d6195f" strokeWidth="2" fill="none" strokeLinecap="round" />
    <circle cx="14" cy="40.5" r="1.6" fill="#d6195f" /><circle cx="24" cy="40.5" r="1.6" fill="#d6195f" /><circle cx="34" cy="40.5" r="1.6" fill="#d6195f" />
  </svg>;
  if (art === "cafe") return <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
    <path d="M10 33h28l-3 6H13z" fill="#e7c38f" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M16 15h16l-2 18H18z" fill="#fff6ea" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M17 20h14" stroke="#9a6b12" strokeWidth="3" />
    <path d="M21 6c-1.5 2 1.5 3 0 5M26 6c-1.5 2 1.5 3 0 5" stroke={ink} strokeWidth="1.3" fill="none" strokeLinecap="round" />
  </svg>;
  return <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
    <path d="M14 10h20l-3 28H17z" fill="#fff6ea" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" transform="rotate(-12 24 24)" />
    <rect x="17" y="36" width="12" height="6" rx="1.5" fill="#3c5bd8" stroke={ink} strokeWidth="1.5" transform="rotate(-12 24 24)" />
    <text x="20" y="27" fontSize="7" fontWeight="700" fill="#3c5bd8" transform="rotate(-12 24 24)" fontFamily="sans-serif">SPF</text>
    <circle cx="37" cy="12" r="4" fill="#ffc233" stroke={ink} strokeWidth="1.3" />
  </svg>;
}

export function WhoFor() {
  const [selected, select] = useState(0);
  const [rewound, setRewound] = useState(false);
  return (
    <section className="who" id="impact" aria-labelledby="who-h">
      <header className="sec-head">
        <h2 id="who-h">Built for the people who make <span>India’s ads</span> <em className="who-hl">on a phone.</em></h2>
        <p className="sec-lede">
          Three fictional shops. One question each. See what to check before you pick up the camera.
        </p>
      </header>
      <div className="who-select" role="group" aria-label="Choose a shop example">
        {PEOPLE.map((p, i) => (
          <button key={p.art} type="button" aria-pressed={i === selected} aria-controls={`case-${p.art}`} onClick={() => select(i)}>{p.label}</button>
        ))}
      </div>
      <div className="who-grid">
        {PEOPLE.map((p, i) => (
          <article key={p.who} id={`case-${p.art}`} data-selected={i === selected} className={`who-card t-${p.tone}`} style={{ ["--i" as string]: i }}>
            <header>
              <span className="who-av" aria-hidden="true"><CaseArt art={p.art} /></span>
              <div>
                <p>{p.role}</p>
                <h3>{p.who}</h3>
              </div>
            </header>
            <figure className="who-said">
              <figcaption><span className="who-mic" aria-hidden />{p.langLabel}</figcaption>
              <blockquote lang={p.lang} className={p.lang === "hi" ? "is-deva" : ""}>
                “{p.said}”
              </blockquote>
            </figure>
            <div className="who-receipt">
              <p className="who-gets">What to try</p>
              <ul>
                {p.gets.map(([big, line]) => (
                  <li key={line}><b>{big}</b><span>{line}</span></li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </div>
      <div className="who-shift" aria-label="Sunscreen research example" role="group">
        <div className="shift-numbers">
          <div><small>Before</small><b>9 tabs</b><p>Screenshot the ad, search Reddit, paste links, check prices, write the brief.</p></div>
          <div><small>With Scout</small><b>1 sentence</b><p>“Find Indian sunscreen ads and check for complaints about white cast.”</p></div>
          <div><small>When plans change</small><b>2 of 3</b><p>Ad and price checks ran. Scout kept the customer research.</p></div>
        </div>
        <div className="shift-rewind">
          <div aria-live="polite">
            <small>Rewind · recorded example</small>
            <p>{rewound ? "“Go back to the original.”" : "“Only show products under ₹500.”"}</p>
            <span>{rewound ? "Original scope restored. No new searches needed in this replay." : "The price changed. The customer question stayed the same."}</span>
          </div>
          <button type="button" aria-pressed={rewound} onClick={() => setRewound(!rewound)}>
            {rewound ? "Apply ₹500 limit" : "↶  Rewind example"}
          </button>
        </div>
        <a className="shift-source" href="https://github.com/charan-rathore/scout/blob/2dd8060/apps/api/test/api.test.ts">See the replay test on GitHub ↗</a>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ roadmap */

const ROAD: Array<{ when: string; state: string; items: Array<[string, string]> }> = [
  {
    when: "Working today",
    state: "live",
    items: [
      ["Voice in three languages", "English, Hindi and Hinglish, spoken back to you. Sarvam speech with a browser fallback."],
      ["Live research", "Ad libraries, Reddit and Amazon.in through Treg, inside a daily spend cap."],
      ["Rewind", "Change your mind out loud. Only what changed runs again; every revision is kept."],
      ["Receipts out", "Brief as Markdown, an Obsidian vault, or a Google Doc. Business profile from one link."],
      ["Reels, photos and storyboards", "Research becomes a storyboard, AI product stills and a captioned 9:16 reel, every claim traced to a review or post."],
    ],
  },
  {
    when: "Building now",
    state: "next",
    items: [
      ["Your brand in every frame", "Scout gathers your business context, logo and photos from your website, Google Maps and Instagram, and uses them in every image and reel it makes."],
      ["Music and motion", "A generated track sets the cut points; video models fill the shots. Wired, waiting on credits."],
      ["Capture from any page", "A browser side panel that freezes the second you noticed."],
      ["Call Scout", "A phone line through Bolna for sellers without a laptop. Built and tested; first call pending."],
    ],
  },
  {
    when: "Where it goes",
    state: "later",
    items: [
      ["GitHub for what you said", "Branch an idea for Diwali, compare two angles, see which sentence produced each line."],
      ["Speak yours, they hear theirs", "Live interpreting between a Hindi-speaking seller and a Tamil or Japanese buyer."],
      ["A team memory", "Everything your shop has noticed, searchable, with its proof."],
    ],
  },
];

export function Roadmap() {
  return (
    <section className="road" id="roadmap" aria-labelledby="road-h">
      <header className="sec-head">
        <h2 id="road-h">From a sentence to a shoot-ready reel.</h2>
      </header>
      <ol className="road-cols">
        {ROAD.map((c) => (
          <li key={c.when} className={`road-col is-${c.state}`}>
            <h3>
              <span className="road-dot" aria-hidden />
              {c.when}
            </h3>
            <ul>
              {c.items.map(([t, d]) => (
                <li key={t}>
                  <b>{t}</b>
                  <p>{d}</p>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ------------------------------------------------------------------ team */

const TEAM: Array<{ name: string; handle?: string; note: string }> = [
  { name: "Charan Rathore", handle: "charan-rathore", note: "Product and build" },
  { name: "Harsh Sinha", handle: "harshsinha-12", note: "Build and deploy" },
  { name: "Dhruv", note: "Team member" },
];

function Avatar({ handle, name }: { handle?: string; name: string }) {
  const [ok, setOk] = useState(Boolean(handle));
  const initials = name.split(" ").map((w) => w[0]).join("").slice(0, 2);
  return ok && handle ? (
    <img src={`https://github.com/${handle}.png?size=160`} alt="" width="72" height="72" loading="lazy" onError={() => setOk(false)} />
  ) : (
    <span className="team-init" aria-hidden>
      {initials}
    </span>
  );
}

export function Team() {
  return (
    <section className="team" id="team" aria-labelledby="team-h">
      <header className="sec-head">
        <h2 id="team-h">Three builders, one open repo.</h2>
        <p className="sec-lede">
          Scout is MIT-licensed and built in the open. Every claim on this page traces to code, a test or a run log in the repository.
        </p>
        <a className="btn btn-quiet" href="https://github.com/charan-rathore/scout">
          <GitHubMark /> charan-rathore/scout
        </a>
      </header>
      <ul className="team-grid">
        {TEAM.map((m) => (
          <li key={m.name}>
            <a className="team-card" href={m.handle ? `https://github.com/${m.handle}` : "https://github.com/charan-rathore/scout"} onPointerEnter={() => play("tick", 0.5)}>
              <Avatar handle={m.handle} name={m.name} />
              <span>
                <b>{m.name}</b>
                <small>{m.note}</small>
                <em>
                  <GitHubMark /> {m.handle ? `@${m.handle}` : "GitHub link coming"}
                </em>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

/* ------------------------------------------------------------------ hackathon badge */

/**
 * The official marks go in /public/brand/ (scaler.svg, wispr-flow.svg) from each company's press kit.
 * Until a file is there, the name is set in plain type instead of an imitation of the logo.
 */
function Mark({ src, name, width }: { src: string; name: string; width: number }) {
  const [ok, setOk] = useState(true);
  // Explicit width and height reserve the mark's box before it loads, so the pill never grows when the file arrives.
  return ok ? <img src={src} alt={name} width={width} height={22} onError={() => setOk(false)} /> : <b>{name}</b>;
}

export function MadeFor({ compact = false }: { compact?: boolean }) {
  return (
    <a className={`madefor ${compact ? "is-compact" : ""}`} href="https://www.scaler.com/" aria-label="Made for Build for Bharat, the Scaler and Wispr Flow hackathon">
      <span className="madefor-k">{compact ? "Built for Bharat" : "Made for Build for Bharat"}</span>
      <span className="madefor-marks">
        <Mark src="/brand/scaler.png" name="Scaler" width={128} />
        <i aria-hidden>×</i>
        <span className="madefor-wf">
          <Mark src="/brand/wispr-flow.png" name="" width={22} />
          <b>Wispr Flow</b>
        </span>
      </span>
    </a>
  );
}
