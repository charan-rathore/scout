import { useState } from "react";
import type { StreetReport, WeeklyMove } from "@scout/contracts";
import { api, ScoutApiError } from "../lib/api";

/**
 * "Scout, call me": one tap and a number, and Scout rings the owner to talk this week's move through. Many owners would
 * rather hear it than read it. Shown only when the server can place the call.
 */
export function CallMe({ report, move }: { report: StreetReport; move: WeeklyMove }) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "calling" } | { kind: "done"; to: string } | { kind: "error"; message: string }>({ kind: "idle" });
  const send = async () => {
    setState({ kind: "calling" });
    try {
      const r = await api.callMe({
        phone,
        shop: report.shop.title,
        area: report.shop.address,
        promote: move.promote.what,
        hook: move.promote.hook,
        why: move.reasons.map((x) => x.spoken).join(" "),
        avoid: move.avoid?.spoken,
        street: report.spoken,
      });
      setState({ kind: "done", to: r.to });
    } catch (e) {
      setState({ kind: "error", message: e instanceof ScoutApiError ? e.message : "Scout couldn't place the call just now." });
    }
  };
  if (state.kind === "done") {
    return (
      <p className="call-me is-done" role="status">
        <span className="call-ring" aria-hidden="true" /> Scout aapko call kar raha hai ({state.to}). Phone uthaiye, do minute ki baat hai.
      </p>
    );
  }
  return (
    <div className="call-me">
      {!open ? (
        <button type="button" className="btn btn-quiet call-me-open" onClick={() => setOpen(true)}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6.5 3.5l2 3.5-1.6 1.4a9 9 0 004.7 4.7l1.4-1.6 3.5 2-1 2.6c-.3.6-1 1-1.7.9C8.6 16.4 3.6 11.4 3 5.2c-.1-.7.3-1.4.9-1.7z" /></svg>
          Padhna nahi, sunna hai? Scout aapko call kare
        </button>
      ) : (
        <form className="call-me-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <label htmlFor="call-me-phone">Aapka mobile number</label>
          <div className="call-me-row">
            <span className="call-me-cc">+91</span>
            <input id="call-me-phone" inputMode="tel" autoComplete="tel-national" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={16} />
            <button className="btn btn-primary" disabled={state.kind === "calling" || phone.replace(/\D/g, "").length < 10}>
              {state.kind === "calling" ? "Lagaa raha hoon…" : "Call me"}
            </button>
          </div>
          <p className="call-me-note">{state.kind === "error" ? state.message : "Scout ek AI helper hai. Sirf isi plan ke liye ek call, aur kuch nahi."}</p>
        </form>
      )}
    </div>
  );
}
