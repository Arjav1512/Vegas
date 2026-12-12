// Entry pages' top bar (E1, E2): the Vegas mark, "Sign in" (or, signed in, the account menu: A2) and, on the landing
// page, "Create a table". Where sign-in is not set up (local development) "Sign in" stays drawn disabled.
import { useAccount } from "../account/auth";
import { AccountMenu } from "../account/AccountMenu";
import { requestSignIn } from "../account/SignInHost";
import { navigate } from "../lib/router";
import { Button } from "../ui/controls";

/** `email`, `menuOpen`: the dev fixtures draw the signed-in header (and its menu) without a session. */
export function EntryHeader({ create, email, menuOpen, needsPassword }: { create?: boolean; email?: string; menuOpen?: boolean; needsPassword?: boolean }) {
  const account = useAccount();
  const signedIn = email ?? account.email;
  return (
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
  );
}
