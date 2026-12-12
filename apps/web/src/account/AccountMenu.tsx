// A2 · The signed-in header (docs/design-system/screens/A2SignedIn.md): the account's Avatar, initials from the
// email, in a ghost button labelled "Account"; its Menu shows "Signed in", the email, Your ledger (P4), Change
// password (A6) and Sign out.
import { useEffect, useRef, useState } from "react";
import { navigate } from "../lib/router";
import { useNarrow } from "../lib/useNarrow";
import { Menu } from "../ui/panels";
import { Avatar, initials } from "../ui/table";
import { avatarName, signOut, useAccount } from "./auth";
import { SetPasswordDialog } from "./AuthFlow";
import { ChangePasswordDialog } from "./ChangePasswordDialog";
import "./account.css";

/** `needsPassword` (P5, review pack): a verified account that never set a password sees "Set a password" instead of
 * "Change password" (A11, finishing sign-up later). */
export function AccountMenu({ email, initialOpen = false, needsPassword: fixtureNeeds = false }: { email: string; initialOpen?: boolean; needsPassword?: boolean }) {
  const live = useAccount();
  const needsPassword = fixtureNeeds || live.needsPassword;
  const [open, setOpen] = useState(initialOpen);
  const [changing, setChanging] = useState(false);
  const phone = useNarrow();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <span className="t-account" ref={ref}>
      <button type="button" className="c-btn c-btn--ghost c-btn--default t-account__button" aria-label={`Account, ${initials(avatarName(email))}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="c-btn__content">
          <Avatar name={avatarName(email)} size={34} badge={false} />
        </span>
      </button>
      {open && (
        <div className="t-account__menu">
          <Menu
            label="Account"
            head={{ name: "Signed in", sub: email }}
            items={[
              {
                id: "ledger",
                label: "Your ledger",
                icon: "ledger",
                onSelect: () => {
                  setOpen(false);
                  navigate("/ledger");
                },
              },
              {
                id: "password",
                label: needsPassword ? "Set a password" : "Change password",
                icon: "lock",
                onSelect: () => {
                  setOpen(false);
                  setChanging(true);
                },
              },
              {
                id: "signout",
                divider: true,
                label: "Sign out",
                icon: "door",
                onSelect: () => {
                  setOpen(false);
                  void signOut();
                },
              },
            ]}
          />
        </div>
      )}
      {changing && (needsPassword ? <SetPasswordDialog phone={phone} onClose={() => setChanging(false)} /> : <ChangePasswordDialog email={email} phone={phone} onClose={() => setChanging(false)} />)}
    </span>
  );
}
