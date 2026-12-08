# L5ReversePayment · Reverse this payment?

**When:** L4's Reverse. Anyone who may record a payment may reverse one, including an entry someone else recorded (owner, 2026-12-07). Approved by the owner 2026-12-07 (P4), with owner change 7 (the wording).

**References:** `../proposals/P4-ledger/L5-desktop.png`, `L5-phone.png`.

## Behaviour and states

- Desktop: Alert Dialog. Phone: alert Sheet. The same title on both: "Reverse this payment?"
- Body: "The **60** chips Raj recorded on Nov 29 stop counting toward what you owe Raj. The entry stays in the history, with your reversal under it." From the payee's side: "…toward what Raj owes you."; for the host or a co-host: "…toward what Ollie owes Raj."; the recorder is "you" when it was you.
- Footer: **Cancel**, **Reverse payment** (danger, loading while it is sent). A refusal shows under the text ("That payment was already reversed.").
- Done: back to L4, which shows the reversal under the payment; the status line or toast says "Payment reversed".
- A reversal cancels exactly one payment, once; a reversal can't be reversed (record a new payment instead). The database refuses anything else.
