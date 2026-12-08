# Proposal: lifetime ledger and settlements (P4)

**Status: APPROVED by the owner 2026-12-07, with seven changes, and built** (`docs/ledger.md`). The specs now live
in `screens/`: `L1LifetimeLedger.md` to `L5ReversePayment.md`, plus the E7, P9 and A2 changes. The images in
`P4-ledger/` are screenshots of the built screens (dev fixtures `/dev/screen/L1LifetimeLedger` …), not mockups.

The owner's answers: payments only after the session ends (the live settle-up is a read-only preview); after the
30-day window only the payer and payee record; anyone who may record may reverse, with both entries kept; "Record
payment" replaces "Mark paid" everywhere, with no notes.

The owner's changes:
1. E7: rows you can't act on show no button, only their status: nothing, "Partly paid" or "Paid"
   (`E7-guest-desktop.png`, `E7-guest-phone.png`). Completed rows now show the "Paid" tag for everyone, since a
   completed settlement can't be toggled back (reversals go through L4).
2. L1: the mockup's data was wrong ("Sunday PLO, Nov 8" is 29 days before Dec 7, inside the window). The rule is
   one function, `withinResultsWindow` (`@vegas/protocol`), tested at the boundary (open until exactly 30 days).
3. L3: the frame is regenerated from the real screen, with L1's text behind it.
4. L3 error: the focused field's ring takes the error colour, and Record stays disabled until the amount is valid
   (`L3err-desktop.png`; `components/field.md`).
5. P9: "Download CSV" (the built screen already said so; the mockup copied the reference's "Export CSV").
6. L4: the desktop title carries "· 140 chips" like the phone sheet.
7. L5: "stop counting toward what you owe Raj" ("what Raj owes you" from the payee's side).

Optional, not done: whole session rows with a chevron. The icon set has no right chevron (`icons/`), and adding one
is an icon-set change for your approval; the names stay links until then.

The proposal as first written follows, for the record.

## 1. In short

- **When a session ends,** the server stores each player's result and the final settle-up list (the fewest payments,
  LEDG-003), and writes both into the event log.
- **A payment can be partial.** Each payment is a new entry. A mistake is fixed by reversing an entry with a new
  entry, never by editing or deleting. The database refuses updates and deletes.
- **Each settlement's status comes from its payments:**
  - **outstanding:** nothing paid yet;
  - **partly paid:** something paid, something left;
  - **completed:** everything paid.
- **Accounts get a lifetime ledger** (new page `/ledger`, from the account menu):
  - per-session results and lifetime totals;
  - every settlement they pay or receive, from every session, grouped by status.
- **Guests stay within their session** (D10). They see that session's settle-up and record their own payments on the
  results page while their seat token works (30 days, OQ-3). They never see a lifetime ledger.
- **Chips only.** Every settlement surface carries the existing line "Play money, so settle however your group does."
  (LEDG-004, INV-12). There are no notes, so nobody types money amounts into Vegas.

## 2. Data model

### 2.1 Tables (one migration, `2026121xxxxxxx_vegas_ledger.sql`)

The new tables never store account ids. A person's account comes from `vegas.participants.account_id`, the seat
P3 already links. So:
- deleting a user in Supabase anonymizes their ledger (RQ-85), as it already does for seats;
- a guest who keeps the session on their account (A4), even after it ended, gets it in their lifetime ledger with
  no extra step.

```sql
-- Each player's final result, written once at SESSION_ENDED (a projection of the log: LEDG-007).
create table vegas.session_results (
  table_id     text not null,
  alias        text not null,
  nickname     text not null,
  buy_in       integer not null check (buy_in >= 0),
  rebuys       integer not null check (rebuys >= 0),
  adjustments  integer not null,                  -- host stack corrections (can be negative)
  cash_out     integer not null check (cash_out >= 0),
  net          integer not null,                  -- chips (INV-12)
  ended_at     timestamptz not null,
  primary key (table_id, alias),
  foreign key (table_id, alias) references vegas.participants (table_id, alias)
);

-- The final settle-up list: "from pays to amount chips", written once at SESSION_ENDED.
create table vegas.settlements (
  id          text primary key check (id like 'stl\_%'),
  table_id    text not null,
  from_alias  text not null,
  to_alias    text not null,
  amount      integer not null check (amount > 0),
  created_at  timestamptz not null,
  check (from_alias <> to_alias),
  foreign key (table_id, from_alias) references vegas.participants (table_id, alias),
  foreign key (table_id, to_alias)   references vegas.participants (table_id, alias)
);
create index settlements_table_idx on vegas.settlements (table_id);

-- Payments against a settlement. Append-only: a reversal is a new row with the negative amount of the one it reverses.
create table vegas.settlement_payments (
  id             text primary key check (id like 'pay\_%'),
  settlement_id  text not null references vegas.settlements (id),
  table_id       text not null,
  amount         integer not null check (amount <> 0),
  reverses       text unique references vegas.settlement_payments (id),   -- a payment is reversed at most once
  recorded_by    text not null,                                           -- the recorder's alias at that table
  recorded_at    timestamptz not null,
  check ((amount < 0) = (reverses is not null)),
  foreign key (table_id, recorded_by) references vegas.participants (table_id, alias)
);
create index settlement_payments_settlement_idx on vegas.settlement_payments (settlement_id);

-- Lifetime lookups go from an account to its seats.
create index participants_account_idx on vegas.participants (account_id) where account_id is not null;
```

### 2.2 Rules the database enforces

These hold even if the server had a bug.
- **Append-only:**
  - `session_results`, `settlements` and `settlement_payments` have triggers that refuse UPDATE, DELETE and
    TRUNCATE, like `vegas.events`;
  - `vegas_server` gets only SELECT and INSERT on them.
- **Payments add up.** A BEFORE INSERT trigger on `settlement_payments` locks the settlement (an advisory lock, so
  no UPDATE right is needed) and refuses:
  - a payment that would take the total paid above the amount, or below 0;
  - a reversal that doesn't exactly cancel an earlier payment (not a reversal itself) on the same settlement.

### 2.3 RLS, grants and backups (like the other tables)

Each new table gets the same pattern:
- RLS on;
- `server_ro` (select) and `server_in` (insert) for `vegas_server`;
- `backup_read` for `vegas_backup`.

That's no policies for `anon` and `authenticated`, and nothing for the Data API (off).
- **Backups:** the existing backup test fails if a `vegas` table lacks a backup read policy, so it covers these
  automatically.
- **Migration check after merge** (docs/accounts.md §2, updated): 5 migrations, 10 tables, 10 with RLS,
  25 policies, accounts tied to auth, API roles locked out.

### 2.4 Events (the log stays the source of truth, INV-4)

New PUBLIC events in the session stream:
- `SETTLEMENT_PLANNED {transfers: [{id, from, to, amount}]}`, at SESSION_ENDED in the same batch.
- `SETTLEMENT_PAYMENT_RECORDED {paymentId, settlementId, amount, by}`.
- `SETTLEMENT_PAYMENT_REVERSED {paymentId, settlementId, reverses, amount, by}`.

How they relate to the tables:
- The tables are projections, written in the same transaction as their event.
- The ledger fold reads the events, so rebuilding a session from the log gives the same paid totals.
- `by` is an alias. Events never hold account ids, as in P3.

Older events:
- `SETTLEMENT_MARKED` (today's paid toggle) stays readable for sessions that ended before P4. It is no longer
  written.
- The `MARK_PAID` intent is replaced by `RECORD_PAYMENT {settlementId, amount}` and `REVERSE_PAYMENT {paymentId}`.

### 2.5 Reading and writing

- **At the table and on the results page** (E7, P9): WebSocket intents, broadcast live to everyone in the session.
- **Lifetime ledger:**
  - `GET /api/v1/me/ledger` returns your sessions, your settlements with their payments, and your totals;
  - `POST /api/v1/settlements/{id}/payments {amount}` records a payment;
  - `POST /api/v1/payments/{id}/reverse` reverses one.

  All three need a signed-in account (Bearer token, as for hosting).
- **Where a write goes:**
  - if the session is still loaded (ended up to 30 days ago), the write goes through it, so anyone on its results
    page sees it at once;
  - older sessions are written straight to the store, appended to the same session stream.
- **Local development stays in memory:** MemoryStore gets the same rows. No production `DATABASE_URL`.
- **Rate limit:** at most 30 payment actions per minute per account or seat.

## 3. Who can do what

| | Payer | Payee | Host | Co-host | Other players | Guests (any role) |
|---|---|---|---|---|---|---|
| See the session's settle-up and payment history (E7, P9) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (30 days) |
| Record or reverse a payment on the results page | ✓ | ✓ | ✓ | ✓ | — | ✓ if payer or payee (30 days) |
| See it in the lifetime ledger | ✓ | ✓ | — | — | — | never |
| Record or reverse from the lifetime ledger | ✓ | ✓ | — | — | — | never |

- **Host and co-host** record for anyone, but only on the session's own results page, which stays open for 30 days
  (OQ-3 default). After that, each account keeps its own settlements: the payer and payee carry on from their
  lifetime ledgers. Co-host means co-host when the session ended.
- **Anyone who may record a payment may reverse one**, including a payment someone else recorded. Both entries stay
  visible with who did what and when, so a disputed entry is never silent.
- **Guests** never appear in anyone's lifetime totals (security.md §4.5). In an account's lifetime list a guest
  counterpart shows as "Sam (guest)". A deleted account shows the same way (anonymized).
- **Payments only after the session ends.** While it runs, Settle up is a read-only preview (P9-preview): the list
  changes with every hand, so a payment would have nothing stable to attach to. This replaces today's "Mark paid"
  on the preview.

## 4. Screens

All amounts are chips: no currency, and no unit except the word "chips".

### A2 change · Account menu (`A2-menu-desktop.png`)

The menu gets **Your ledger** (icon `ledger`) above **Sign out**, with a divider between them.

### L1 · Lifetime ledger: Sessions (`L1-L2-desktop.png` left card, `L1-phone.png`)

- **Page:** `/ledger`, signed in only. Signed out, it opens Sign in (A1) first.
- **Layout:** the same as E7.
  - Header: kicker "Your ledger · chips only", title "Lifetime ledger".
  - Stats on the right: **Sessions**, **Lifetime net**, **Owed to you**, **You owe**. The last two count only what
    is left, across every outstanding and partly paid settlement.
- **Desktop:** two cards, Sessions and Settle up. **Phone:** a Segmented tab bar `Sessions | Settle up`.
- **Sessions card:**
  - Lead: "Every session you played signed in. The last 30 days open their full results."
  - P7's ledger table, with the session in the first column: the table name, and the date and game on Row's sub
    line. Columns: **Buy-in** (buy-ins + rebuys + adjustments), **Cash-out**, **Net**. Newest first, 25 at a time,
    then "Show more".
  - Sessions from the last 30 days link to their results page (E7). Older ones are plain text.
- **Empty:** EmptyState "No sessions yet" / "Sessions you play signed in appear here."

### L2 · Lifetime ledger: Settle up (`L1-L2-desktop.png` right card, `L2-phone.png`)

- **Lead:** "Payments from your sessions. Play money, so settle however your group does."
- **Sections** (SectionHeader with a count), in this order: **Partly paid**, **Outstanding**, **Completed**.
  Completed shows the 2 newest and a "Show all N completed" link.
- **Row:** the settle row as on E7:
  - "**You** pay **Raj**" / "**Nina** pays **you**", then the amount;
  - a second line: the session and date, plus "60 paid, 80 left" when partly paid;
  - the action chip "Record payment", or the Paid chip (on) when completed.
- **Tapping the row** opens L4. Tapping the chip opens L3.
- **Empty:** EmptyState "Nothing to settle" / "Payments from your sessions appear here."

### L3 · Record a payment (`L3-desktop.png`, `L3-phone.png`, `L3-phone-keyboard.png`, error `L3err-desktop.png`)

- **Desktop:** Dialog, title "Record a payment". **Phone:** dialog Sheet, sticky footer above the keyboard (as A1).
- **Body:**
  - "**You** pay **Raj** · Friday Night, Nov 29";
  - StatTiles **Owed**, **Paid**, **Left**;
  - Field **Chips paid** (numeric, suffix "chips", label meta "Up to 80"), prefilled with what's left. So paying in
    full is two taps; a partial payment means changing the number;
  - note: "Play money, so settle however your group does. Vegas only keeps track."
- **Footer:** **Cancel**, **Record** (primary).
- **Errors** (Field error line; focus stays in the field with its contents selected):
  - "That's more than the 80 left.";
  - "Enter a whole number of chips, at least 1.";
  - "Someone just recorded a payment here. Check the amount and try again." The tiles refresh.
- **After recording,** the dialog closes and the row updates in place. At the table, E3's success toast says
  "Payment recorded". On the results page and `/ledger`, there's no toast slot (as A5 on E7): a status line under
  the list reads "Recorded 80 chips. Raj is paid in full." or "Recorded 50 chips. 30 left."

### L4 · Payments (history) (`L4-desktop.png`, `L4-phone.png`)

- **Desktop:** Dialog (width 520), title "You pay Raj · Friday Night, Nov 29". **Phone:** dialog Sheet, title
  "You pay Raj", sub "Friday Night, Nov 29 · 140 chips".
- **Body:**
  - StatTiles Owed, Paid, Left;
  - one Row per entry, oldest first: label "Raj recorded a payment" / "You reversed the payment of 40", sub line
    with date and time, amount on the right. A reversed payment is drawn in `text3` with its amount struck
    through, and its sub line says "reversed";
  - a **Reverse** chip on each payment you may reverse that isn't reversed yet;
  - note: "Payments are never edited or deleted. A mistake is fixed by reversing it, and both entries stay here.
    Play money, so settle however your group does."
- **Footer:** **Close**, and **Record payment** (primary) when something is left and you may record.

### L5 · Reverse this payment? (`L5-desktop.png`, `L5-phone.png`)

- **Desktop:** Alert Dialog. **Phone:** alert Sheet. Same title on both: "Reverse this payment?"
- **Body:** "The **60** chips Raj recorded on Nov 29 stop counting toward **You pay Raj**. The entry stays in the
  history, with your reversal under it."
- **Footer:** **Cancel**, **Reverse payment** (danger).

### E7 change · Results page (`E7-guest-desktop.png`, `E7-guest-phone.png`)

Shown as a guest (Nina) sees it.
- **"Mark paid" becomes "Record payment"** (opens L3). It is enabled only on rows you may record (§3). Tapping a row
  opens L4.
- **A partly paid row** gets the second line "100 paid · 104 left".
- **A count line** under the lead: "2 of 8 paid · 2 partly paid". P9's reference already has "1 of 8 marked paid".
- **Copy summary and CSV** include payments:
  - summary lines like "Priya pays Maya 204 (100 paid, 104 left)";
  - the CSV's settle-up rows gain Paid and Left columns.
- **The guest line** is unchanged.

### P9 change · Ledger drawer, Settle up (`P9-preview-desktop.png`, `P9-preview-phone.png`)

- **While the session runs:**
  - the rows have no chips;
  - the lead reads "Preview from the stacks so far. It changes until the session ends; payments are recorded after
    that. Play money, so settle however your group does."
- **After the session ends:** the same rows, chips and dialogs as E7.

## 5. SPEC-GAPs these would close or add

- **Closes:**
  - "Mark paid" (NEW in P9 and E7) becomes "Record payment" with partial payments;
  - LEDG-005: no lifetime ledger screen exists.
- **Adds** (each uses the closest existing component unchanged, as listed):
  1. **Settle row with a second line:** Row's sub line (`type-caption`, `text2`) under the names; the row's vertical
     padding becomes `space-4` when it has two lines.
  2. **Ledger table with a session in the first column:** P7's table with the name and Row's sub line; row height 60.
  3. **Payment entries:** Row with a trailing amount (`c-settle__amount`) and a Chip. A reversed entry uses `text3`
     with its amount struck through.

## 6. Not in P4

- **Netting across sessions** ("you and Raj are square overall"): settlements stay per session (D9), and accounts
  have no names to group by.
- **Per-club totals** (LEDG-005): clubs arrive in Phase 9.
- **Backfill:** sessions that ended before P4 have no stored results or settlements. The pilot hasn't started, so
  there are none in production.
- **Notes on payments:** left out for INV-12 (see §1).

## 7. Questions for the owner

1. **Payments only after the session ends** (the live preview becomes read-only, §3)? Recommended.
2. **Host and co-host record for others only within the 30-day results window;** after that only the payer and
   payee (§3). OK?
3. **Anyone who may record may reverse,** including someone else's entry, with both entries kept visible. Or only
   the person who recorded it, plus the host?
4. **"Record payment"** as the action's name everywhere (replacing "Mark paid"), and **no notes** on payments?
