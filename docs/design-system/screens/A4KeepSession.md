# A4KeepSession · Keep this session on your account?

**When:** A guest signs in from the S1 console's guest line ("Playing as a guest. **Sign in** to keep your history.") or E7's ("You played as a guest. **Sign in** to keep this session in your history."). RQ-7. Approved by the owner 2026-12-07.

**References:** `../proposals/P3-accounts/A4-desktop.png`, `A4-phone.png`, guest lines `S1-guestline-desktop.png`, `S1-guestline-phone.png`.

## Behaviour and states

- Desktop: Dialog `variant="alert"`. Phone: Sheet `variant="dialog"` with `alert`. The same title on both: "Keep this session on your account?" (identical-wording rule, Taste finding 15; owner change 2).
- Body (body `text2`, names in 600 `text1`): "Your seat, buy-ins and results from **<table>** move to **<email>**. Earlier sessions stay as they were."
- Footer: secondary **Not now**, primary **Keep it** (loading while it is sent). The sheet's footer stays above the on-screen keyboard like A1's.
- Keep it: the seat moves to the account; the guest token is revoked and this tab gets a new one. Then A5. Refusals show as an E3 error toast at the table, or replace E7's guest line: "That account already has a seat at this table." · "Your sign-in has expired. Sign in again."
- Not now: stays a guest here.
- An account's seat shows no guest line.
