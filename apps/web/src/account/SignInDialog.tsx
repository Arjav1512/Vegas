// A1 · Sign in (docs/design-system/screens/A1SignIn.md): a Dialog on desktop, a dialog Sheet on phones, over whatever
// the player was doing, so a filled-in Create table form or a seat at the table is never lost (owner, 2026-12-07).
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { Button, Field } from "../ui/controls";
import { Dialog, Sheet } from "../ui/panels";
import { signIn, type SignInError } from "./auth";
import { CaptchaSlot } from "./AuthSteps";
import "./account.css";

const MESSAGES: Record<SignInError, string> = {
  credentials: "That email and password don't match. Try again.",
  rate: "Too many tries. Wait a minute, then try again.",
  network: "Can't reach sign-in. Check your connection.",
  other: "Couldn't sign in. Try again.",
};

/**
 * `initial`: the dev screens draw A1 after a failed attempt (email, password and the error).
 * `captchaToken`: Turnstile's next token (P5), drawn in `captcha`.
 */
export function SignInDialog({ phone, onClose, onSignedIn, onForgot, onCreate, captcha, captchaToken, keyboardInset, initial }: { phone: boolean; onClose: () => void; onSignedIn: () => void; onForgot?: () => void; onCreate?: () => void; captcha?: ReactNode; captchaToken?: () => Promise<string | undefined>; keyboardInset?: number; initial?: { email: string; password: string; error: SignInError } }) {
  const id = useId();
  const emailId = `${id}-email`;
  const passwordId = `${id}-password`;
  const formId = `${id}-form`;
  const [email, setEmail] = useState(initial?.email ?? "");
  const [password, setPassword] = useState(initial?.password ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SignInError | null>(initial?.error ?? null);

  // After a failed attempt the password is usually what's wrong: focus it with its contents selected (owner change 4).
  useEffect(() => {
    if (!error) return;
    const el = document.getElementById(passwordId) as HTMLInputElement | null;
    el?.focus();
    el?.select();
  }, [error, passwordId]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !email.trim() || !password) return;
    setBusy(true);
    setError(null);
    const r = await signIn(email, password, await captchaToken?.());
    setBusy(false);
    if (r.ok) onSignedIn();
    else setError(r.error);
  };

  const body = (
    <form id={formId} className="t-signin" onSubmit={(e) => void submit(e)} noValidate>
      <Field id={emailId} label="Email" type="email" name="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} autoFocus required />
      <Field
        id={passwordId}
        label="Password"
        type="password"
        name="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        disabled={busy}
        required
        {...(error ? { error: MESSAGES[error] } : {})}
      />
      <CaptchaSlot>{captcha}</CaptchaSlot>
      {/* P5 (review pack): the invitation note gives way to Forgot password and Create an account. */}
      <div className="t-auth__links">
        <Button variant="ghost" size="s" onClick={onForgot} disabled={busy}>
          Forgot password?
        </Button>
      </div>
      <div className="t-auth__links">
        <span className="t-signin__note">New to Vegas?</span>
        <Button variant="ghost" size="s" onClick={onCreate} disabled={busy}>
          Create an account
        </Button>
      </div>
    </form>
  );
  const footer = (
    <>
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        Cancel
      </Button>
      <Button variant="primary" type="submit" form={formId} loading={busy} disabled={!email.trim() || !password}>
        Sign in
      </Button>
    </>
  );
  return phone ? (
    <Sheet title="Sign in" variant="dialog" top={300} onClose={onClose} footer={footer} keyboardInset={keyboardInset}>
      {body}
    </Sheet>
  ) : (
    <Dialog title="Sign in" onClose={onClose} footer={footer}>
      {body}
    </Dialog>
  );
}
