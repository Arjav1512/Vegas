# A6ChangePassword · Change password

**When:** Account menu (A2) → **Change password**, on entry pages and the lifetime ledger. Requested by the owner
2026-12-09; frames waiting for the owner's approval (review pack of 2026-12-09).

**Dev screens:** `A6ChangePassword`, `A6ChangePasswordMismatch`, `A6ChangePasswordError`, `A6PasswordChanged`
(desktop and phone).

## Behaviour and states

- Built like A1: desktop Dialog (`components/dialog.md`), width 440, close button; phone (below 1000 px) Sheet
  `variant="dialog"` above the on-screen keyboard. A real form, with the account's email in a hidden `username`
  field, so password managers offer to save the new password.
- Body, three password Fields:
  - **Current password** (autocomplete `current-password`, focused on open);
  - **New password** (autocomplete `new-password`), hint "At least 10 characters.";
  - **Confirm new password** (autocomplete `new-password`).
- Footer: secondary **Cancel**, primary **Change password**, disabled until the current password has text, the new
  one has at least 10 characters, and the confirmation matches.
- **Mismatch:** once the confirmation is as long as the new password and differs, its error line reads "The new
  passwords don't match."
- **Changing:** the primary shows its loading state; the fields are disabled.
- **Refusals** go on the field to fix, which gets focus with its contents selected (as A1):
  - Current password: "That's not your current password. Try again."
  - New password: "That's your current password. Choose a new one." · "That password is too easy to guess. Try a
    longer one."
  - Confirm (the last field, as A1): "Too many tries. Wait a minute, then try again." · "Can't reach sign-in. Check
    your connection." · "Couldn't change your password. Try again."
- **Done:** the same dialog becomes "Password changed", body (A4's text style) "Use your new password the next time
  you sign in. Your other devices are signed out.", one primary **Done** (focused). Other devices are signed out;
  this one stays signed in.
- `// SPEC-GAP:` a dialog Sheet's footer is two equal columns, and no screen had a single action: on phones Done
  keeps the primary's (right) column.

## Accessibility

- Dialog / Sheet dialog labelled by its title; errors are linked to their fields (aria-describedby).
- Focus: Current password on open; the field to fix after a refusal; Done when done.
