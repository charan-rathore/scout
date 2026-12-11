/**
 * Where the owner is on the way from "my shop" to "a reel", always one glance away. Scout lights the step it is on and
 * offers the next thing to do as one tap. Shown once the owner has started, so the first screen stays a single question.
 */
export type JourneyStepId = "shop" | "found" | "street" | "move" | "reel";

export const JOURNEY: Array<{ id: JourneyStepId; hi: string; en: string }> = [
  { id: "shop", hi: "Dukaan", en: "Your shop" },
  { id: "found", hi: "Mil gayi", en: "Found" },
  { id: "street", hi: "Gali padhi", en: "Street read" },
  { id: "move", hi: "Is hafte ka kaam", en: "This week's move" },
  { id: "reel", hi: "Reel", en: "Reel" },
];

/** The step Scout is on now. Pure, so it is tested. */
export function journeyAt(o: { kind: "idle" | "loading" | "error" | "done"; foundShop: boolean }): JourneyStepId {
  if (o.kind === "done") return "move";
  if (o.kind === "loading") return o.foundShop ? "street" : "found";
  return "shop";
}

export function Journey({ at, lang, next }: { at: JourneyStepId; lang: "hi" | "en"; next?: { label: string; onClick?: () => void; href?: string } }) {
  const now = JOURNEY.findIndex((s) => s.id === at);
  return (
    <nav className="journey" aria-label={lang === "hi" ? "Aap kahan tak pahunche" : "Where you are"}>
      <ol>
        {JOURNEY.map((s, i) => (
          <li key={s.id} className={i < now ? "is-done" : i === now ? "is-now" : ""} aria-current={i === now ? "step" : undefined}>
            <span className="journey-dot" aria-hidden="true">{i < now ? "✓" : i + 1}</span>
            <span className="journey-label">{lang === "hi" ? s.hi : s.en}</span>
          </li>
        ))}
      </ol>
      {next && (next.href
        ? <a className="journey-next" href={next.href}>{next.label} <span aria-hidden="true">→</span></a>
        : <button type="button" className="journey-next" onClick={next.onClick}>{next.label} <span aria-hidden="true">→</span></button>)}
    </nav>
  );
}
