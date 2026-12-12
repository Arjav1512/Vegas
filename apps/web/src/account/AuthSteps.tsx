// P5 · open sign-up (review pack, 2026-12-12; specs to come in design-system/screens/ once approved). The steps that
// follow A1 Sign in, in the same Dialog (desktop) or dialog Sheet (phone), so the page underneath (an invite, a
// filled-in Create table form, a seat) is never left:
//   A7 Create an account / A10 Reset your password: the email, then "Send code";
//   A8 Enter the code: 6 digits from the email, resend after 60 s;
//   A9 Create a password / Set a new password: at least 10 characters, twice.
// Every element is an existing component used unchanged: Field, Button (primary, secondary, ghost s), Dialog, Sheet.
// SPEC-GAP: the design system has no inline text link; "Forgot password?", "Create an account", "Terms" and "Privacy"
// are ghost buttons, size s.
// Presentation only: the flow (supabase-js calls, the Turnstile token, the 60 s countdown) drives it through props.
import { useId, type FormEvent, type ReactNode } from "react";
import { Button, Field } from "../ui/controls";
import { Dialog, Sheet } from "../ui/panels";
import { MIN_PASSWORD } from "./auth";
import "./account.css";

export type EmailPurpose = "signup" | "reset";
export type CodeError = "wrong" | "expired" | "rate" | "network" | "other";
export type SendError = "invalid" | "rate" | "captcha" | "network" | "other";
export type PasswordError = "weak" | "same" | "network" | "other";

const SEND_MESSAGES: Record<SendError, string> = {
  invalid: "Enter an email address like you@example.com.",
  rate: "Too many codes asked for. Wait a few minutes, then try again.",
  captcha: "We couldn't check you're a person. Try again.",
  network: "Can't reach sign-in. Check your connection.",
  other: "Couldn't send a code. Try again.",
};
export const CODE_MESSAGES: Record<CodeError, string> = {
  wrong: "That code isn't right. Check the email and try again.",
  expired: "That code has expired. Send a new one.",
  rate: "Too many tries. Wait a few minutes, then try again.",
  network: "Can't reach sign-in. Check your connection.",
  other: "Couldn't check the code. Try again.",
};
const PASSWORD_MESSAGES: Record<PasswordError, string> = {
  weak: "That password is too easy to guess. Try a longer one.",
  same: "That's your current password. Choose a new one.",
  network: "Can't reach sign-in. Check your connection.",
  other: "Couldn't save your password. Try again.",
};
export const PASSWORDS_DIFFER = "The passwords don't match.";

/** The Dialog or Sheet around every step, as A1 and A6 do it. */
function Shell({ title, phone, onClose, footer, keyboardInset, children }: { title: string; phone: boolean; onClose: () => void; footer: ReactNode; keyboardInset?: number | undefined; children: ReactNode }) {
  return phone ? (
    <Sheet title={title} variant="dialog" top={300} onClose={onClose} footer={footer} keyboardInset={keyboardInset}>
      {children}
    </Sheet>
  ) : (
    <Dialog title={title} onClose={onClose} footer={footer}>
      {children}
    </Dialog>
  );
}

/** Where Cloudflare Turnstile draws its check, only when it needs the person to act (Managed, interaction-only). */
export function CaptchaSlot({ children }: { children?: ReactNode }) {
  return children ? <div className="t-auth__captcha">{children}</div> : null;
}

// ---------------------------------------------------------------- A7 / A10 · the email

export function EmailStep({
  purpose,
  phone,
  email,
  busy = false,
  error = null,
  captcha,
  keyboardInset,
  onEmail,
  onSubmit,
  onClose,
  onSignIn,
  onTerms,
  onPrivacy,
}: {
  purpose: EmailPurpose;
  phone: boolean;
  email: string;
  busy?: boolean;
  error?: SendError | null;
  captcha?: ReactNode;
  keyboardInset?: number | undefined;
  onEmail?: (v: string) => void;
  onSubmit?: () => void;
  onClose: () => void;
  onSignIn?: () => void;
  onTerms?: () => void;
  onPrivacy?: () => void;
}) {
  const id = useId();
  const formId = `${id}-form`;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy && email.trim()) onSubmit?.();
  };
  const title = purpose === "signup" ? "Create an account" : "Reset your password";
  return (
    <Shell
      title={title}
      phone={phone}
      onClose={onClose}
      keyboardInset={keyboardInset}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form={formId} loading={busy} disabled={!email.trim()}>
            Send code
          </Button>
        </>
      }
    >
      <form id={formId} className="t-signin" onSubmit={submit} noValidate>
        <Field
          id={`${id}-email`}
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => onEmail?.(e.target.value)}
          disabled={busy}
          autoFocus
          required
          hint={purpose === "signup" ? "We'll email you a 6-digit code." : "If an account uses this address, we'll email it a 6-digit code."}
          error={error ? SEND_MESSAGES[error] : null}
        />
        <CaptchaSlot>{captcha}</CaptchaSlot>
        {purpose === "signup" ? (
          <>
            <p className="t-signin__note">By creating an account you accept the Terms and the Privacy notice.</p>
            <div className="t-auth__links">
              <Button variant="ghost" size="s" onClick={onTerms}>
                Terms
              </Button>
              <Button variant="ghost" size="s" onClick={onPrivacy}>
                Privacy notice
              </Button>
            </div>
          </>
        ) : null}
        <div className="t-auth__links">
          <span className="t-signin__note">{purpose === "signup" ? "Already have an account?" : "Remembered it?"}</span>
          <Button variant="ghost" size="s" onClick={onSignIn}>
            Sign in
          </Button>
        </div>
      </form>
    </Shell>
  );
}

// ---------------------------------------------------------------- A8 · the code

export function CodeStep({
  purpose,
  phone,
  email,
  code,
  busy = false,
  error = null,
  resendIn = 0,
  resent = false,
  resending = false,
  captcha,
  keyboardInset,
  onCode,
  onSubmit,
  onResend,
  onChangeEmail,
  onClose,
}: {
  purpose: EmailPurpose;
  phone: boolean;
  email: string;
  code: string;
  busy?: boolean;
  error?: CodeError | null;
  /** Seconds until another code can be sent (60 after each send); 0 = now. */
  resendIn?: number;
  /** A new code was just sent: only the newest works. */
  resent?: boolean;
  resending?: boolean;
  captcha?: ReactNode;
  keyboardInset?: number | undefined;
  onCode?: (v: string) => void;
  onSubmit?: () => void;
  onResend?: () => void;
  onChangeEmail?: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const formId = `${id}-form`;
  const ready = /^\d{6}$/.test(code);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy && ready) onSubmit?.();
  };
  const wait = `${Math.floor(resendIn / 60)}:${String(resendIn % 60).padStart(2, "0")}`;
  return (
    <Shell
      title="Enter the code"
      phone={phone}
      onClose={onClose}
      keyboardInset={keyboardInset}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form={formId} loading={busy} disabled={!ready}>
            Continue
          </Button>
        </>
      }
    >
      <form id={formId} className="t-signin" onSubmit={submit} noValidate>
        <p className="t-keep__text">
          {purpose === "signup" ? "We sent a 6-digit code to " : "If an account uses this address, we sent a 6-digit code to "}
          <b>{email}</b>. It works for 10 minutes.
        </p>
        <Field
          id={`${id}-code`}
          label="Code"
          name="code"
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          mono
          value={code}
          onChange={(e) => onCode?.(e.target.value.replace(/\D/g, "").slice(0, 6))}
          disabled={busy}
          autoFocus
          required
          hint={resent ? "New code sent. Only the newest code works." : "No email? Check your spam folder."}
          error={error ? CODE_MESSAGES[error] : null}
        />
        <CaptchaSlot>{captcha}</CaptchaSlot>
        <div className="t-auth__links">
          <Button variant="ghost" size="s" onClick={onResend} disabled={resendIn > 0 || busy} loading={resending}>
            {resendIn > 0 ? `Send a new code in ${wait}` : "Send a new code"}
          </Button>
          <Button variant="ghost" size="s" onClick={onChangeEmail} disabled={busy}>
            Use a different email
          </Button>
        </div>
      </form>
    </Shell>
  );
}

// ---------------------------------------------------------------- A9 · the password

export function PasswordStep({
  purpose,
  finishing = false,
  phone,
  email,
  next,
  confirm,
  busy = false,
  error = null,
  done = false,
  keyboardInset,
  onNext,
  onConfirm,
  onSubmit,
  onClose,
}: {
  /** "signup": a new account's first password. "reset": Forgot password, or an existing account that went through
   * Create an account (owner, 2026-12-12): reset wording, and its other devices are signed out. */
  purpose: EmailPurpose;
  /** A11: a signed-in account without a password sets one from the account menu. */
  finishing?: boolean;
  phone: boolean;
  email: string;
  next: string;
  confirm: string;
  busy?: boolean;
  error?: PasswordError | null;
  done?: boolean;
  keyboardInset?: number | undefined;
  onNext?: (v: string) => void;
  onConfirm?: (v: string) => void;
  onSubmit?: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const formId = `${id}-form`;
  // As A6: the mismatch shows once the confirmation is as long as the password, not at the first keystroke.
  const mismatch = confirm.length >= next.length && confirm.length > 0 && confirm !== next;
  const valid = next.length >= MIN_PASSWORD && confirm === next;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy && valid) onSubmit?.();
  };
  if (done)
    return (
      <Shell
        title="Password changed"
        phone={phone}
        onClose={onClose}
        footer={
          <Button variant="primary" onClick={onClose} className={phone ? "c-sheet__solo" : undefined}>
            Done
          </Button>
        }
      >
        <p className="t-keep__text">You're signed in. Use your new password the next time you sign in. Your other devices are signed out.</p>
      </Shell>
    );
  const signup = purpose === "signup";
  return (
    <Shell
      title={finishing ? "Set a password" : signup ? "Create a password" : "Set a new password"}
      phone={phone}
      onClose={onClose}
      keyboardInset={keyboardInset}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form={formId} loading={busy} disabled={!valid}>
            {signup && !finishing ? "Create account" : "Save password"}
          </Button>
        </>
      }
    >
      <form id={formId} className="t-signin" onSubmit={submit} noValidate>
        <p className="t-keep__text">
          {finishing ? "Choose a password for " : signup ? "Your email is confirmed. Choose a password for " : "Your email is confirmed. Choose a new password for "}
          <b>{email}</b>.
        </p>
        {/* For password managers: which account this password belongs to. */}
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
        <Field
          id={`${id}-next`}
          label={signup ? "Password" : "New password"}
          type="password"
          name="new-password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          value={next}
          onChange={(e) => onNext?.(e.target.value)}
          disabled={busy}
          autoFocus
          required
          hint={`At least ${MIN_PASSWORD} characters.`}
          error={error && error !== "network" && error !== "other" ? PASSWORD_MESSAGES[error] : null}
        />
        <Field
          id={`${id}-confirm`}
          label={signup ? "Confirm password" : "Confirm new password"}
          type="password"
          name="confirm-password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => onConfirm?.(e.target.value)}
          disabled={busy}
          required
          error={mismatch ? PASSWORDS_DIFFER : error === "network" || error === "other" ? PASSWORD_MESSAGES[error] : null}
        />
        {!signup && <p className="t-signin__note">Saving signs out your other devices.</p>}
      </form>
    </Shell>
  );
}
