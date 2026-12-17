// P5 · the whole sign-in dialog (owner's approvals, 2026-12-12): A1 Sign in, A7 Create an account, A10 Reset your
// password, A8 the code, A9 the password. One Dialog or Sheet at a time over the page, so whatever the person was
// doing (an invite, a filled-in Create table form, a seat) is still there when it closes.
// iPhones often reload a background tab while the person reads the code in Mail: the step and the address (never the
// code or a password) are kept in this tab's sessionStorage, and the dialog reopens where it was.
import { useEffect, useState } from "react";
import { navigate } from "../lib/router";
import { CodeStep, EmailStep, PasswordStep, type CodeError, type PasswordError, type SendError } from "./AuthSteps";
import { CODE_LIFETIME_MS, RESEND_AFTER_MS, sendCode, setPassword, useAccount, verifyCode, type CodePurpose } from "./auth";
import { SignInDialog } from "./SignInDialog";
import { useTurnstile } from "./turnstile";
import { announce, WELCOME } from "./welcome";

export type FlowStep =
  | { readonly kind: "signin" }
  | { readonly kind: "email"; readonly purpose: CodePurpose; readonly email: string }
  | { readonly kind: "code"; readonly purpose: CodePurpose; readonly email: string; readonly sentAt: number }
  | { readonly kind: "password"; readonly reset: boolean; readonly email: string }
  | { readonly kind: "done" };

const KEY = "vegas.auth.flow";

/** The step to reopen after a reload: a code waiting to be entered (for its 10 minutes), or a password to choose. */
export function savedStep(now = Date.now()): FlowStep | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as FlowStep;
    if (s.kind === "code" && typeof s.sentAt === "number" && now - s.sentAt < CODE_LIFETIME_MS) return s;
    if (s.kind === "password" && typeof s.email === "string") return s;
  } catch {
    /* nothing usable */
  }
  sessionStorage.removeItem(KEY);
  return null;
}
function save(step: FlowStep): void {
  try {
    if (step.kind === "code" || step.kind === "password") sessionStorage.setItem(KEY, JSON.stringify(step));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* private mode: the flow still works without surviving a reload */
  }
}

/** Seconds until another code can be sent, ticking. */
function useResendIn(sentAt: number, floor: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return Math.max(floor - Math.floor((now - sentAt) / 1000), Math.ceil((RESEND_AFTER_MS - (now - sentAt)) / 1000), 0);
}

export function AuthFlow({ phone, initial, onClose, onSignedIn }: { phone: boolean; initial: FlowStep; onClose: () => void; onSignedIn: () => void }) {
  const [step, setStepState] = useState<FlowStep>(initial);
  const setStep = (s: FlowStep) => {
    save(s);
    setStepState(s);
  };
  const close = () => {
    save({ kind: "signin" });
    onClose();
  };
  const finish = () => {
    save({ kind: "signin" });
    onSignedIn();
  };
  const legal = (path: string) => () => {
    close();
    navigate(path);
  };

  switch (step.kind) {
    case "signin":
      return <SignIn phone={phone} onClose={close} onSignedIn={finish} onForgot={() => setStep({ kind: "email", purpose: "reset", email: "" })} onCreate={() => setStep({ kind: "email", purpose: "signup", email: "" })} />;
    case "email":
      return (
        <Email
          key={step.purpose}
          phone={phone}
          purpose={step.purpose}
          initialEmail={step.email}
          onClose={close}
          onSignIn={() => setStep({ kind: "signin" })}
          onTerms={legal("/terms")}
          onPrivacy={legal("/privacy")}
          onSent={(email) => setStep({ kind: "code", purpose: step.purpose, email, sentAt: Date.now() })}
        />
      );
    case "code":
      return (
        <Code
          phone={phone}
          step={step}
          onClose={close}
          onResent={(sentAt) => setStep({ ...step, sentAt })}
          onChangeEmail={() => setStep({ kind: "email", purpose: step.purpose, email: step.email })}
          onVerified={(needsPassword) => setStep({ kind: "password", reset: !needsPassword, email: step.email })}
        />
      );
    case "password":
      return (
        <Password
          phone={phone}
          reset={step.reset}
          email={step.email}
          onClose={close}
          onSaved={() => {
            if (step.reset) setStep({ kind: "done" });
            else {
              announce(WELCOME);
              finish();
            }
          }}
        />
      );
    case "done":
      return <PasswordStep purpose="reset" phone={phone} email="" next="" confirm="" done onClose={finish} />;
  }
}

function SignIn(props: { phone: boolean; onClose: () => void; onSignedIn: () => void; onForgot: () => void; onCreate: () => void }) {
  const captcha = useTurnstile();
  return <SignInDialog {...props} captcha={captcha.slot} captchaToken={captcha.token} />;
}

function Email({ phone, purpose, initialEmail, onClose, onSignIn, onTerms, onPrivacy, onSent }: { phone: boolean; purpose: CodePurpose; initialEmail: string; onClose: () => void; onSignIn: () => void; onTerms: () => void; onPrivacy: () => void; onSent: (email: string) => void }) {
  const captcha = useTurnstile();
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SendError | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await sendCode(email, purpose, await captcha.token());
    setBusy(false);
    if (r.ok) onSent(email.trim());
    else setError(r.error);
  };
  return (
    <EmailStep
      purpose={purpose}
      phone={phone}
      email={email}
      busy={busy}
      error={error}
      captcha={captcha.slot}
      onEmail={(v) => {
        setEmail(v);
        setError(null);
      }}
      onSubmit={() => void submit()}
      onClose={onClose}
      onSignIn={onSignIn}
      onTerms={onTerms}
      onPrivacy={onPrivacy}
    />
  );
}

function Code({ phone, step, onClose, onResent, onChangeEmail, onVerified }: { phone: boolean; step: Extract<FlowStep, { kind: "code" }>; onClose: () => void; onResent: (sentAt: number) => void; onChangeEmail: () => void; onVerified: (needsPassword: boolean) => void }) {
  const captcha = useTurnstile();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [error, setError] = useState<CodeError | null>(null);
  // Supabase may ask for a longer wait than 60 s (it says how long): the countdown follows it.
  const [floor, setFloor] = useState(0);
  const resendIn = useResendIn(step.sentAt, floor);
  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await verifyCode(step.email, code, step.purpose, step.sentAt);
    setBusy(false);
    if (r.ok) onVerified(r.needsPassword);
    else setError(r.error);
  };
  const resend = async () => {
    setResending(true);
    setError(null);
    const r = await sendCode(step.email, step.purpose, await captcha.token());
    setResending(false);
    if (r.ok) {
      setResent(true);
      setCode("");
      setFloor(0);
      onResent(Date.now());
    } else if (r.error === "rate") {
      setFloor(r.retryAfter ?? 60);
      onResent(Date.now());
    } else setError(r.error === "network" ? "network" : "other");
  };
  // The resend needs a Turnstile token too: its check (if Cloudflare asks) shows in the form.
  return (
      <CodeStep
        purpose={step.purpose}
        phone={phone}
        email={step.email}
        code={code}
        busy={busy}
        error={error}
        resendIn={resendIn}
        resent={resent}
        resending={resending}
        onCode={(v) => {
          setCode(v);
          if (error === "wrong" || error === "expired") setError(null);
        }}
        onSubmit={() => void submit()}
        onResend={() => void resend()}
        onChangeEmail={onChangeEmail}
        onClose={onClose}
        captcha={captcha.slot}
      />
  );
}

function Password({ phone, reset, email, onClose, onSaved }: { phone: boolean; reset: boolean; email: string; onClose: () => void; onSaved: () => void }) {
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PasswordError | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await setPassword(next, reset);
    setBusy(false);
    if (r.ok) onSaved();
    else setError(r.error);
  };
  return (
    <PasswordStep
      purpose={reset ? "reset" : "signup"}
      phone={phone}
      email={email}
      next={next}
      confirm={confirm}
      busy={busy}
      error={error}
      onNext={(v) => {
        setNext(v);
        if (error === "weak" || error === "same") setError(null);
      }}
      onConfirm={setConfirm}
      onSubmit={() => void submit()}
      onClose={onClose}
    />
  );
}

/** A11 · "Set a password" from the account menu: a verified account that never chose one. */
export function SetPasswordDialog({ phone, onClose }: { phone: boolean; onClose: () => void }) {
  const account = useAccount();
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PasswordError | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await setPassword(next, false);
    setBusy(false);
    if (r.ok) onClose();
    else setError(r.error);
  };
  return (
    <PasswordStep
      purpose="signup"
      finishing
      phone={phone}
      email={account.email ?? ""}
      next={next}
      confirm={confirm}
      busy={busy}
      error={error}
      onNext={setNext}
      onConfirm={setConfirm}
      onSubmit={() => void submit()}
      onClose={onClose}
    />
  );
}
