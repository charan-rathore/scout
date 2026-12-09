import { useState, type FormEvent } from "react";
import { accountsApi } from "../lib/accounts";
import "../styles/signin.css";

/**
 * Sign in with an email and a password, under the Google button. The same form creates the account: someone new picks
 * "Create an account" and chooses a password. Google stays the one primary action on the screen, so this button is quiet.
 */
export function PasswordSignIn({ returnTo, onStart }: { returnTo: string; onStart?: () => void }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const signUp = mode === "signup";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setNote("");
    try {
      const result = await accountsApi.password({ mode, email: String(form.get("email") ?? ""), password: String(form.get("password") ?? ""), returnTo });
      if (result.status === "confirm") {
        setMode("signin");
        setNote("We sent you a link. Open it to confirm your email, then sign in here.");
      } else {
        onStart?.();
        location.assign(result.returnTo); // a full load, so the app reads the new session
        return;
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <form className="signin-email" onSubmit={(event) => void submit(event)} aria-label={signUp ? "Create an account with email" : "Sign in with email"}>
      <p className="signin-or">or use your email</p>
      <label className="creative-field">
        Email
        <input name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} required disabled={busy} />
      </label>
      <label className="creative-field">
        Password
        <input name="password" type="password" autoComplete={signUp ? "new-password" : "current-password"} minLength={8} maxLength={72} required disabled={busy} />
        {signUp && <small>At least 8 characters.</small>}
      </label>
      {!!error && <p className="creative-error" role="alert">{error}</p>}
      {!!note && <p className="signin-note" role="status">{note}</p>}
      <button className="btn btn-quiet" disabled={busy} aria-busy={busy}>
        {busy ? (signUp ? "Creating your account…" : "Signing in…") : signUp ? "Create account" : "Sign in"}
      </button>
      <button type="button" className="text-link signin-switch" disabled={busy}
        onClick={() => { setMode(signUp ? "signin" : "signup"); setError(""); setNote(""); }}>
        {signUp ? "Already have an account? Sign in" : "New to Scout? Create an account"}
      </button>
    </form>
  );
}
