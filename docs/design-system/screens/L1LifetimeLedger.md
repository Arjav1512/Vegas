# L1LifetimeLedger · Lifetime ledger: Sessions

**When:** A signed-in player opens **Your ledger** from the account menu (A2). Page `/ledger`. PRD LEDG-005, decisions D9 and D10. Approved by the owner 2026-12-07 (P4).

**References:** `../proposals/P4-ledger/L1-L2-desktop.png` (left card), `L1-phone.png`, account menu `A2-menu-desktop.png`.

## Behaviour and states

- Signed in only. Signed out, the page opens Sign in (A1) and shows EmptyState "Sign in to see your ledger" / "Your sessions and settle-up across sessions are kept for signed-in players." with a primary **Sign in**.
- Layout as E7: kicker "Your ledger · chips only", title "Lifetime ledger"; stats on the right **Sessions**, **Lifetime net** (signed), **Owed to you**, **You owe** (only what is left on outstanding and partly paid settlements).
- Desktop: two cards, **Sessions** (this screen) and **Settle up** (L2). Phone: Segmented tab bar `Sessions | Settle up`.
- Sessions card lead (body-s `text2`): "Every session you played signed in. The last 30 days open their full results."
- P7's ledger table with the session in the first column: the table name, and "Dec 6 · NLH 1/2" on Row's sub line; columns **Buy-in** (buy-ins + rebuys + adjustments), **Cash-out**, **Net**. Rows 60 high. Newest first, 25 at a time, then a "Show more" link.
- A session that ended less than 30 days ago links to its results page (E7); at exactly 30 days it is plain text (OQ-3; one rule, `withinResultsWindow`, shared by the server and the web app).
- Only sessions played with an account. Guest sessions never appear (security.md §4.5), unless the guest kept the session on their account (A4).
- Empty: EmptyState "No sessions yet" / "Sessions you play signed in appear here."
- Chips only (INV-12).

## SPEC-GAP (approved)

- P7's ledger table with a session in the first column (name + Row's sub line), rows 60 high.
