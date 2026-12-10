import { useEffect, useState } from "react";
import type { BusinessProfile, MarketKind, MarketSuggestion } from "@scout/contracts";
import { api } from "../lib/api";
import { play } from "../lib/sound";
import { businessCallsShown } from "../lib/features";

const OPTIONS: Array<{ kind: MarketKind; label: string; hint: string }> = [
  { kind: "b2c", label: "People", hint: "Shoppers, diners, students, patients" },
  { kind: "b2b", label: "Other businesses", hint: "Cafés, shops, offices, brands" },
  { kind: "both", label: "Both", hint: "People and businesses" },
];

/**
 * Who does the business sell to? Scout pre-selects its guess and says why; the owner's tap is the answer (saved as theirs).
 * Either answer can be changed later. Business calls stay one link away, including after onboarding.
 */
export function MarketChoice({ profile, onSaved, callsLink = true }: { profile: BusinessProfile; onSaved: (next: BusinessProfile) => void; callsLink?: boolean }) {
  const [suggestion, setSuggestion] = useState<MarketSuggestion | undefined>(profile.marketSuggestion);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirmed = profile.market;
  const selected = confirmed ?? suggestion?.kind;

  useEffect(() => {
    if (profile.marketSuggestion) return;
    const controller = new AbortController();
    api.market(controller.signal).then((r) => !controller.signal.aborted && setSuggestion(r.suggestion), () => undefined);
    return () => controller.abort();
  }, [profile.id, profile.marketSuggestion]);

  async function save(kind: MarketKind) {
    setBusy(true);
    setError("");
    try {
      onSaved(await api.editProfile({ market: kind }));
      play("tick", 0.5);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
    <section className="market" aria-labelledby="market-heading">
      <h3 id="market-heading">Who buys from you?</h3>
      <fieldset className="market-options" disabled={busy}>
        <legend className="sr-only">Who buys from you</legend>
        {OPTIONS.map((o) => (
          <label key={o.kind} className={selected === o.kind ? "is-on" : ""}>
            <input type="radio" name="market" value={o.kind} checked={selected === o.kind} onChange={() => void save(o.kind)} />
            <b>{o.label}</b>
            <small>{o.hint}</small>
          </label>
        ))}
      </fieldset>
      {!confirmed && suggestion && (
        <div className="market-why">
          <p>Scout’s guess{suggestion.reasons.length ? `: ${suggestion.reasons[0]}.` : "."} Is that right?</p>
          <button type="button" className="text-link" disabled={busy} onClick={() => void save(suggestion.kind)}>Yes, that’s right</button>
        </div>
      )}
      {confirmed && <p className="market-why">Saved as your answer.</p>}
      {error && <p className="creative-error" role="alert">{error}</p>}
    </section>
    {/* Business calls are offered whichever answer was picked; the search itself opens once the answer is other businesses or both. */}
    {callsLink && businessCallsShown && <section className="market-calls" aria-labelledby="market-calls-heading">
      <h3 id="market-calls-heading">Business calls</h3>
      <p>Scout finds cafés, shops and offices near you, writes what to say in English or Hinglish, and rehearses the calls. For now they are simulated, and you can hear one on your own phone.</p>
      <a className="text-link" href="/app/outreach">Find businesses to call <span aria-hidden="true">→</span></a>
    </section>}
    </>
  );
}
