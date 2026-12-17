# A7CreateAccount · Create an account

**When:** A1's "Create an account"; Sign-up starts here (P5, open sign-up). Approved by the owner 2026-12-12 (frames 2–4).

**References:** `../proposals/P5-signup/P5A7CreateAccount-desktop.png`, `-phone.png`; with Cloudflare's check `P5A7Challenge-*`; error `P5A7Error-*`.

## Behaviour and states

- Same shell as A1: Dialog (desktop, width 440) or dialog Sheet (phone), over whatever page the person was on; nothing underneath changes.
- Title "Create an account". Field "Email" (type email, autocomplete email, placeholder "you@example.com"), hint "We'll email you a 6-digit code."
- Turnstile's slot under the field: empty unless Cloudflare asks the person to act (Managed, interaction-only, dark theme).
- Caption (`text3`): "By creating an account you accept the Terms and the Privacy notice.", then ghost buttons size s **Terms** and **Privacy notice** (they close the dialog and open `/terms`, `/privacy`).
- Caption "Already have an account?" + ghost s **Sign in** (back to A1).
- Footer: secondary **Cancel**, primary **Send code** (disabled until the field has text; loading while sending). Success opens A8.
- Errors on the field's error line: "Enter an email address like you@example.com." · "Too many codes asked for. Wait a few minutes, then try again." · "We couldn't check you're a person. Try again." · "Can't reach sign-in. Check your connection." · "Couldn't send a code. Try again."
- A new address and an existing one get the same answer and the same next screen (no enumeration).

SPEC-GAP: the design system has no inline text link; links in dialogs are ghost buttons, size s (owner's decision 1, 2026-12-12).
