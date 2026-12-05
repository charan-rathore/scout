import { useState } from "react";
import { Mark } from "./Landing";
import { GitHubMark } from "./Sections";

/** The prompt on /doubts. Plain text, so an owner can paste it into any assistant with their reviews or comments. */
export const DOUBTS_PROMPT = `You are helping a small shop make an ad. Below are real comments, reviews or questions from buyers about a product like theirs.

1. List every doubt or worry a buyer has, in plain words (for example "Is it really hand block printed?", "Will the colour run?").
2. For each doubt, count how many comments raise it, and quote one comment exactly, word for word.
3. Sort the doubts from most to least common.
4. For the top three, write one line an ad could say or show to answer it honestly. Only use facts the shop can prove; if a claim needs proof the comments don't give, write "needs a check".
5. Do not invent comments, numbers or facts.

Reply as a table: Doubt · How many · One quote · What the ad should show.

Here are the comments:
`;

/** An illustrative result, built from the block-print example on the home page. */
const EXAMPLE = [
  { doubt: "Is it really hand block printed?", n: 5, quote: "“Colour ran in the first wash. Was it even hand block?”", show: "The block hitting the cloth, in the first three seconds" },
  { doubt: "Will the colour run?", n: 3, quote: "“Washed it once and the indigo bled onto my other clothes.”", show: "A wash test on camera, or “needs a check” until there is one" },
  { doubt: "Is ₹1,199 fair for cotton?", n: 2, quote: "“Same kurta is ₹899 on Amazon.”", show: "What makes it different, with the price on screen" },
];

export function Doubts() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(DOUBTS_PROMPT); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch { setCopied(false); }
  };
  return (
    <div className="landing doubts">
      <header className="nav is-scrolled">
        <a href="/" className="brand" aria-label="Scout home">
          <Mark />
          <span>Scout</span>
        </a>
        <div className="nav-end">
          <a className="btn btn-primary" href="/app/onboarding">
            Talk to Scout
          </a>
        </div>
      </header>
      <main id="main" className="doubts-main">
        <h1>What do buyers doubt about your product?</h1>
        <p className="sec-lede">
          A free prompt. Paste in your reviews, comments or DMs, and it lists the doubts that stop people from buying, with a real quote for each
          and what your next ad should show to answer it.
        </p>
        <div className="doubts-prompt">
          <pre aria-label="The prompt">{DOUBTS_PROMPT}<span>[paste the comments here]</span></pre>
          <div className="doubts-bar">
            <button type="button" className="btn btn-primary" onClick={copy} aria-live="polite">{copied ? "Copied" : "Copy the prompt"}</button>
            <span>Works with any assistant. Nothing is sent anywhere from this page.</span>
          </div>
        </div>
        <section className="doubts-example" aria-labelledby="doubts-ex">
          <h2 id="doubts-ex">What comes back</h2>
          <p className="doubts-note">Illustrative, from the block-print example on our home page.</p>
          <div className="doubts-table">
            <table>
              <thead><tr><th>Doubt</th><th>How many</th><th>One quote</th><th>What the ad should show</th></tr></thead>
              <tbody>
                {EXAMPLE.map((r) => (
                  <tr key={r.doubt}><td>{r.doubt}</td><td className="num">{r.n}</td><td className="doubts-q">{r.quote}</td><td>{r.show}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <p className="doubts-more">
          Scout does this for you: it finds the comments, keeps every quote with its link, and turns the answers into a reel.
        </p>
        <p className="doubts-more-link"><a className="text-link" href="/">See how Scout works <span aria-hidden="true">→</span></a></p>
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
