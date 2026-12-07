// Opens the sign-in dialog (A1) from anywhere: the header, Create table's "Sign in to host", the table's guest line,
// the session-ended page. One dialog for the whole app, rendered by <SignInHost /> in App.
import { useSyncExternalStore } from "react";
import { useNarrow } from "../lib/useNarrow";
import { SignInDialog } from "./SignInDialog";

type Request = { readonly onSignedIn?: (() => void) | undefined };
let request: Request | null = null;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

/** Shows the sign-in dialog; `onSignedIn` runs after a successful sign-in (not on Cancel). */
export function requestSignIn(onSignedIn?: () => void): void {
  request = { onSignedIn };
  emit();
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
    <SignInDialog
      phone={phone}
      onClose={close}
      onSignedIn={() => {
        close();
        current.onSignedIn?.();
      }}
    />
  );
}
