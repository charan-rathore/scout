import { useEffect, useState, type FormEvent } from "react";
import { PasswordField } from "./PasswordField";

/** The screens of "Forgot password?": the email, the code from it, then the new password. */
export const resetTitles = {
  ask: "Reset your password",
  code: "Enter your code",
  password: "Choose a new password",
  done: "Password changed",
  saved: "Password changed",
  expired: "Ask for a new code",
  google: "Use Google for this account",
} as const;
export type ResetView = keyof typeof resetTitles;

const messages: Partial<Record<ResetView, string>> = {
  done: "You’re signed in, and your other devices have been signed out of Scout.",
  saved: "Sign in with your new password.",
  expired: "That code can’t be used any more. A code works once, for 15 minutes, and allows five tries.",
  google: "You sign in to this account with Google, so there is no Scout password to reset.",
};

/** Whole seconds until a new code can be asked for. */
function useWait(until: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

export function ResetPassword({ view, email, resendAt, resent, busy, error, next, google, onSubmit, onResend, onAskAgain, onBack, onDone }: {
  view: ResetView; email: string; resendAt: number; resent: boolean; busy: boolean; error: string; next: string; google: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void; onResend: () => void; onAskAgain: () => void; onBack: () => void; onDone: () => void;
}) {
  const wait = useWait(resendAt);
  const alert = error && <p className="signin-alert" role="alert">{error}</p>;
  const link = (label: string, onClick: () => void, off = false) =>
    <button type="button" className="text-link" disabled={busy || off} onClick={onClick}>{label}</button>;
  const submit = (idle: string, working: string) => <button className="btn btn-primary signin-submit" disabled={busy} aria-busy={busy}>
    {busy && <span className="signin-dots" aria-hidden="true"><i /><i /><i /></span>}
    {busy ? working : idle}
  </button>;

  if (view === "ask") return <form key={view} onSubmit={onSubmit} aria-label={resetTitles[view]}>
    <label className="creative-field">
      Email
      <input name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} defaultValue={email} required disabled={busy} />
    </label>
    {alert}
    {submit("Send code", "Sending…")}
    {link("Back to sign in", onBack)}
  </form>;

  if (view === "code") return <form key={view} onSubmit={onSubmit} aria-label={resetTitles[view]}>
    <p className="signin-note" role="status">If {email} has an account, we sent it a {resent ? "new " : ""}code. It works for 15 minutes.</p>
    <label className="creative-field">
      Code from the email
      {/* no pattern or short maxLength: a pasted "123 456" must land whole */}
      <input name="code" className="signin-code" inputMode="numeric" autoComplete="one-time-code" maxLength={20} required disabled={busy} />
    </label>
    {alert}
    {submit("Continue", "Checking…")}
    <div className="signin-links">
      {link(wait ? `Send a new code in ${wait}s` : "Send a new code", onResend, wait > 0)}
      {link("Use a different email", onAskAgain)}
    </div>
  </form>;

  if (view === "password") return <form key={view} onSubmit={onSubmit} aria-label={resetTitles[view]}>
    <PasswordField label="New password" fresh disabled={busy} />
    {alert}
    {submit("Save password", "Saving…")}
  </form>;

  return <div className="signin-actions">
    <p className="signin-lede">{messages[view]}</p>
    {view === "done" ? <a className="btn btn-primary signin-submit" href={next} onClick={onDone}>Continue to Scout</a>
      : view === "saved" ? <button type="button" className="btn btn-primary signin-submit" onClick={onBack}>Sign in</button>
      : <>
        {view === "google" ? <a className="signin-google" href={google} onClick={onDone}>
          <img src="/brand/google-g.png" alt="" width="200" height="204" />
          Continue with Google
        </a>
          : <button type="button" className="btn btn-primary signin-submit" onClick={onAskAgain}>Send a new code</button>}
        {link("Back to sign in", onBack)}
      </>}
  </div>;
}
