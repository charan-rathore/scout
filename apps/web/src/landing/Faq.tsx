import { useState } from "react";
import { play } from "../lib/sound";

const FAQ: Array<[string, string]> = [
  ["Is this real research or a demo?", "Both exist, and Scout always says which one you're looking at. Live mode searches real ad libraries, Reddit and Amazon.in through Treg. Replay mode plays back recorded results, and every card is labelled as replay."],
  ["What does one question cost?", "You set a cap before anything runs. At today's Treg prices, one ad search, one Reddit search and one Amazon.in search come to under ₹2 together (about 1.6 US cents). When you change your mind, only the searches your change affects run again."],
  ["How do I know a finding is real?", "Every finding links to where it came from and when it was fetched. Scout keeps four kinds apart: an ad that exists, something a customer said, something Scout counted, and an idea for you to test. An ad existing is never presented as proof that it works."],
  ["Can I just talk in Hinglish?", "Yes. Speak or type the way you think, in English, Hindi or Hinglish. If you're vague, Scout asks one short question instead of guessing."],
  ["What happens when I change my mind halfway?", "Scout works out which research depends on what you changed, redoes only that, and keeps every earlier version. Going back to an earlier version costs nothing."],
  ["Will it post, message or spend anything for me?", "No. Scout only reads public sources, inside the budget you set. It writes to Google Docs only when you press the button."],
];

/** Questions on the right, one open at a time; the answer slides open with a grid-rows transition. */
export function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section className="band faq2" id="faq" aria-labelledby="faq-h">
      <div className="faq2-side">
        <h2 id="faq-h">Fair questions.</h2>
        <p>The questions we expect. Anything else, the code is open.</p>
        <a className="btn btn-primary" href="/app/sign-in">Try it on a real question</a>
      </div>
      <ul className="faq2-list">
        {FAQ.map(([q, a], i) => (
          <li key={q} className={open === i ? "is-open" : ""}>
            <button
              type="button"
              aria-expanded={open === i}
              aria-controls={`faq-${i}`}
              onClick={() => {
                setOpen(open === i ? -1 : i);
                play("tick");
              }}
            >
              <span>{q}</span>
              <i aria-hidden />
            </button>
            {/* a collapsed answer is only clipped and faded by CSS, so it must also be hidden from assistive technology */}
            <div className="faq2-a" id={`faq-${i}`} role={open === i ? "region" : undefined} aria-hidden={open !== i}>
              <p>{a}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
