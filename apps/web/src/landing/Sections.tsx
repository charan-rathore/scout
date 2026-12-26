import { useState } from "react";
import { play } from "../lib/sound";
import { Bird } from "./Bird";

/* ------------------------------------------------------------------ things you could say */

const SAYINGS: Array<[lang: string, text: string]> = [
  ["Hinglish", "Yeh opening interesting hai, similar ads dhoondo"],
  ["हिन्दी", "ग्राहक हमारी फ़िल्टर कॉफ़ी के बारे में क्या कहते हैं?"],
  ["English", "Do buyers complain about white cast under ₹500?"],
  ["Hinglish", "Sirf Indian brands, aur Himalaya nahi"],
  ["English", "Go back to the first version"],
  ["हिन्दी", "असल में, सिर्फ़ ₹1,500 से कम वाले दिखाओ"],
  ["Hinglish", "Customer research rakhna, ads dobara dekho"],
  ["English", "What do people hate about sticky moisturisers?"],
  ["हिन्दी", "इस रील की पहली तीन सेकंड जैसे विज्ञापन ढूँढो"],
  ["Hinglish", "Diwali wale gifting ads kaise open karte hain?"],
];

/** Two rows of sentences drifting in opposite directions. Hover pauses; a click starts that question. */
export function Sayings() {
  const rows = [SAYINGS.slice(0, 5), SAYINGS.slice(5)];
  return (
    <section className="say" aria-labelledby="say-h">
      <h2 id="say-h" className="say-h">
        No prompts. <em>Say it the way you'd tell a colleague.</em>
      </h2>
      {rows.map((row, r) => (
        <div key={r} className={`say-row ${r ? "is-rev" : ""}`}>
          <ul>
            {[...row, ...row].map(([lang, text], i) => (
              <li key={i} aria-hidden={i >= row.length}>
                <a onFocus={({ currentTarget }) => {
                  if (currentTarget.matches(":focus-visible")) currentTarget.scrollIntoView({ block: "nearest", inline: "center", behavior: "instant" });
                }} href={`/app/sign-in?q=${encodeURIComponent(text)}`} tabIndex={i >= row.length ? -1 : 0} lang={lang === "हिन्दी" ? "hi" : lang === "Hinglish" ? "hi-Latn" : "en"}>
                  <i>{lang}</i>
                  {text}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/* ------------------------------------------------------------------ how it works */

const HOW: Array<[title: string, body: string]> = [
  ["Say it", "Tap Scout and talk, in English, Hindi or Hinglish."],
  ["Scout checks", "Buyers, rival ads and prices, each with its source."],
  ["Change your mind", "Only what changed is searched again."],
  ["Get the reel", "Shots, voice and receipts, ready to post."],
];

export function HowSteps() {
  return (
    <ol className="how-steps">
      {HOW.map(([title, body]) => (
        <li key={title}>
          <h3>{title}</h3>
          <p>{body}</p>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ who it's for */

type Person = {
  label: string; who: string; role: string; said: string; lang: string;
  tip: string; art: "block" | "cafe" | "tube";
};
const PEOPLE: Person[] = [
  {
    label: "Studio",
    who: "Block-print studio",
    role: "Jaipur",
    said: "अगर लोग पूछें कि प्रिंट हाथ से बना है, तो क्या दिखाऊँ?",
    lang: "hi",
    tip: "Show the block meeting the cloth, then lift it in one uncut shot so buyers see the print appear.",
    art: "block",
  },
  {
    label: "Café",
    who: "Filter coffee café",
    role: "Bengaluru",
    said: "Breakfast khatam hai. Ab filter coffee kaise dikhaun?",
    lang: "hi-Latn",
    tip: "Leave breakfast out of today’s post. Film the coffee pour and finish with the price on your menu.",
    art: "cafe",
  },
  {
    label: "Skincare",
    who: "Skincare brand",
    role: "Mumbai",
    said: "Find Indian sunscreen ads under ₹500 and check if people complain about white cast.",
    lang: "en",
    tip: "Check the price for the same pack size. Then film the sunscreen going on in daylight, without a filter.",
    art: "tube",
  },
];

export function WhoFor() {
  const [selected, select] = useState(0);
  return (
    <section className="who" id="impact" aria-labelledby="who-h">
      <header className="sec-head">
        <h2 id="who-h">Built for the people who make <em>India’s ads on a phone.</em></h2>
        <p className="sec-lede">
          Three sample shops. A question from each owner and one shot they could film today.
        </p>
      </header>
      <div className="who-select" role="group" aria-label="Choose a shop example">
        {PEOPLE.map((p, i) => (
          <button key={p.art} type="button" aria-pressed={i === selected} aria-controls={`case-${p.art}`} onClick={() => select(i)}>{p.label}</button>
        ))}
      </div>
      <div className="who-grid">
        {PEOPLE.map((p, i) => (
          <article key={p.who} id={`case-${p.art}`} data-selected={i === selected} className="who-card">
            <header>
              <div className="who-photo" aria-hidden="true">
                <img src="/shop-examples.jpg" alt="" loading="lazy" width="1024" height="1536" />
              </div>
              <div className="who-caption">
                <h3>{p.who}</h3>
                <span>{p.role}</span>
              </div>
            </header>
            <figure className="who-said">
              <blockquote lang={p.lang} className={p.lang === "hi" ? "is-deva" : ""}>
                “{p.said}”
              </blockquote>
            </figure>
            <p className="who-tip">{p.tip}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function RewindExample() {
  const [rewound, setRewound] = useState(false);
  return (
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
