import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bird } from "../landing/Bird";
import { showLang } from "../landing/street-viz";
import { accountsApi } from "../lib/accounts";
import { Coach, coachSeen, type CoachStep } from "../lib/coach";
import { readMoveIntent } from "../lib/move-reel";
import { useKeyboardOpen } from "../lib/phone";
import "@fontsource/google-sans/latin-500.css";
import { PasswordField } from "./PasswordField";
import { ResetPassword, resetTitles, type ResetView } from "./ResetPassword";
import "../styles/signin.css";

/** Arriving from "Make this reel": Scout says the one step left, and what happens after it. */
const COACH_STEPS: CoachStep[] = [
  { sel: ".signin-google", say: { en: "One tap with Google and you're in. Scout never sees your password. Then I'll ask about your shop and write the reel.", hi: "Google से एक टैप में अंदर। आपका पासवर्ड Scout नहीं देखता। फिर मैं आपकी दुकान के बारे में पूछूँगी और रील लिखूँगी।" } },
];

/** The email form is a history entry of the same address, so Back returns here and `returnTo` never changes. */
const onEmail = () => history.state?.signin === "email";
/** Where "Forgot password?" has got to. Kept in history, not the address, so a reload after reading the email stays on the step. */
const forgotStep = () => history.state?.signin === "forgot" ? history.state as { step: ResetView; email?: string; resendAt?: number } : undefined;

export function SignIn({ demo, canReset, onDemo }: { demo: boolean; canReset: boolean; onDemo: (on: boolean) => void }) {
  const address = new URL(location.href);
  const status = address.searchParams.get("signin");
  address.searchParams.delete("signin");
  const returnTo = address.pathname + address.search;

  const [email, setEmail] = useState(() => status === "email-confirmation" || onEmail());
  const [signUp, setSignUp] = useState(false);
  // "" is the sign-in page itself; anything else is a step of "Forgot password?".
  const [view, setView] = useState<ResetView | "">(() => canReset && forgotStep()?.step || "");
  const [typed, setTyped] = useState(() => forgotStep()?.email ?? "");
  const [resendAt, setResendAt] = useState(() => forgotStep()?.resendAt ?? 0);
  const [resent, setResent] = useState(false);
  const [next, setNext] = useState(returnTo);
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
  const wasView = useRef(view);

  const reset = () => { setSignUp(false); setError(""); setSent(false); };

  // Opened straight on the form (back from the confirmation link): put the main screen behind it, so Back finds it.
  useEffect(() => {
    if (status !== "email-confirmation" || onEmail()) return;
    history.replaceState(null, "");
    history.pushState({ signin: "email" }, "");
    // once, on arrival
  }, []);

  useEffect(() => {
    const moved = () => { setEmail(onEmail()); setView(forgotStep()?.step ?? ""); reset(); };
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

  useEffect(() => {
    if (wasView.current === view) return;
    wasView.current = view;
    heading.current?.focus();
  }, [view]);

  // The fields were disabled while Scout worked, which drops focus: put it where the answer is.
  useEffect(() => { if (error) passwordField.current?.focus(); }, [error]);
  useEffect(() => { if (sent) heading.current?.focus(); }, [sent]);

  const openEmail = () => { history.pushState({ signin: "email" }, ""); setEmail(true); };
  const useGoogle = () => {
    if (onEmail()) history.back();
    else { setEmail(false); reset(); }
  };

  const askForCode = () => {
    const address = emailField.current?.value ?? typed;
    setTyped(address);
    history.pushState({ signin: "forgot", step: "ask", email: address }, "");
    reset();
    setView("ask");
  };
  const go = (step: ResetView, more: { email?: string; resendAt?: number } = {}) => {
    history.replaceState({ ...history.state, ...more, step }, "");
    setError("");
    setView(step);
  };

  async function sendCode(address: string) {
    setTyped(address);
    const { resendSeconds } = await accountsApi.recover({ email: address, returnTo });
    const until = Date.now() + resendSeconds * 1000;
    setResendAt(until);
    go("code", { email: address, resendAt: until });
  }

  /** One step of the reset at a time; `410` means the server no longer holds it. */
  async function step(run: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await run();
    } catch (e) {
      if ((e as { status?: number }).status === 410) go("expired");
      else setError((e as Error).message);
    }
    setBusy(false);
  }

  function submitReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void step(async () => {
      if (view === "ask") {
        setResent(false);
        await sendCode(String(form.get("email") ?? ""));
      } else if (view === "code") {
        const { status: found } = await accountsApi.verifyCode(String(form.get("code") ?? ""));
        go(found === "google" ? "google" : "password");
      } else {
        const result = await accountsApi.newPassword(String(form.get("password") ?? ""));
        if (result.status === "signed-in") setNext(result.returnTo);
        go(result.status === "signed-in" ? "done" : "saved");
      }
    });
  }
  const resend = () => void step(async () => { await sendCode(typed); setResent(true); });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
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
  const guided = coach && !email && !view;
  const small = email || Boolean(view);
  const google = `/v1/auth/google?${new URLSearchParams({ returnTo })}`;

  return <main className={`signin${keyboard ? " is-typing" : ""}`}>
    {/* a background, set only on wide screens, so a phone never downloads it */}
    <div className="signin-photo" role="img" aria-label="Illustration: a hand block-printing cloth"><span>Illustration</span></div>
    <div className={`signin-column${small ? " is-email" : ""}`}>
      <div className="signin-hero">
        {!guided && <a className="signin-bird" href="/" aria-label="Scout home"><Bird size={small ? 96 : 168} tile={false} /></a>}
        <h1 ref={heading} tabIndex={-1} aria-live="polite">{view ? resetTitles[view] : signUp ? "Create your Scout account" : "Sign in to Scout"}</h1>
        {!small && <p className="signin-lede">Scout remembers your shop, so you say it once.</p>}
      </div>
      {view ? (
        <ResetPassword view={view} email={typed} resendAt={resendAt} resent={resent} busy={busy} error={error} next={next} google={google}
          onSubmit={submitReset} onResend={resend} onAskAgain={() => go("ask")} onBack={() => history.back()} onDone={() => onDemo(false)} />
      ) : email ? (
        <form onSubmit={(event) => void submit(event)} aria-label={signUp ? "Create an account with email" : "Sign in with email"}>
          {note && <p className="signin-note" role="status">{note}</p>}
          <label className="creative-field">
            Email
            <input ref={emailField} name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} defaultValue={typed} required disabled={busy} />
          </label>
          <PasswordField key={signUp ? "new" : "current"} label={signUp ? "Choose a password" : "Password"} fresh={signUp} disabled={busy} inputRef={passwordField} />
          {canReset && !signUp && <button type="button" className="text-link signin-forgot" disabled={busy} onClick={askForCode}>Forgot password?</button>}
          {error && <p className="signin-alert" role="alert">{error}</p>}
          <button className="btn btn-primary signin-submit" disabled={busy} aria-busy={busy}>
            {busy && <span className="signin-dots" aria-hidden="true"><i /><i /><i /></span>}
            {busy ? (signUp ? "Creating your account…" : "Signing in…") : signUp ? "Create account" : "Sign in"}
          </button>
          <div className="signin-links">
            <button type="button" className="text-link" disabled={busy} onClick={() => { setSignUp(!signUp); setError(""); setSent(false); }}>
              {signUp ? "Already have an account? Sign in" : "New to Scout? Create an account"}
            </button>
            <button type="button" className="text-link" disabled={busy} onClick={useGoogle}>Use Google instead</button>
          </div>
        </form>
      ) : (
        <div className="signin-actions">
          {status === "failed" && <p className="signin-alert" role="alert">Google sign-in didn’t finish. Try again.</p>}
          {guided && <Coach id="sign-in" lang={showLang()} steps={COACH_STEPS} inline onDone={() => setCoach(false)} />}
          <a className="signin-google" href={google} onClick={() => onDemo(false)}>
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
