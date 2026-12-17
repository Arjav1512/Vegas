// Opens the sign-in dialog (A1, and since P5 the sign-up and reset steps) from anywhere: the header, Create table's
// "Sign in to host", the table's guest line, the session-ended page. One dialog for the whole app, rendered by
// <SignInHost /> in App. After a reload in the middle of sign-up (iPhones reload background tabs while the person
// reads the code in Mail), it reopens at the saved step.
import { useSyncExternalStore } from "react";
import { useNarrow } from "../lib/useNarrow";
import { AuthFlow, savedStep, type FlowStep } from "./AuthFlow";

type Request = { readonly onSignedIn?: (() => void) | undefined; readonly step: FlowStep };
let request: Request | null = null;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

/** Shows the sign-in dialog; `onSignedIn` runs after a successful sign-in or sign-up (not on Cancel). */
export function requestSignIn(onSignedIn?: () => void): void {
  request = { onSignedIn, step: { kind: "signin" } };
  emit();
}

/** Opens "Create an account" directly. */
export function requestSignUp(onSignedIn?: () => void): void {
  request = { onSignedIn, step: { kind: "email", purpose: "signup", email: "" } };
  emit();
}

// A sign-up or reset the browser reloaded in the middle of: pick it up when the app starts.
if (typeof sessionStorage !== "undefined") {
  const step = savedStep();
  if (step) request = { step };
}

export function SignInHost() {
  const current = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => request,
  );
  const phone = useNarrow();
  if (!current) return null;
  const close = () => {
    request = null;
    emit();
  };
  return (
    <AuthFlow
      key={JSON.stringify(current.step)}
      phone={phone}
      initial={current.step}
      onClose={close}
      onSignedIn={() => {
        close();
        current.onSignedIn?.();
      }}
    />
  );
}
