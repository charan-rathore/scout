import { useEffect, useState } from "react";
import type { ShopFact } from "@scout/contracts";
import { api } from "../lib/api";

const KIND: Record<ShopFact["kind"], string> = {
  product: "Sells", price: "Price", timing: "Timings", plan: "Plan", avoid: "Don't show", customer: "Customers", result: "Result", note: "Note",
};

export function useShopMemory() {
  const [facts, setFacts] = useState<ShopFact[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.memory().then((m) => setFacts(m.facts), () => setError("Scout's memory can't be reached right now."));
  }, []);
  return { facts, error, setFacts };
}

/**
 * What Scout remembers: everything it keeps for this shop, each with where it came from, private to the workspace.
 * The owner can remove one fact or all of them. Shown in the account menu.
 */
/** The setup steps have no memory page, and an unfinished shop is sent back to them, so the link would go nowhere. */
const inSetupSteps = () => location.pathname.startsWith("/app/onboarding") && !document.getElementById("memory");

export function ShopMemoryPanel({ memory: { facts, error, setFacts } }: { memory: ReturnType<typeof useShopMemory> }) {
  if (error) return <p className="memory-note">{error}</p>;
  if (!facts) return null;
  return (
    <section className="memory-panel" aria-labelledby="memory-h">
      <h3 id="memory-h">What Scout remembers <small>only you see this</small></h3>
      {facts.length === 0 ? (
        <p className="memory-note">Nothing yet. Tell Scout a price, your timings or a festival plan, and it will remember.</p>
      ) : (
        <ul>
          {facts.map((f) => (
            <li key={f.id}>
              <span className="memory-kind">{KIND[f.kind]}</span>
              <span className="memory-text" title={f.said ? `You said: ${f.said}` : undefined}>{f.text}</span>
              <button type="button" className="account-text-action" aria-label={`Forget ${f.text}`}
                onClick={() => void api.forgetFact(f.id).then(() => setFacts((x) => x?.filter((y) => y.id !== f.id) ?? null), () => undefined)}>
                Forget
              </button>
            </li>
          ))}
        </ul>
      )}
      {facts.length > 0 && (
        <button type="button" className="account-text-action" onClick={() => {
          if (confirm("Forget everything Scout remembers about this shop? Your research and reels stay. This can't be undone.")) void api.forgetAll().then(() => setFacts([]), () => undefined);
        }}>
          Forget everything
        </button>
      )}
      {!inSetupSteps() && (
        <a className="account-text-action" href="/app/profile#memory" onClick={(event) => { event.currentTarget.closest("dialog")?.close(); }}>
          Open Scout's memory
        </a>
      )}
    </section>
  );
}
