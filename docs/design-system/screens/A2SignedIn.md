# A2SignedIn · Signed in

**When:** An account is signed in, on entry pages (E1, E2, E5, E7, E8). Approved by the owner 2026-12-07.

**References:** `../proposals/P3-accounts/A2-desktop.png`, `A2-phone.png`.

## Behaviour and states

- The header's ghost **Sign in** becomes the account's Avatar (list size 34, `badge` off), initials from the email before the @ (separators read as spaces), in a ghost button labelled "Account".
- Its Menu opens under it, right-aligned, in the P1 popover (hairline `lineStrong` border, card radius, `shadow.popover`): head "Signed in" and the email; **Your ledger** (icon `ledger`, opens L1; P4, 2026-12-07), **Change password** (icon `lock`, opens A6; 2026-12-09, waiting for the owner's approval), then a divider and **Sign out** (icon `door`). Esc or a click outside closes it.
- Signing out leaves any seat held in an open tab as it is.
- E2's note while signed in: "You get a link to share and approve every seat. Hosting as <email>." (owner change 1); the phone sticky line: "Hosting as <email>."
- Signed out, "Sign in" is the enabled ghost button (`text2`, 9.9:1 on `bg`), as readable as the other header actions (owner change 3). Only where sign-in is not set up (local development) is it drawn disabled.
