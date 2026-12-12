# Proposal: open sign-up screens (P5)

**Status: APPROVED by the owner** — frames 1–21 on 2026-12-12, frames 22–26 on 2026-12-13 — **and built.** The specs
live in `screens/`: `A7CreateAccount.md`, `A8EnterCode.md`, `A9Password.md`, `A10ResetPassword.md`,
`A11SetPassword.md`, `E9Legal.md`, plus additions to `A1SignIn.md`, `E1Landing.md`, `E2CreateTable.md` and
`E3Toasts.md`. The images in `P5-signup/` are the approved frames at 1x, rendered from the real components.

The owner's decisions:
1. Links in dialogs are ghost buttons, size s (no inline text link in the design system).
2. One numeric code field, not six boxes.
3. "Expired" vs "isn't right" is decided by the 10 minutes since the code was sent.
4. After a new account: the dialog closes where the person was, and an E3 toast "Account created. Welcome to Vegas."
5. "Set a password" in the account menu for a verified account without one.
6. The Create table limit messages; "You have 2 open tables" shows the account's real limit.
7. Turnstile's place, also in A1 Sign in and A6 Change password.
8. The Privacy and Terms layout (one reading column); the wording reviewed separately (2026-12-13).
9. Privacy and Terms are also linked from the landing page footer.

Owner's change 1 (2026-12-12): an existing account that goes through "Create an account" gets reset wording, and its
other devices are signed out, as with Forgot password.

| # | Frame | Images |
|---|---|---|
| 1 | A1 Sign in (changed) | `P5A1SignIn-*` |
| 2–4 | A7 Create an account; with Cloudflare's check; error | `P5A7CreateAccount-*`, `P5A7Challenge-*`, `P5A7Error-*` |
| 5–9 | A8 the code: waiting, wrong, expired, new code sent, too many tries | `P5A8Code-*`, `P5A8Wrong-*`, `P5A8Expired-*`, `P5A8Resent-*`, `P5A8TooMany-*` |
| 10–13 | A9 Create a password, mismatch, Set a new password, Password changed | `P5A9*` |
| 14–15 | A10 Reset your password, its code step | `P5A10Reset-*`, `P5A10Code-*` |
| 16 | A11 Set a password in the menu | `P5A11FinishSetup-*` |
| 17–19 | E2 limit messages | `P5E2HostLimit-*`, `P5E2DailyLimit-*`, `P5E2Full-*` |
| 20–21, 25–26 | Privacy notice and Terms (final wording) | `P5Privacy-*`, `P5Terms-*` |
| 22 | Landing footer links | `P5E1Footer-*` |
| 23–24 | The welcome toast on an entry page and at a table | `P5E1AccountCreated-*`, `P5TableAccountCreated-*` |
