# Proposal: sign-in and accounts screens (P3)

**Status: APPROVED by the owner 2026-12-07, with six changes, and built.** The specs now live in `screens/`:
`A1SignIn.md`, `A2SignedIn.md`, `A3CreateSignedOut.md`, `A4KeepSession.md`, `A5Saved.md`. The images in `P3-accounts/`
are screenshots of the built screens (A1-desktop is the original mockup). The owner's changes:
1. Signed in, E2's note says "Hosting as <email>" instead of "Playing as a guest".
2. A4 uses the full title "Keep this session on your account?" on phone too.
3. The header "Sign in" is as readable as other secondary header actions (`text2`).
4. After a failed sign-in, focus moves to the password with its contents selected.
5. Sheet actions stay visible above the on-screen keyboard (`A1-phone-keyboard.png`).
6. A5's toast appears in E3's toast slot, never over the action buttons.

The proposal as first written follows, for the record.

The mockups beside this file are rendered from the real Counter components (Dialog, Sheet, Field, Button, Menu,
Avatar, Toast) over existing screens. Nothing new is invented: every element is an existing component used
unchanged. Once approved, each item becomes a spec in `screens/` and its NEW-FUNCTIONALITY "DEFERRED" sign-in
prompts are built.

Product rules this follows:
- RQ-82: email and password; sign-up closed; the owner creates the accounts.
- RQ-83: only signed-in accounts host; guests join by invite.
- RQ-7: a guest who signs in moves only the current session to the account, after confirming.
- Until custom email is set up there is no "forgot password" email: the owner resets passwords in Supabase.

## Key choice: sign in with a dialog, not a page

Signing in opens a **Dialog** (desktop) or a **dialog Sheet** (phone) over whatever you were doing. Sign-in happens in
places where leaving the page would lose something:
- a filled-in Create a table form;
- a guest's seat at a live table (RQ-7: "Sign in to keep this session");
- the session-ended page.

A dialog keeps all of that. A separate `/signin` page would need the form and the table restored afterwards.

## A1 · Sign in (dialog / sheet)

Mockups: `P3-accounts/A1-desktop.png`, `P3-accounts/A1-phone.png`, error `P3-accounts/A1err-desktop.png`.

- **Opened from:**
  - the header's **Sign in** (E1, E2, E5, E7, E8);
  - E2's **Sign in to host** (A3);
  - the S1 console's guest line "Playing as a guest. **Sign in** to keep your history";
  - E7's guest sign-in line;
  - the P4 settings note.
- **Desktop:** Dialog (`components/dialog.md`), width 440, title "Sign in", close button. Body:
  - Field "Email" (type email, autocomplete email, placeholder "you@example.com");
  - Field "Password" (type password, autocomplete current-password);
  - one line in `text3`: "Accounts are by invitation. Forgot your password? Ask the person who invited you to
    reset it."

  Footer: secondary **Cancel**, primary **Sign in**.
- **Phone:** Sheet `variant="dialog"` (`components/sheet.md`) with the same content; the footer buttons share the
  width.
- **Behaviour:**
  - Enter submits; Esc cancels.
  - While signing in, the primary button shows its loading state and both fields are disabled.
  - On success the dialog closes and you stay where you were. At a table as a guest, A4 follows.
- **Errors**, on the Password field's error line (Field error state, unchanged):
  - "That email and password don't match. Try again." (wrong credentials; it never says which one was wrong);
  - "Too many tries. Wait a minute, then try again." (rate limited);
  - "Can't reach sign-in. Check your connection." (network).
- **Accessibility:**
  - `role=dialog`, labelled "Sign in";
  - focus starts in Email;
  - errors are announced (the Field error is linked with aria-describedby);
  - password managers work (standard autocomplete names, a real form).

## A2 · Signed in: the header

Mockups: `P3-accounts/A2-desktop.png`, `P3-accounts/A2-phone.png`.

- **Header:** the ghost **Sign in** button is replaced by the account's **Avatar** (list size 34, initials from the
  part of the email before the @) inside a ghost icon-button labelled "Account".
- **Menu** (`components/menu.md`): opens under it, right-aligned.
  - Head: "Signed in" and the email in `text3`.
  - One item: **Sign out** (icon `door`).
  - Signing out leaves any seat you hold in this tab as it is. It only stops new account actions.
- **At the table** (P1 menu): nothing new for accounts in P3.
- **E2's note** when signed in: "You get a link to share and approve every seat." The guest half of the sentence is
  dropped.

## A3 · Create a table while signed out (RQ-83)

Mockup: `P3-accounts/A3-desktop.png`.

- The form stays usable: presets, game and blinds can all be set first.
- The summary card's primary button reads **Sign in to host** and opens A1. After signing in, it becomes **Create
  table** in place, with the form untouched.
- **Note under it** (replaces E2's guest line): "Only signed-in players host. Your friends join from your link, no
  account needed."
- **Phone:** the same change on the phone E2 layout's primary button and note.

## A4 · Keep this session on your account? (RQ-7)

Mockups: `P3-accounts/A4-desktop.png`, `P3-accounts/A4-phone.png` (shown over E7; the same dialog appears at a live
table).

- **When:** a guest signs in from the table (S1 console line) or from E7's guest line.
- **Desktop:** Dialog `variant="alert"`, title "Keep this session on your account?". Body: "Your seat, buy-ins and
  results from **Friday Night** move to **maya@example.com**. Earlier sessions stay as they were." Footer: secondary
  **Not now**, primary **Keep it**.
- **Phone:** dialog Sheet with `alert`, title "Keep this session?", same body and buttons.
- **Keep it:**
  - the server moves the seat (`LINK_ACCOUNT`), revokes the guest token, and gives this tab a new one;
  - then A5.
- **Not now:** you stay a guest here, while signed in for other things.
- **Error toasts** (E3 error toast, unchanged):
  - "That account already has a seat at this table." (shown instead of A5);
  - "Your sign-in has expired. Sign in again." (an expired token).

## A5 · Saved

Mockup: `P3-accounts/A5-phone.png`. An E3 success toast: "Saved to your account". The guest lines (S1 console, E7)
disappear for this session.

## Signed-in players elsewhere (no new UI)

- **Following an invite while signed in:** the seat belongs to the account from the start (no A4).
- **Opening a table link on another device while signed in:** returns you to your seat.
- **Seats, nicknames and everything at the table:** unchanged. The nickname is still chosen per table. Account names
  and profiles are not part of P3.

## SPEC-GAPs these would close

- Header "Sign in": currently drawn disabled (NEW, DEFERRED).
- E2 guest line, S1 guest line, E7 guest sign-in line and the P4 settings note (NEW, DEFERRED).
- No spec exists yet for: the sign-in form, the signed-in header, the move-session confirmation, the signed-out
  Create table action. A1–A5 propose them.

## Questions for the owner

1. **Dialog** instead of a sign-in page (recommended, for the reasons above)?
2. **Initials from the email** in the header (there is no account name in P3), or a plain `user` icon?
3. **A3:** keep the form usable while signed out (proposed), or show a full "Sign in to host" notice page instead?
4. **A4 wording:** "Keep this session on your account?" / **Keep it** / **Not now**. OK?
