/**
 * Business search (/app/outreach) on the landing page: who Scout would call, what it says, what came back.
 * Everything in the sheet is an invented example and says so. Calls to real businesses are simulated today
 * (docs/voice/phone.md: India's promotional-call registration is not done), and the section says that out loud.
 */
const STEPS: Array<[title: string, body: string]> = [
  ["Say who to reach", "“Cafés and bakeries near HSR Layout.” Scout searches Google Maps for them."],
  ["Pick who to call", "Up to five businesses with a phone number. You keep the ones you want."],
  ["Approve what Scout says", "The opening, your offer and the answers to likely questions, in English or Hinglish."],
  ["Scout calls", "A voice agent says it is an AI assistant calling for your business, makes your offer, stops at the first no, and brings back what each one said."],
];

const SHEET: Array<[name: string, area: string, outcome: string, tone: "yes" | "later" | "no"]> = [
  ["Café Marigold", "HSR Layout", "Interested", "yes"],
  ["Sharma Bakers", "Sector 2, HSR Layout", "Call back later", "later"],
  ["The Daily Cup", "Agara", "Not interested", "no"],
];

export function BusinessCalls() {
  return (
    <section className="calls" id="business-calls" aria-labelledby="calls-h">
      <div className="calls-copy">
        <h2 id="calls-h">Selling to other businesses? Scout finds who to call, and what to say.</h2>
        <p className="sec-lede">
          Scout is not only for shops that sell to shoppers. If your customers are cafés, clinics or other businesses, ask for them the same way you ask
          for research, and a voice agent makes the first call.
        </p>
        <ol className="calls-steps">
          {STEPS.map(([t, d]) => (
            <li key={t}>
              <b>{t}</b>
              <p>{d}</p>
            </li>
          ))}
        </ol>
        <p className="calls-note">
          <b>Today these calls are a rehearsal.</b> Scout plays each call and shows you the transcript. It dials for real only the team's own test phones,
          until India's promotional-call registration (TRAI) is done.
        </p>
        <a className="text-link" href="/app/outreach">
          Try business search <span aria-hidden="true">→</span>
        </a>
      </div>

      <figure className="calls-sheet" aria-label="Example call sheet with invented businesses">
        <figcaption>
          <b>Cafés near HSR Layout</b>
          <span className="badge-k">Replay sample</span>
        </figcaption>
        <ul className="calls-rows">
          {SHEET.map(([name, area, outcome, tone]) => (
            <li key={name}>
              <span>
                <b>{name}</b>
                <small>{area}</small>
              </span>
              <em className={`calls-out is-${tone}`}>{outcome}</em>
            </li>
          ))}
        </ul>
        <div className="calls-say" lang="hi-Latn">
          <p className="calls-who">Scout, to Café Marigold</p>
          <p>“Namaste! Kya meri baat Café Marigold se ho rahi hai?”</p>
          <p className="calls-who">Café Marigold</p>
          <p>“Haan, boliye.”</p>
          <p className="calls-who">Scout</p>
          <p>“Main Scout hoon, ek AI assistant. Main Meera Block Prints ki taraf se call kar rahi hoon.”</p>
        </div>
        <p className="calls-foot">Invented businesses and an invented call. Real ones carry the business's own name and number.</p>
      </figure>
    </section>
  );
}
