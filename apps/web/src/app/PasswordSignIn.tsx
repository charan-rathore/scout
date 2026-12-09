import { useState, type FormEvent } from "react";
import { accountsApi } from "../lib/accounts";
import "../styles/signin.css";

export type PasswordMode = "signin" | "signup";

export function PasswordSignIn({ mode, onModeChange, returnTo, onStart }: {
  mode: PasswordMode; onModeChange: (mode: PasswordMode) => void; returnTo: string; onStart?: () => void;
}) {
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
        onModeChange("signin");
        setNote("We sent you a link. Open it in this browser to confirm your email and finish signing in.");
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
      <button type="button" className="text-link signin-switch" disabled={busy}
        onClick={() => { onModeChange(signUp ? "signin" : "signup"); setError(""); setNote(""); }}>
        {signUp ? "Already have an account? Sign in" : "New to Scout? Create an account"}
      </button>
      <label className="creative-field">
        Email
        <input name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} required disabled={busy} />
      </label>
      <label className="creative-field">
        {signUp ? "Choose a password" : "Password"}
        <input key={mode} name="password" type="password" autoComplete={signUp ? "new-password" : "current-password"} minLength={8} maxLength={72} required disabled={busy} />
        {signUp && <small>At least 8 characters.</small>}
      </label>
      {!!error && <p className="creative-error" role="alert">{error}</p>}
      {!!note && <p className="signin-note" role="status">{note}</p>}
      <button className="btn btn-quiet" disabled={busy} aria-busy={busy}>
        {busy ? (signUp ? "Creating your account…" : "Signing in…") : signUp ? "Create account" : "Sign in"}
      </button>
    </form>
  );
}
