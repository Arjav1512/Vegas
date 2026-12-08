# L4Payments · Payments (history)

**When:** Tapping the names on a settle row (L2, E7, P9 after the session ended). Approved by the owner 2026-12-07 (P4), with owner change 6 (the title).

**References:** `../proposals/P4-ledger/L4-desktop.png`, `L4-phone.png`.

## Behaviour and states

- The same words on both layouts (identical-wording rule, Taste finding 15). Desktop: Dialog (width 520), title "You pay Raj · Friday Night, Nov 29 · 140 chips". Phone: dialog Sheet, title "You pay Raj", sub "Friday Night, Nov 29 · 140 chips". At the table there is no place: "You pay Ben · 3 chips".
- Body: StatTiles Owed, Paid, Left; one Row per entry, oldest first: label "Raj recorded a payment" / "You reversed the payment of 40", sub line with date and time, the amount on the right (a reversal as "−40"). A reversed payment is drawn in `text3` with its amount struck through, and its sub line ends "· reversed". A **Reverse** chip on each payment you may reverse that isn't reversed yet (opens L5).
- Note: "Payments are never edited or deleted. A mistake is fixed by reversing it, and both entries stay here. Play money, so settle however your group does."
- Footer: **Close**, and **Record payment** (primary, opens L3) while something is left and you may record. With nothing to record, Close is alone and on phones spans the sheet's footer (`components/sheet.md`, owner 2026-12-09; dev screen `L4PaymentsPaid`). Everyone in the session can open the history; only those who may record see Reverse and Record payment.

## SPEC-GAP (approved)

- Payment entries: Row with a trailing amount (`c-settle__amount`) and a Chip; a reversed entry uses `text3` with its amount struck through.
