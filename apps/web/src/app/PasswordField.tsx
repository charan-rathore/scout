import { useState, type Ref } from "react";

/** A password input with Show and Hide. `fresh` is a password being chosen rather than typed again. */
export function PasswordField({ label, fresh, disabled, inputRef }: { label: string; fresh: boolean; disabled: boolean; inputRef?: Ref<HTMLInputElement> }) {
  const [shown, setShown] = useState(false);
  const visible = shown && !disabled; // never left readable while Scout is working
  return <div className="creative-field">
    <label htmlFor="signin-password">{label}</label>
    <div className="signin-password">
      <input ref={inputRef} id="signin-password" name="password" type={visible ? "text" : "password"}
        autoComplete={fresh ? "new-password" : "current-password"} autoCapitalize="none" spellCheck={false}
        minLength={8} maxLength={72} required disabled={disabled} aria-describedby={fresh ? "signin-hint" : undefined} />
      <button type="button" disabled={disabled} aria-label={visible ? "Hide password" : "Show password"} onClick={() => setShown(!visible)}>{visible ? "Hide" : "Show"}</button>
    </div>
    {fresh && <small id="signin-hint">At least 8 characters.</small>}
  </div>;
}
