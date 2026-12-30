// A6 · Change password (docs/design-system/screens/A6ChangePassword.md; owner, 2026-12-09): from the account menu.
// Built like A1: a Dialog on desktop, a dialog Sheet on phones above the keyboard, a real form so password managers
// work. Current password, new password (at least 10 characters) and confirm; no email involved.
import { useEffect, useId, useState, type FormEvent } from "react";
import { Button, Field } from "../ui/controls";
import { Dialog, Sheet } from "../ui/panels";
import { changePassword, MIN_PASSWORD, type ChangePasswordError } from "./auth";
import { CaptchaSlot } from "./AuthSteps";
import { useTurnstile } from "./turnstile";
import "./account.css";

const MESSAGES: Record<ChangePasswordError, string> = {
  current: "That's not your current password. Try again.",
  same: "That's your current password. Choose a new one.",
  weak: "That password is too easy to guess. Try a longer one.",
  rate: "Too many tries. Wait a minute, then try again.",
  reauth: "Enter the code we emailed to confirm this change.",
  network: "Can't reach sign-in. Check your connection.",
  other: "Couldn't change your password. Try again.",
};
/** Which field shows each error: the one to fix. The others go on the last field, as in A1. */
const FIELD: Record<ChangePasswordError, "current" | "next" | "confirm" | "code"> = { current: "current", same: "next", weak: "next", rate: "confirm", reauth: "code", network: "confirm", other: "confirm" };

export const MISMATCH = "The new passwords don't match.";

/** `initial`: the dev screens draw A6 filled in, after an error, or done. */
export function ChangePasswordDialog({ email, phone, onClose, keyboardInset, initial }: { email: string; phone: boolean; onClose: () => void; keyboardInset?: number; initial?: { current?: string; next?: string; confirm?: string; error?: ChangePasswordError; done?: boolean } }) {
  const id = useId();
  const ids = { current: `${id}-current`, next: `${id}-next`, confirm: `${id}-confirm` };
  const formId = `${id}-form`;
  const [current, setCurrent] = useState(initial?.current ?? "");
  const [next, setNext] = useState(initial?.next ?? "");
  const [confirm, setConfirm] = useState(initial?.confirm ?? "");
  // Shown only if Supabase's "Secure password change" asks to reauthenticate (an older session): a code is emailed and
  // entered here. The re-sign-in usually keeps the session recent, so this step is rarely seen.
  const [code, setCode] = useState("");
  const [reauth, setReauth] = useState(initial?.error === "reauth");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ChangePasswordError | null>(initial?.error ?? null);
  const [done, setDone] = useState(initial?.done ?? false);
  // P5: checking the current password is a password sign-in, which needs a Turnstile token (TD-029).
  const captcha = useTurnstile();

  // After a refusal, focus the field to fix with its contents selected (as A1).
  useEffect(() => {
    if (!error) return;
    const el = document.getElementById(`${id}-${FIELD[error]}`) as HTMLInputElement | null;
    el?.focus();
    el?.select();
  }, [error, id]);

  // Done: focus moves to the only action (the form's buttons are gone).
  useEffect(() => {
    if (done) document.getElementById(`${id}-done`)?.focus();
  }, [done, id]);

  // The mismatch shows once the confirmation is as long as the new password, not at the first keystroke.
  const mismatch = confirm.length >= next.length && confirm.length > 0 && confirm !== next;
  const valid = current.length > 0 && next.length >= MIN_PASSWORD && confirm === next && (!reauth || code.trim().length > 0);
  const errorFor = (field: "current" | "next" | "confirm" | "code") => (error && FIELD[error] === field ? MESSAGES[error] : null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !valid) return;
    setBusy(true);
    setError(null);
    const r = await changePassword(current, next, await captcha.token(), reauth ? code.trim() : undefined);
    setBusy(false);
    if (r.ok) setDone(true);
    else if (r.error === "reauth") setReauth(true); // Supabase emailed a code; show the field to enter it.
    else setError(r.error);
  };

  const title = done ? "Password changed" : "Change password";
  const body = done ? (
    // The body text of A4 (Keep this session?).
    <p className="t-keep__text">Use your new password the next time you sign in. Your other devices are signed out.</p>
  ) : (
    <form id={formId} className="t-signin" onSubmit={(e) => void submit(e)} noValidate>
      {/* For password managers: which account this password belongs to. */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <Field
        id={ids.current}
        label="Current password"
        type="password"
        name="current-password"
        autoComplete="current-password"
        value={current}
        onChange={(e) => {
          setCurrent(e.target.value);
          if (error === "current") setError(null);
        }}
        disabled={busy}
        autoFocus
        required
        error={errorFor("current")}
      />
      <Field
        id={ids.next}
        label="New password"
        type="password"
        name="new-password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD}
        value={next}
        onChange={(e) => {
          setNext(e.target.value);
          if (error && FIELD[error] === "next") setError(null);
        }}
        disabled={busy}
        required
        hint={`At least ${MIN_PASSWORD} characters.`}
        error={errorFor("next")}
      />
      <Field
        id={ids.confirm}
        label="Confirm new password"
        type="password"
        name="confirm-password"
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => {
          setConfirm(e.target.value);
          if (error && FIELD[error] === "confirm") setError(null);
        }}
        disabled={busy}
        required
        error={mismatch ? MISMATCH : errorFor("confirm")}
      />
      {reauth && (
        // SPEC-GAP: A6 has no code field; this reuses the standard Field, shown only when Supabase asks to reauthenticate.
        <Field
          id={`${id}-code`}
          label="Emailed code"
          type="text"
          name="one-time-code"
          autoComplete="one-time-code"
          numeric
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            if (error === "reauth") setError(null);
          }}
          disabled={busy}
          required
          hint="We emailed you a code to confirm this change."
          error={errorFor("code")}
        />
      )}
      <CaptchaSlot>{captcha.slot}</CaptchaSlot>
    </form>
  );
  const footer = done ? (
    // On phones the only action spans the sheet's footer (sheet.md).
    <Button id={`${id}-done`} variant="primary" onClick={onClose} className={phone ? "c-sheet__solo" : undefined}>
      Done
    </Button>
  ) : (
    <>
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        Cancel
      </Button>
      <Button variant="primary" type="submit" form={formId} loading={busy} disabled={!valid}>
        Change password
      </Button>
    </>
  );
  return phone ? (
    <Sheet title={title} variant="dialog" top={done ? 540 : 300} onClose={onClose} footer={footer} keyboardInset={keyboardInset}>
      {body}
    </Sheet>
  ) : (
    <Dialog title={title} onClose={onClose} footer={footer}>
      {body}
    </Dialog>
  );
}
