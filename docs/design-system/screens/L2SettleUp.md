# L2SettleUp · Lifetime ledger: Settle up across sessions

**When:** The lifetime ledger's second card (desktop) or tab (phone). D9: settlements stay per session; this is the summary across them. Approved by the owner 2026-12-07 (P4).

**References:** `../proposals/P4-ledger/L1-L2-desktop.png` (right card), `L2-phone.png`.

## Behaviour and states

- Lead: "Payments from your sessions. Play money, so settle however your group does." (LEDG-004, INV-12).
- Only settlements the account pays or receives. Sections (SectionHeader with a count), in this order: **Partly paid**, **Outstanding**, **Completed**. Completed shows the 2 newest and a "Show all N completed" link.
- Row: the settle row ("**You** pay **Raj**", "**Nina** pays **you**", "**You** pay **Sam (guest)**"), the amount, and a second line: "Friday Night, Nov 29", plus " · 60 paid, 80 left" when partly paid.
- Trailing: **Record payment** (opens L3) until it is completed; then the "Paid" tag (accent).
- Tapping the names opens the payments (L4).
- A guest counterpart, or a deleted account (anonymized, RQ-85), shows as "Name (guest)".
- After a payment or a reversal, a status line under the list (no toast slot on this page, as A5 on E7): "Recorded 50 chips. 30 left." · "Recorded 80 chips. Raj is paid in full." · "Payment reversed. 80 left."
- Only the payer and the payee record here, whatever the session's age; the host and co-hosts record for others only on the session's own results page (E7), within 30 days.
- Empty: EmptyState "Nothing to settle" / "Payments from your sessions appear here."

## SPEC-GAPs (approved)

- Settle row with a second line: Row's sub style (`type-caption`, `text2`); the row's vertical padding becomes `space-4` (P9) or `space-3` (E7's divided rows).
- The trailing "Paid" status is the accent Tag; "Partly paid" (rows you can't act on) is the neutral Tag.
