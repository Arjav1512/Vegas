# Lifetime ledger and settlements (P4)

How a session's settle-up is stored, how payments (whole or partial) and corrections work, who may record them,
what accounts and guests see, and the database change. Decisions D9 and D10 (`persistence-audit.md` §4), RQ-88,
PRD LEDG-003 to LEDG-005 and LEDG-007; the owner's answers and changes of 2026-12-07
(`design-system/proposals/P4-ledger.md`). Chips only, everywhere (INV-12).

**Status:** built (P4, waiting for the owner's review of the migration and the frames).
- Server: the fixed settle-up list at session end, payments and reversals, the 30-day rule, the lifetime ledger API,
  and the migration `20261209120000_vegas_ledger.sql`.
- Web app: L1-L5 (`design-system/screens/L1LifetimeLedger.md` to `L5ReversePayment.md`) and the E7 and P9 changes.
- Tested end to end (`apps/web/e2e/ledger.spec.ts`, `accounts.spec.ts`) and against Postgres 17.

## 1. How it works

- **When a session ends,** the server fixes the settle-up list (the fewest payments, LEDG-003). Each payment gets
  an id (`stl_…`) and goes into the session's event log as `SETTLEMENT_PLANNED`. In the same database transaction
  it writes:
  - each player's result to `vegas.session_results`;
  - the list to `vegas.settlements`.
- **While a session runs,** Settle up is a read-only preview: the list changes with every hand, so a payment would
  have nothing to attach to (owner, 2026-12-07).
- **A payment** is chips paid against one settlement:
  - all or part of what is left, never more;
  - recorded as `SETTLEMENT_PAYMENT_RECORDED` (with who recorded it), plus a row in `vegas.settlement_payments`.
- **A correction** is a reversal: a new entry with the negative amount of the payment it cancels
  (`SETTLEMENT_PAYMENT_REVERSED`). Nothing is ever edited or deleted. A payment can be reversed once, and a
  reversal can't be reversed: record a new payment instead.
- **Status:** outstanding (nothing paid), partly paid, or completed (everything paid), from the payments.
- **No notes** on payments: nobody types money amounts into Vegas (INV-12).
- **The log stays the source of truth (INV-4):** the tables are projections, and a rebuild of a session from its
  events gives the same paid totals (tested).
- **Older sessions:** sessions that ended before P4 keep the old "paid" marks (`SETTLEMENT_MARKED`), read-only.
  There is no backfill; the pilot hasn't started, so there are none in production.

## 2. Who can do what

| | Payer | Payee | Host | Co-host | Other players | Guests |
|---|---|---|---|---|---|---|
| See the session's settle-up and payments (E7, P9) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (30 days) |
| Record or reverse on the results page | ✓ | ✓ | ✓ (30 days) | ✓ (30 days) | — | ✓ if payer or payee (30 days) |
| See it in the lifetime ledger | ✓ | ✓ | — | — | — | never |
| Record or reverse from the lifetime ledger | ✓ | ✓ | — | — | — | never |

- **The 30-day results window (OQ-3):** an ended session's results page opens for less than 30 days after it ended;
  at exactly 30 days it is closed. One function, `withinResultsWindow` in `@vegas/protocol`, decides it:
  - which sessions the server loads at startup;
  - the lifetime ledger's links;
  - the host's and co-hosts' right to record for others;
  - the web app's buttons.

  A test covers the boundary.
- **Reversals:** anyone who may record may reverse, including an entry someone else recorded. Both entries stay
  visible with who did what and when (owner, 2026-12-07).
- **Rate limit:** 30 payment actions a minute per player (the table) and per account (the API).
- **Guests** never appear in anyone's lifetime totals. In an account's list a guest counterpart shows as
  "Sam (guest)", and so does a deleted account (anonymized, RQ-85).

## 3. The lifetime ledger API (accounts only)

All three endpoints need `Authorization: Bearer <access token>`, as for hosting:

| Method | Path | Does |
|---|---|---|
| GET | `/api/v1/me/ledger` | Your sessions (newest first), your settlements with their payments, and your totals |
| POST | `/api/v1/settlements/{stl_…}/payments` | `{ "amount": 80 }`: records a payment; answers with your updated ledger |
| POST | `/api/v1/payments/{pay_…}/reverse` | `{}`: reverses one payment; answers with your updated ledger |

- **Only the payer or the payee,** whatever the session's age.
- **Where the write goes:**
  - a session still loaded (ended less than 30 days ago) records it itself, so anyone on its results page sees it
    at once;
  - an older session is appended straight to its stored session stream, in one transaction with its row.
- **Local development** keeps everything in memory (`MemoryStore`): the API works, and nothing survives a restart.

## 4. The database change

Migration `20261209120000_vegas_ledger.sql`:
- **Three tables:** `vegas.session_results`, `vegas.settlements` and `vegas.settlement_payments`. All amounts are
  whole numbers of chips, `bigint` since `20261211120000_vegas_bigint_chips.sql` (SEC-04: a total over 2,147,483,647
  used to be refused for good). The server also caps chips: a buy-in or rebuy at 10,000,000, a stack at 100,000,000
  and one player's buy-ins in a session at 1,000,000,000 (`LIMITS` in `packages/protocol`).
- **No account ids in them.** A person's account comes from `vegas.participants.account_id` (P3). So:
  - deleting a user anonymizes their ledger;
  - a guest who keeps the session on their account (A4), even after it ended, gets it in their lifetime ledger.
- **Append-only:** triggers refuse UPDATE, DELETE and TRUNCATE on all three, and `vegas_server` may only read and
  insert.
- **The database checks the totals.** A trigger on `settlement_payments` refuses:
  - a payment that would take the total paid above the amount, or below 0;
  - a reversal that doesn't exactly cancel one earlier payment (not a reversal) of the same settlement.

  This holds even if the server had a bug. An advisory lock serializes payments to one settlement.
- **The payment check relies on the default isolation level, READ COMMITTED** (Postgres's and Supabase's default;
  the game server never changes it). The trigger takes the settlement's lock, then sums the payments in a new
  statement, which under READ COMMITTED sees every payment committed while it waited. Under REPEATABLE READ or
  SERIALIZABLE the transaction keeps the snapshot from before the wait, so two payments arriving together could
  both pass: checked against Postgres 17, two concurrent payments of 30 against 40 owed were both recorded (60).
- **So the check refuses any other isolation level** (migration `20261210120000_vegas_payment_isolation.sql`,
  owner 2026-12-08). A payment written under REPEATABLE READ or SERIALIZABLE fails with SQLSTATE 25000 and
  "settlement payments must be written at READ COMMITTED, not REPEATABLE READ", instead of risking an overpayment.
  Tested in `persist-postgres.test.ts`.
- **Payments at the same moment** (tested):
  - two players at the table: the table handles one intent at a time, so one is recorded and the other is told
    "This is already paid in full." (`apps/server/test/settlements.test.ts`);
  - two transactions as the game server: the second waits for the first's lock, then is refused
    (`persist-postgres.test.ts`);
  - two lifetime-ledger payments to a session no longer loaded: one lands, the other is reported as a rejected
    payment (`persist-postgres.test.ts`).
- **RLS on, with the same policies as the other tables:**
  - `server_ro` and `server_in` for `vegas_server`;
  - `backup_read` for `vegas_backup`;
  - nothing for `anon` or `authenticated`.

  The existing storage test fails if any `vegas` table lacks a backup read policy.
- **One new index,** `participants_account_idx`, for the lookup from an account to its seats.
- **Checked against Postgres 17** (`apps/server/test/persist-postgres.test.ts`):
  - rows written and read back;
  - the lifetime query;
  - overpaying, mismatched reversals, edits and deletes are refused;
  - an append to an older session's stream;
  - account deletion anonymizes.

After merging, confirm it in the SQL Editor:

```sql
select
  (select count(*) from supabase_migrations.schema_migrations
     where version in ('20261206120000', '20261206130000', '20261207120000', '20261208120000', '20261209120000',
                       '20261210120000'))                                                     as migrations_applied,
  (select count(*) from pg_tables where schemaname = 'vegas')                                 as vegas_tables,
  (select count(*) from pg_tables where schemaname = 'vegas' and rowsecurity)                 as tables_with_rls,
  (select count(*) from pg_policies where schemaname = 'vegas')                               as policies,
  (select count(*) from pg_trigger where tgname like '%append_only' or tgname like '%no_truncate'
     or tgname = 'settlement_payments_check')                                                 as append_only_triggers,
  has_schema_privilege('anon', 'vegas', 'usage')
    or has_schema_privilege('authenticated', 'vegas', 'usage')
    or has_schema_privilege('service_role', 'vegas', 'usage')                                 as api_roles_can_see_vegas;
```

Expected: **6**, **10**, **10**, **25**, **9**, **false** (with `20261210120000`, the isolation guard; it changes
only the payment check's function, so the other counts stay as after `20261209120000`).

To confirm the guard itself is in place:

```sql
select position('READ COMMITTED' in prosrc) > 0 as isolation_guard
from pg_proc where proname = 'settlement_payment_check';
```

Expected: **true**.
- **9 triggers:** the events table's 2, plus 2 on each new table, plus the payment check.
