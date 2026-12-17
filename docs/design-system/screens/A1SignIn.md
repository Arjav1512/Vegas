# A1SignIn · Sign in

**When:** "Sign in" in the entry header (E1, E2, E5, E7, E8), "Sign in to host" (A3), the guest line's "Sign in" (S1 console, E7). Approved by the owner 2026-12-07.

**References:** `../proposals/P3-accounts/A1-desktop.png`, `A1err-desktop.png`, `A1-phone.png`, `A1-phone-keyboard.png` (rendered from the built components).

## Behaviour and states

- Desktop: Dialog (`components/dialog.md`), width 440, title "Sign in", close button. Phone (below 1000 px): Sheet `variant="dialog"`, same content.
- Body: Field "Email" (type email, autocomplete email, placeholder "you@example.com", focused on open), Field "Password" (type password, autocomplete current-password), then (P5, approved 2026-12-12) ghost s **Forgot password?** (A10) and caption "New to Vegas?" + ghost s **Create an account** (A7); Turnstile's slot above them, empty unless Cloudflare asks the person to act
- Footer: secondary **Cancel**, primary **Sign in** (disabled until both fields have text). Enter submits; Esc cancels. It is a real form, so password managers work.
- Signing in: the primary shows its loading state; both fields are disabled. Success closes the dialog where you were; nothing else on the page changes.
- Errors on the Password field's error line: "That email and password don't match. Try again." · "Too many tries. Wait a minute, then try again." · "Can't reach sign-in. Check your connection." · "Couldn't sign in. Try again." After a failed attempt, focus moves to the Password field with its contents selected (owner change 4).
- Phone keyboard: the sheet sits above the on-screen keyboard (it measures the visual viewport, `lib/keyboard.ts`): it sizes to its content, the body scrolls if needed, and Cancel and Sign in stay visible (owner change 5).

## Accessibility

- `role=dialog` / Sheet dialog, labelled "Sign in"; the error is linked to the field (aria-describedby) and announced.
