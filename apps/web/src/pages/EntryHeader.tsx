// Entry pages' top bar (E1, E2): the Vegas mark, "Sign in" (accounts come later: shown disabled, NEW-FUNCTIONALITY
// DEFERRED) and, on the landing page, "Create a table".
import { navigate } from "../lib/router";
import { Button } from "../ui/controls";

export function EntryHeader({ create }: { create?: boolean }) {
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
        <Button variant="ghost" disabled title="Accounts come later">
          Sign in
        </Button>
        {create && (
          <Button variant="primary" className="t-entry-head__create" onClick={() => navigate("/new")}>
            Create a table
          </Button>
        )}
      </span>
    </header>
  );
}
