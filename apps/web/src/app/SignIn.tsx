import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bird } from "../landing/Bird";
import { showLang } from "../landing/street-viz";
import { accountsApi } from "../lib/accounts";
import { Coach, coachSeen, type CoachStep } from "../lib/coach";
import { readMoveIntent } from "../lib/move-reel";
import { useKeyboardOpen } from "../lib/phone";
import "@fontsource/google-sans/latin-500.css";
import "../styles/signin.css";

/** Arriving from "Make this reel": Scout says the one step left, and what happens after it. */
const COACH_STEPS: CoachStep[] = [
  { sel: ".signin-google", say: { en: "One tap with Google and you're in. Scout never sees your password. Then I'll ask about your shop and write the reel.", hi: "Google से एक टैप में अंदर। आपका पासवर्ड Scout नहीं देखता। फिर मैं आपकी दुकान के बारे में पूछूँगा और रील लिखूँगा।" } },
];

/** The email form is a history entry of the same address, so Back returns here and `returnTo` never changes. */
const onEmail = () => history.state?.signin === "email";

export function SignIn({ demo, onDemo }: { demo: boolean; onDemo: (on: boolean) => void }) {
  const address = new URL(location.href);
  const status = address.searchParams.get("signin");
  address.searchParams.delete("signin");
  const returnTo = address.pathname + address.search;

  const [email, setEmail] = useState(() => status === "email-confirmation" || onEmail());
  const [signUp, setSignUp] = useState(false);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [coach, setCoach] = useState(() => readMoveIntent() && !coachSeen("sign-in"));
  const keyboard = useKeyboardOpen();

  const heading = useRef<HTMLHeadingElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const wasEmail = useRef(email);

  const reset = () => { setSignUp(false); setShown(false); setError(""); setSent(false); };

  // Opened straight on the form (back from the confirmation link): put the main screen behind it, so Back finds it.
  useEffect(() => {
    if (status !== "email-confirmation" || onEmail()) return;
    history.replaceState(null, "");
    history.pushState({ signin: "email" }, "");
    // once, on arrival
  }, []);

  useEffect(() => {
    const moved = () => { setEmail(onEmail()); reset(); };
    addEventListener("popstate", moved);
    return () => removeEventListener("popstate", moved);
  }, []);

  // Focus follows the swap. A finger gets the heading, so the keyboard waits for a tap on a field.
  useEffect(() => {
    if (wasEmail.current === email) return;
    wasEmail.current = email;
    if (!email) opener.current?.focus();
    else (matchMedia("(pointer: fine)").matches ? emailField : heading).current?.focus();
  }, [email]);

  // The fields were disabled while Scout worked, which drops focus: put it where the answer is.
  useEffect(() => { if (error) passwordField.current?.focus(); }, [error]);
  useEffect(() => { if (sent) heading.current?.focus(); }, [sent]);

  const openEmail = () => { history.pushState({ signin: "email" }, ""); setEmail(true); };
  const useGoogle = () => {
    if (onEmail()) history.back();
    else { setEmail(false); reset(); }
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setShown(false);
    setError("");
    setSent(false);
    try {
      const result = await accountsApi.password({ mode: signUp ? "signup" : "signin", email: String(form.get("email") ?? ""), password: String(form.get("password") ?? ""), returnTo });
      if (result.status === "confirm") {
        // The email stays filled in for after the link; the password is never kept.
        if (passwordField.current) passwordField.current.value = "";
        setSignUp(false);
        setSent(true);
      } else {
        onDemo(false);
        location.assign(result.returnTo); // a full load, so the app reads the new session
        return;
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  const note = sent ? "We sent you a link. Open it in this browser to confirm your email and finish signing in."
    : !signUp && status === "email-confirmation" ? "If you confirmed your email, sign in with your password. Otherwise, open the confirmation link in the browser you used to sign up."
    : "";
  const guided = coach && !email;

  return <main className={`signin${keyboard ? " is-typing" : ""}`}>
    {/* a background, set only on wide screens, so a phone never downloads it */}
    <div className="signin-photo" role="img" aria-label="Illustration: a hand block-printing cloth"><span>Illustration</span></div>
    <div className={`signin-column${email ? " is-email" : ""}`}>
      <div className="signin-hero">
        {!guided && <a className="signin-bird" href="/" aria-label="Scout home"><Bird size={email ? 96 : 168} tile={false} /></a>}
        <h1 ref={heading} tabIndex={-1} aria-live="polite">{signUp ? "Create your Scout account" : "Sign in to Scout"}</h1>
        {!email && <p className="signin-lede">Scout remembers your shop, so you say it once.</p>}
      </div>
      {email ? (
        <form onSubmit={(event) => void submit(event)} aria-label={signUp ? "Create an account with email" : "Sign in with email"}>
          {note && <p className="signin-note" role="status">{note}</p>}
          <label className="creative-field">
            Email
            <input ref={emailField} name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} required disabled={busy} />
          </label>
          <div className="creative-field">
            <label htmlFor="signin-password">{signUp ? "Choose a password" : "Password"}</label>
            <div className="signin-password">
              <input ref={passwordField} key={signUp ? "new" : "current"} id="signin-password" name="password" type={shown ? "text" : "password"}
                autoComplete={signUp ? "new-password" : "current-password"} autoCapitalize="none" spellCheck={false}
                minLength={8} maxLength={72} required disabled={busy} aria-describedby={signUp ? "signin-hint" : undefined} />
              <button type="button" disabled={busy} aria-label={shown ? "Hide password" : "Show password"} onClick={() => setShown(!shown)}>{shown ? "Hide" : "Show"}</button>
            </div>
            {signUp && <small id="signin-hint">At least 8 characters.</small>}
          </div>
          {error && <p className="signin-alert" role="alert">{error}</p>}
          <button className="btn btn-primary signin-submit" disabled={busy} aria-busy={busy}>
            {busy && <span className="signin-dots" aria-hidden="true"><i /><i /><i /></span>}
            {busy ? (signUp ? "Creating your account…" : "Signing in…") : signUp ? "Create account" : "Sign in"}
          </button>
          <div className="signin-links">
            <button type="button" className="text-link" disabled={busy} onClick={() => { setSignUp(!signUp); setShown(false); setError(""); setSent(false); }}>
              {signUp ? "Already have an account? Sign in" : "New to Scout? Create an account"}
            </button>
            <button type="button" className="text-link" disabled={busy} onClick={useGoogle}>Use Google instead</button>
          </div>
        </form>
      ) : (
        <div className="signin-actions">
          {status === "failed" && <p className="signin-alert" role="alert">Google sign-in didn’t finish. Try again.</p>}
          {guided && <Coach id="sign-in" lang={showLang()} steps={COACH_STEPS} inline onDone={() => setCoach(false)} />}
          <a className="signin-google" href={`/v1/auth/google?${new URLSearchParams({ returnTo })}`} onClick={() => onDemo(false)}>
            <img src="/brand/google-g.png" alt="" width="200" height="204" />
            Continue with Google
          </a>
          <button ref={opener} type="button" className="text-link" onClick={openEmail}>Use email and password</button>
          {demo && <>
            <a className="text-link" href="/app" onClick={() => onDemo(true)}>See a demo shop first</a>
            <p className="signin-demo-note">The demo is read-only and needs no account.</p>
          </>}
        </div>
      )}
    </div>
  </main>;
}
