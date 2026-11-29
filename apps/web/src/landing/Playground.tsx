import { useMemo, useState } from "react";
import { compileRules } from "@scout/compiler";
import { TASK_LABEL, type ResearchOp, type Scope } from "@scout/contracts";

const CURRENT: Scope = {
  objective: "Similar Indian sunscreen ads and white-cast complaints",
  market: "IN",
  category: "sunscreen",
  topics: ["white cast"],
  brandOrigin: "any",
  currency: "INR",
  exclude: [],
};

const EXAMPLES = [
  { text: "Yeh opening interesting hai. Find similar sunscreen ads and check if customers complain about white cast.", follow: false },
  { text: "Actually, focus on products below ₹500, but keep the earlier customer research.", follow: true },
  { text: "500 rupees se kam wale dikhao, customer research rehne do", follow: true },
  { text: "Make it Indian brands only, but not Lakmé", follow: true },
  { text: "go back to the original", follow: true },
  { text: "show sunscreens above ₹800 and under ₹500", follow: false },
];

function Chips({ op }: { op: ResearchOp }) {
  const chips: Array<{ k: string; v: string; tone?: string }> = [];
  if (op.operation === "create_investigation") {
    const s = op.scope;
    chips.push({ k: "Category", v: s.category });
    if (s.topics.length) chips.push({ k: "Angle", v: s.topics.join(", ") });
    if (s.brandOrigin === "indian") chips.push({ k: "Brands", v: "Indian only" });
    if (s.priceMax) chips.push({ k: "Under", v: `₹${s.priceMax}` });
    if (s.priceMin) chips.push({ k: "Over", v: `₹${s.priceMin}` });
    for (const x of s.exclude) chips.push({ k: "Not", v: x, tone: "plum" });
    for (const t of op.requestedTasks) chips.push({ k: "Research", v: TASK_LABEL[t], tone: "forest" });
  } else if (op.operation === "revise_investigation") {
    const p = op.scopePatch;
    if (p.priceMax !== undefined) chips.push({ k: "Under", v: p.priceMax === null ? "no cap" : `₹${p.priceMax}` });
    if (p.priceMin !== undefined) chips.push({ k: "Over", v: p.priceMin === null ? "no minimum" : `₹${p.priceMin}` });
    if (p.brandOrigin) chips.push({ k: "Brands", v: p.brandOrigin === "indian" ? "Indian only" : "Any" });
    if (p.topics) chips.push({ k: "Angle", v: p.topics.join(", ") });
    for (const x of p.exclude ?? []) chips.push({ k: "Not", v: x, tone: "plum" });
    for (const t of op.preserve) chips.push({ k: "Keep", v: TASK_LABEL[t], tone: "forest" });
    for (const t of op.requestedTasks) chips.push({ k: "Research", v: TASK_LABEL[t] });
  } else if (op.operation === "restore_revision") {
    chips.push({ k: "Bring back", v: `revision ${op.targetRevision}`, tone: "forest" });
  } else if (op.operation === "export_investigation") {
    chips.push({ k: "Export", v: op.format.replace("_", " ") });
  }
  return (
    <ul className="chips">
      {chips.map((c, i) => (
        <li key={`${c.k}-${i}`} className={`chip ${c.tone ? `chip-${c.tone}` : ""}`} style={{ animationDelay: `${i * 40}ms` }}>
          <span>{c.k}</span>
          {c.v}
        </li>
      ))}
    </ul>
  );
}

const VERB: Record<ResearchOp["operation"], string> = {
  create_investigation: "Start an investigation",
  revise_investigation: "Change the current one",
  restore_revision: "Bring back an earlier version",
  export_investigation: "Export",
  clarify: "Ask you first",
};

export function Playground() {
  const [text, setText] = useState(EXAMPLES[1]!.text);
  const [follow, setFollow] = useState(true);
  const op = useMemo(() => {
    try {
      return compileRules(text, follow ? { current: { revision: 2, parentRevision: 1, scope: CURRENT } } : {});
    } catch {
      return null;
    }
  }, [text, follow]);

  return (
    <div className="play">
      <div className="play-input">
        <label htmlFor="say" className="play-label">
          Say it the way you would say it
        </label>
        <textarea id="say" rows={3} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        <div className="play-row">
          <label className="toggle">
            <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
            <span>An investigation is already open</span>
          </label>
          <span className="play-hint">Runs Scout's real intent compiler in your browser. Wispr Flow dictation works in this box.</span>
        </div>
        <ul className="examples" aria-label="Try an example">
          {EXAMPLES.map((e) => (
            <li key={e.text}>
              <button
                className={`example ${e.text === text ? "is-on" : ""}`}
                onClick={() => {
                  setText(e.text);
                  setFollow(e.follow);
                }}
              >
                {e.text}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="play-out" aria-live="polite">
        {op ? (
          <>
            <p className={`play-verb ${op.operation === "clarify" ? "is-ask" : ""}`}>{VERB[op.operation]}</p>
            {op.operation === "clarify" ? (
              <>
                <p className="play-question">{op.question}</p>
                {op.options.length > 0 && (
                  <ul className="chips">
                    {op.options.map((o) => (
                      <li key={o} className="chip chip-plum">
                        {o}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <Chips op={op} />
            )}
            <details className="play-ir">
              <summary>Structured operation</summary>
              <pre>{JSON.stringify(op, null, 2)}</pre>
            </details>
          </>
        ) : (
          <p className="play-question">Keep talking.</p>
        )}
      </div>
    </div>
  );
}
