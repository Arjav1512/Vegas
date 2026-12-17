// Entry pages' top bar (E1, E2): the Vegas mark, "Sign in" (or, signed in, the account menu: A2) and, on the landing
// page, "Create a table". Where sign-in is not set up (local development) "Sign in" stays drawn disabled.
import { useAccount } from "../account/auth";
import { AccountMenu } from "../account/AccountMenu";
import { requestSignIn } from "../account/SignInHost";
import { navigate } from "../lib/router";
import { Button } from "../ui/controls";
import { Toast } from "../ui/panels";
import { useNarrow } from "../lib/useNarrow";
import { useEffect } from "react";
import { clearAnnouncement, useAnnouncement } from "../account/welcome";
import { MOTION } from "../styles/tokens";

/** `email`, `menuOpen`: the dev fixtures draw the signed-in header (and its menu) without a session. */
/** `toast` (P5, owner 2026-12-12): an E3 success toast on entry pages, as at a table: desktop at the top left under the
 * header (the table's stack position), phone in the header slot. Used for "Account created. Welcome to Vegas." */
export function EntryHeader({ create, email, menuOpen, needsPassword, toast }: { create?: boolean; email?: string; menuOpen?: boolean; needsPassword?: boolean; toast?: string | undefined }) {
  const account = useAccount();
  const signedIn = email ?? account.email;
  const phone = useNarrow();
  // "Account created. Welcome to Vegas." (P5): shown for the toast hold, then cleared.
  const announced = useAnnouncement();
  useEffect(() => {
    if (!announced) return;
    const t = setTimeout(() => clearAnnouncement(announced.id), MOTION.duration.toastHold);
    return () => clearTimeout(t);
  }, [announced]);
  toast ??= announced?.text;
  if (toast && phone)
    return (
      <header className="t-entry-head t-entry-head--toast">
        <Toast kind="success" phone>
          {toast}
        </Toast>
      </header>
    );
  return (
    <>
      {toast && (
        <div className="t-toasts t-entry-toasts">
          <Toast kind="success">{toast}</Toast>
        </div>
      )}
    <header className="t-entry-head">
      <a
        className="t-entry-head__brand"
        href="/"
        onClick={(e) => {
          e.preventDefault();
          navigate("/");
        }}
      >
        <img src="/icons/topbar-mark-dark.svg" width="28" height="28" alt="" />
        Vegas
      </a>
      <span className="t-entry-head__tools">
        {signedIn ? (
          <AccountMenu email={signedIn} {...(menuOpen ? { initialOpen: true } : {})} {...(needsPassword ? { needsPassword } : {})} />
        ) : account.available ? (
          <Button variant="ghost" onClick={() => requestSignIn()}>
            Sign in
          </Button>
        ) : (
          <Button variant="ghost" disabled title="Sign-in is not set up here">
            Sign in
          </Button>
        )}
        {create && (
          <Button variant="primary" className="t-entry-head__create" onClick={() => navigate("/new")}>
            Create a table
          </Button>
        )}
      </span>
    </header>
    </>
  );
}
