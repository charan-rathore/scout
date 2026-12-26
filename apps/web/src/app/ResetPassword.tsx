import type { FormEvent } from "react";
import { PasswordField } from "./PasswordField";

/** The screens of "Forgot password?". `reset-*` in the address is set by the server after the emailed link is opened. */
export const resetTitles = {
  ask: "Reset your password",
  reset: "Choose a new password",
  done: "Password changed",
  saved: "Password changed",
  "reset-expired": "That link no longer works",
  "reset-browser": "Open it where you asked",
  "reset-retry": "Scout couldn’t check the link",
  "reset-unavailable": "Password reset didn’t finish",
  "reset-google": "Use Google for this account",
} as const;
export type ResetView = keyof typeof resetTitles;

const problems: Partial<Record<ResetView, string>> = {
  "reset-expired": "It has expired or was already used. A link works once, within 5 minutes of asking for it.",
  "reset-browser": "A reset link only works in the browser you asked from. To reset it here, ask for a new one.",
  "reset-retry": "Nothing is wrong with your link. Try again in a moment.",
  "reset-unavailable": "Scout’s sign-in service had trouble. Ask for a new link in a moment.",
  "reset-google": "You sign in to this account with Google, so there is no Scout password to reset.",
};

export function ResetPassword({ view, email, sent, busy, error, next, google, onSubmit, onAskAgain, onBack, onDone }: {
  view: ResetView; email: string; sent: boolean; busy: boolean; error: string; next: string; google: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void; onAskAgain: () => void; onBack: () => void; onDone: () => void;
}) {
  const alert = error && <p className="signin-alert" role="alert">{error}</p>;
  const back = <button type="button" className="text-link" disabled={busy} onClick={onBack}>Back to sign in</button>;
  const submit = (idle: string, working: string) => <button className="btn btn-primary signin-submit" disabled={busy} aria-busy={busy}>
    {busy && <span className="signin-dots" aria-hidden="true"><i /><i /><i /></span>}
    {busy ? working : idle}
  </button>;

  if (view === "ask" || view === "reset") return <form onSubmit={onSubmit} aria-label={resetTitles[view]}>
    {view === "ask" ? <>
      {sent && <p className="signin-note" role="status">If that email has an account, we sent a link. Open it in this browser within 5 minutes.</p>}
      <label className="creative-field">
        Email
        <input name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} defaultValue={email} required disabled={busy} />
      </label>
      {alert}
      {submit(sent ? "Send again" : "Send reset link", "Sending…")}
      {back}
    </> : <>
      <PasswordField label="New password" fresh disabled={busy} />
      {alert}
      {submit("Save password", "Saving…")}
    </>}
  </form>;

  return <div className="signin-actions">
    <p className="signin-lede">{view === "done" ? "You’re signed in, and your other devices have been signed out of Scout."
      : view === "saved" ? "Sign in with your new password." : problems[view]}</p>
    {view === "done" ? <a className="btn btn-primary signin-submit" href={next} onClick={onDone}>Continue to Scout</a>
      : view === "saved" ? <button type="button" className="btn btn-primary signin-submit" onClick={onBack}>Sign in</button>
      : <>
        {view === "reset-google" ? <a className="signin-google" href={google} onClick={onDone}>
          <img src="/brand/google-g.png" alt="" width="200" height="204" />
          Continue with Google
        </a>
          : view === "reset-retry" ? <a className="btn btn-primary signin-submit" href="/v1/auth/recovery/callback">Try again</a>
          : <button type="button" className="btn btn-primary signin-submit" onClick={onAskAgain}>Send a new link</button>}
        {back}
      </>}
  </div>;
}
