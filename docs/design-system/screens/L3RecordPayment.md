# L3RecordPayment · Record a payment

**When:** "Record payment" on a settle row (L2, E7, P9 after the session ended), or L4's footer. Approved by the owner 2026-12-07 (P4), with owner change 4 (the error ring).

**References:** `../proposals/P4-ledger/L3-desktop.png`, `L3-phone.png`, `L3-phone-keyboard.png`, error `L3err-desktop.png`.

## Behaviour and states

- Desktop: Dialog, title "Record a payment". Phone: dialog Sheet; its footer stays above the on-screen keyboard (as A1).
- Body: "**You** pay **Raj** · Friday Night, Nov 29" (the place only in the lifetime ledger); StatTiles **Owed**, **Paid**, **Left**; Field **Chips paid** (numeric, suffix "chips", label meta "Up to 80"), prefilled with what is left and selected, so paying in full is two taps; note (caption `text3`): "Play money, so settle however your group does. Vegas only keeps track."
- Footer: secondary **Cancel**, primary **Record** (loading while it is sent).
- **Record is disabled until the amount is valid**: a whole number of chips from 1 to what is left. A wrong amount shows on the Field's error line at once: "That's more than the 80 left." · "Enter a whole number of chips, at least 1." In the error state the focused field's ring uses the error colour (field.md), never green around red.
- A refusal from the server (someone recorded a payment meanwhile, the sign-in expired, the window closed) shows on the same error line; focus returns to the field with its contents selected.
- After recording: the dialog closes and the row updates in place. At the table: E3's success toast "Payment recorded". On E7 and `/ledger`: the status line (L2).
- No notes (INV-12): nobody types money amounts into Vegas.
