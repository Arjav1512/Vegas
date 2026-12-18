# Persistence, accounts and deployment: audit and decisions

Audit of `main` @ 756654c (2026-12-06), before any persistence work. File references point at that commit. The
owner's decisions follow the audit (§4); the hosting, database, auth and email choice is ADR 0005. The draft schema
in §5 is the starting point: the migrations in `supabase/migrations/` are the source of truth.

## 1. Ledger audit

| Goal | Status | Evidence |
|---|---|---|
| Players create accounts, sign in with email, log out | **Missing** | No account code anywhere in `apps/server/src` or `apps/web/src`. "Sign in" is drawn disabled (`apps/web/src/pages/EntryHeader.tsx:1,22`); the session-ended page drops "Sign in to keep this session" (`pages/SessionEnded.tsx:97`). Identity is a per-table guest token only (`apps/server/src/registry.ts:24-28,92-98`). Sign-in method is open (`OQ-1`, `TD-012`); the identity model (guests vs accounts, allowlist, mid-session linking) is specified in `docs/security.md` §4. |
| Each player's game history and financial records stored permanently | **Missing** (designed for, not built) | The event log is append-only and versioned but in memory (`apps/server/src/eventlog.ts:1-3,42-60`, created in `app.ts:93`). Tables, invites and guests live in Maps (`registry.ts:33-35`). Hand events are recorded per hand stream (`table.ts:1032,1276`); nothing is written to disk. |
| Ledger calculates and updates balances automatically after every game | **Done within a session** | The ledger is a pure fold over the table's events (`apps/server/src/ledger.ts:1-60, 61-185`), updated as each event is recorded and sent live as a `LEDGER` frame after money events (`table.ts:164`, PRD LEDG-008). Nets are zero-sum, a rebuild from the log matches (`rebuildLedger`, `ledger.ts:193`). **Missing across sessions:** no lifetime totals (PRD LEDG-005). |
| Track outstanding amounts, completed payments and pending settlements, across sessions | **Partial** | Per session: fewest-transfers settle-up (`apps/server/src/settlement.ts:24-88`, PRD LEDG-003), shown as a preview during play and final after End session (`ledger.ts:232-246`), with each transfer marked paid / not paid by the payer, payee, host or co-host (`table.ts:599-607`; UI `apps/web/src/table/LedgerPanel.tsx:179`, `ui/content.tsx:165`). **Missing:** anything after a restart, anything across sessions, and any view of "what I'm owed / what I owe" over time. During a session the preview list recomputes as stacks change, so a "paid" mark on a preview transfer disappears when that transfer changes (the key is from>to>amount, `ledger.ts:117-121`). |
| Manage and update settlements manually (for example partial payments) | **Missing** | Marking is all-or-nothing per transfer (`SETTLEMENT_MARKED` with `paid: boolean`, `table.ts:606`). No partial amounts, notes, reversal history or per-payment audit trail. |

Guardrail for all of the above: the product is play money (INV-12, LEDG-004, `docs/security.md` §9). "Financial records" here must stay chip amounts that players settle outside the app; no currency fields, no payment rails.

### What is lost when the server restarts today

Server memory (everything below disappears; clients then see "This seat link is not valid"):
- Every table, its seats, stacks, settings, co-hosts, mutes, pending settings, seat and chip requests (`registry.ts:33`, `table.ts:187-233`).
- Invite tokens (hashes, expiry, revoked flag) and guest token hashes, so invite links and seat links stop working (`registry.ts:34-35`).
- The whole event log: hand histories, the session stream, and therefore the ledger, settle-up and paid marks (`eventlog.ts:42`).
- Any hand in progress, including the shuffled deck (held only in engine state, `packages/engine/src/hand.ts:131,158`), turn and between-hands timers, the run-it-twice and discard deadlines.
- Blind level timing, time banks, the session jackpot balance, the high hand of the session.
- Chat and the live log (by design these are live state only, `docs/security.md` §8.2).
- Rate-limiter counters and every WebSocket connection.

Browser storage survives but becomes useless: guest tokens and the host's invite path in `sessionStorage` (`apps/web/src/lib/session.ts`); preferences and settings presets in `localStorage` survive and stay useful.

## 2. Architecture audit

### 2.1 What can be backed by Postgres

| Interface / state | Today | Postgres fit |
|---|---|---|
| `EventLog` (`eventlog.ts:35-40`) | In memory, synchronous | Natural fit: `events(stream_id, seq)` unique, append-only (TD-007 option 1). The interface is synchronous and the Table calls it inline (`table.ts:1343`), so keep the in-memory log as the live copy and add an ordered durable sink (outbox) that persists appends; load streams at startup. |
| `Registry` tables / invites / guests (`registry.ts:33-35`) | Maps | Rows: `tables`, `invites` (hash, expiry, revoked), `participants` (alias, nickname, guest token hash, account id). |
| Table live state (`table.ts:187-233`) | Fields | Mostly derivable from the session stream (seats, buy-ins, rebuys, adjustments, settings, co-hosts, sit-outs, blinds, high hand, jackpot) but the Table has no "restore from log" reducer. Cheaper: a **between-hands snapshot** (one JSON row per table, upserted at each hand boundary and on table-level changes), with the event log as the source of truth for the ledger. |
| Ledger | Projection | Stays a projection; persist `session_results` and `settlements` as projections at session end for fast lifetime queries (rebuildable). |
| Hand in progress | Engine state with the deck | Do not persist the deck by default (SYSTEM_RESTRICTED). On restart, void the open hand and return stacks to their pre-hand values (see decision D3). |

**What must persist for a table to survive a restart mid-session:** the table row and config/settings; invite hashes; participants with guest token hashes (and account ids); the session stream and every closed hand stream; a between-hands snapshot (seats, stacks, statuses, button, blind level and its start time, time banks, jackpot, high hand, host/co-hosts, mutes, pending settings, settle-up marks). With those, the server reloads open tables, records `HAND_VOIDED` for any hand that never closed, restarts the between-hands countdown, and players' existing seat links reconnect.

Write latency: Render and Supabase are both in Singapore (D1), so a write is a same-region round trip (a few
milliseconds), but still a network call. Awaiting a database write on every action would slow play; never awaiting risks losing the last seconds before a crash. Recommendation: money-moving and table-level events (`SEAT_TAKEN`, `REBUY`, `STACK_ADJUSTED`, `HAND_CLOSED` with its hand stream, `SEAT_LEFT`, `SESSION_ENDED`, settlement events) are flushed before the server acknowledges; in-hand public events stream through the outbox; the snapshot is written in the same transaction as `HAND_CLOSED` (decision D2). INV-13 still holds: projections never block live play.

### 2.2 Vercel + Render + Supabase

Environment variables:

| Where | Variable | Secret? | Notes |
|---|---|---|---|
| Vercel (build time, ends up in the bundle) | `VITE_SERVER_URL` (https://<service>.onrender.com) | No | API base; the WebSocket URL derives from it (`wss://…/ws`). Today the client uses same-origin `/api` and `/ws` (`apps/web/src/lib/api.ts:16`, `table/useTableSocket.ts:56`), which only work behind the Vite proxy. |
| Vercel | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable key) | No (public by design) | Safe only because the database is locked down (RLS on every table, game schema not exposed). |
| Render | `DATABASE_URL` (Supabase pooler, dedicated `vegas_server` role) | **Yes** | Least privilege: not the `postgres` superuser, not the service role. |
| Render | `SUPABASE_URL` (for the JWKS endpoint) | No | Token verification needs no secret if the project uses asymmetric JWT signing keys. If it uses the legacy shared secret: `SUPABASE_JWT_SECRET` (**secret**). |
| Render | `SUPABASE_SERVICE_ROLE_KEY` | **Yes, only if needed** | Only for Auth admin calls (for example creating invited users). Bypasses RLS. Never `VITE_`-prefixed, never in the repo. Prefer not to need it. |
| Render | `EVENT_KEY` (32 bytes, base64) | **Yes** | Encrypts SEAT_PRIVATE / SYSTEM_RESTRICTED event payloads at rest (TD-014). |
| Render | `ALLOWED_ORIGINS` (comma list) | No | The Vercel production origin (and optionally preview origins, D15). |
| Render | `NODE_ENV=production`, `PORT` (set by Render) | No | In production the server must refuse `VEGAS_E2E_RATE_LIMIT` and `VEGAS_E2E_BETWEEN_HANDS_SEC` (today any process honours them, `apps/server/src/main.ts:11-17`). |

CORS and origins:
- HTTP API: answer `OPTIONS` preflights; `Access-Control-Allow-Origin` only for origins in `ALLOWED_ORIGINS`; no wildcard; `Vary: Origin`. Today there are no CORS headers (`app.ts:51-55`).
- WebSocket: browsers do not apply CORS to WebSockets, so the upgrade handler must check the `Origin` header against the same list and refuse others (`app.ts:154-161` checks only the path). This blocks cross-site WebSocket hijacking.
- Alternative for HTTP only: a Vercel rewrite of `/api/*` to Render keeps the API same-origin, but WebSockets cannot go through Vercel, so the socket is cross-origin either way (D5).
- Vercel's `*.vercel.app` and Render's `*.onrender.com` are on the Public Suffix List, so cookies cannot be shared between them. The planned HTTP-only guest cookie (`docs/security.md` §4.3) only works with a custom domain (for example `app.` and `api.` of one domain). Without one, the token stays in browser storage and is sent in `HELLO`, as today (D4).

Heartbeat: the client already sends `PING` every 15 s while a table is open (`useTableSocket.ts:130`) and the server pings every 30 s (`app.ts:47,163-174`). If Render counts WebSocket messages as incoming traffic this keeps the instance awake during a session; add a light `GET /api/health` every 5 minutes from any open table as a belt-and-braces signal Render certainly counts.

Restart recovery: load open tables, invites and participants at startup; rebuild each ledger from its streams; restore the snapshot; void unfinished hands with a `HAND_VOIDED` event; restart timers. Graceful shutdown on `SIGTERM` (Render sends it on redeploy) must flush the outbox and write snapshots before exiting (`main.ts:27-29` closes immediately today).

"Waking up the server" screen: on any page that needs the server (create table, join, table), call `GET /api/health`; if it has not answered within about 2 seconds, show a calm full-page state ("Waking up the table server, this can take up to a minute") with a spinner, polling until it answers, then continue. Static pages on Vercel load instantly either way. This is a new screen state for the design system (an `empty-state.md` variant).

### 2.3 Supabase Auth and the game server

- The browser signs in with supabase-js (email + password for the pilot) and holds a short-lived access token (JWT).
- The WebSocket `HELLO` gains an optional `accessToken`. The server verifies it locally: signature against the project's JWKS (asymmetric keys; cached), `iss`, `aud = authenticated`, `exp`; the account id is `sub`. Never put the token in the URL (query strings end up in logs).
- Guests keep working exactly as now: `HELLO` with `tableId` + `guestToken`, no account. A signed-in player still needs a valid invite or existing seat (INV-7); the account only adds identity.
- Account linking (RQ-7): a guest who signs in mid-session sends a `LINK_ACCOUNT` intent with their token; the server records `GUEST_LINKED_ACCOUNT` and sets `participants.account_id`.
- Expiry and sign-out: access tokens last about an hour. The client sends a fresh token when supabase-js refreshes it; the server re-checks `exp` on account-only actions and closes the account binding (not the seat) when it lapses. Sign-out revokes the refresh token in Supabase; the server forgets the binding on the next check.
- Sign-up control: security.md §4.2 requires an allowlist. With Supabase: turn public sign-ups off and have the owner invite or create users, or use a "before user created" auth hook against an allowlist table (D7).
- Email: Supabase's built-in email sender is meant for testing (rate-limited and, to my knowledge, only delivers to the project's team members; to confirm in the dashboard). Until Resend is wired as custom SMTP: no email confirmation, no magic links and no password-reset emails for players. Hence the pilot option of email + password with confirmation off and sign-ups closed (D6).

### 2.4 Secrets

- The service role key and the database password live only in Render's environment. They are never prefixed `VITE_` (Vite inlines every `VITE_` variable into the public bundle), never committed, never logged.
- `.gitignore` already excludes `.env` and `.env.*` except `.env.example` (repo root `.gitignore`). Add a committed `.env.example` listing variable names with no values, and a repo test that fails if the built web bundle contains `service_role`, `DATABASE_URL`, `EVENT_KEY` or a JWT-looking string other than the publishable key.
- Turn on GitHub secret scanning with push protection (already a planned item in `docs/mvp-plan.md:92`).

### 2.5 Security implications

| Piece | Risk | Mitigation |
|---|---|---|
| Postgres event log | Hole cards, discards (SEAT_PRIVATE) and later seeds and deck order (SYSTEM_RESTRICTED) at rest in a third-party database; no backups on the free tier | Encrypt restricted payloads in the app (AES-256-GCM, key in Render env, TD-014) before they reach Supabase; public payloads stay plain JSON. Revoke UPDATE / DELETE on `events` and add a trigger that rejects them (INV-4). |
| Supabase Data API (PostgREST) | The publishable key is public; any table in an exposed schema with weak RLS is readable by anyone | Put game tables in a private schema (`vegas`) that is not exposed; enable RLS on every table anyway with deny-by-default; the browser talks to Supabase only for Auth, and reads game data through the game server's API (server authoritative, INV-1/INV-3). |
| Game server DB role | A leaked `DATABASE_URL` is full data access | Dedicated `vegas_server` role with only the grants it needs (INSERT/SELECT on `events`, no DDL); rotate on leak. |
| Service role key | Bypasses RLS; admin over all users | Only on Render, only if Auth admin calls are needed; never in the bundle or repo. |
| JWT verification | Forged or expired tokens; tokens in URLs leaking to logs | Verify signature, issuer, audience and expiry against JWKS; token only in the `HELLO` body; never logged. |
| Cross-origin WebSocket | Another site opening a socket in the player's browser | `Origin` allowlist on upgrade; tokens are sent explicitly, not as ambient cookies. |
| Guest tokens in browser storage | Readable by page scripts (XSS) | Existing approved deviation (security.md §4.3). Keep a strict Content-Security-Policy on Vercel (`connect-src` limited to the Render and Supabase origins); move to HTTP-only cookies only with a custom domain. |
| Render cold start and restarts | Lost in-flight events; a hand interrupted | Synchronous flush of money events, snapshot at hand boundaries, `HAND_VOIDED` on restore, graceful `SIGTERM` flush. |
| Supabase pause after 7 idle days | Server cannot persist or authenticate | Detect at startup and on write failure: keep live tables in memory, retry the outbox, show hosts a warning; the twice-weekly backup job also counts as activity (D11). |
| No backups | Permanent loss of ledgers | Scheduled `pg_dump`, encrypted before it leaves the runner, kept privately (D11). |
| Fairness | The protocol (seed commits and reveals) is not built yet (Phase 2 tasks 2.6, 3.5); the server alone shuffles today | Out of scope here, but when it lands, seeds and commitments persist as SYSTEM_RESTRICTED, encrypted, revealed only at session end (INV-10). |
| Play money | Persistent "financial records" could drift toward real-money tracking | Chips only, integer amounts, the LEDG-004 wording on every settlement surface (INV-12). |

## 3. Proposed plan

**Phase P1: database and persistence (no accounts yet)**
1. Accept the TDs: TD-005 and TD-007 (Supabase Postgres, append-only `events` table), TD-006 (in-process state + snapshots), TD-014 (app-level AES-256-GCM), a Postgres driver dependency, migrations tooling (plain SQL files under `supabase/migrations/`).
2. Schema and roles (below); a Postgres service in CI for integration tests.
3. Durable event sink (ordered outbox), registry persistence (tables, invites, participants), between-hands snapshots, startup recovery with `HAND_VOIDED`, graceful shutdown flush.
4. Tests: kill-and-restart mid-session (stacks and ledger match, links still work), append-only enforcement, restricted payloads unreadable without the key, rebuild == incremental.

**Phase P2: deployment readiness**
1. Typed config from the environment, validated at startup; production refuses the e2e overrides.
2. `VITE_SERVER_URL` in the client; CORS for the API; `Origin` check on the WebSocket upgrade.
3. "Waking up" screen and the 5-minute health heartbeat; reconnect after restarts.
4. `render.yaml` (Singapore, health check `/api/health`), `vercel.json` (SPA rewrites for `/join/*` and `/t/*`, security headers, CSP), `.env.example`, bundle secret-scan test, GitHub secret scanning.
5. Smoke test on the real stack: create a table on Vercel, play, redeploy Render mid-session, check recovery.

**Phase P3: accounts**
1. supabase-js in the web app; sign up / sign in / sign out screens (new screens: need design-system specs first); allowlist (D7).
2. `HELLO` with `accessToken`, JWKS verification in the server, `participants.account_id`; guest flow unchanged.
3. Guest to account linking mid-session (`GUEST_LINKED_ACCOUNT`, RQ-7).
4. Tests: forged, expired and wrong-audience tokens rejected; guests unaffected; no token in logs.

**Phase P4: lifetime ledger and settlements**
1. At `SESSION_ENDED`: persist `session_results` per participant and the final settle-up as `settlements` (with a `SETTLEMENT_PLANNED` event so it stays derivable).
2. Partial payments: `SETTLEMENT_PAYMENT_RECORDED` events (chips, note, who), reversals as new events; outstanding = amount − payments.
3. Lifetime ledger screen (LEDG-005) and a "Settle up" overview across sessions: outstanding, partly paid, completed. New UI: needs design-system specs first.
4. Authorization: payer, payee, host or co-host may record; only accounts see cross-session views; guests keep the session record during the access window (OQ-3).

**Phase P5 (after the pilot): open sign-up** (owner, 2026-12-07; not before the pilot ends)
1. Email verification through Resend, on a domain of our own (needs a custom domain and its DNS records).
2. A sign-up screen (new UI: needs design-system specs first), with a CAPTCHA.
3. Per-account limits (tables created, invites, payment actions) and the account-level abuse flags and disable switch
   from security.md §4.2; `SignupPolicy` switches from the allowlist to open.
4. A privacy policy, linked from sign-up and sign-in. It must say that `vegas.session_results` keeps each player's
   table nickname permanently (append-only, P4), like the event log: deleting an account removes the link to the
   person (RQ-85), but the nickname stays in that session's results and events until a whole session is purged
   (OQ-4).

## 4. Owner decisions (2026-12-06)

The Supabase project "Vegas" is in Singapore (ap-southeast-1), linked to this repository: Supabase applies
`supabase/migrations/` automatically on push to `main`, so database changes are merged only after the owner's
review. The Data API is disabled and RLS is on for new tables; the game server connects to Postgres directly and
supabase-js is used only for sign-in.

| # | Decision |
|---|---|
| D1 | Supabase in Singapore, next to the Render server. |
| D2 | Wait for the database on chip-moving events; queue in-hand events. |
| D3 | On a restart mid-hand, cancel the hand and restore the stacks (`HAND_VOIDED`). The deck is never stored. |
| D4 | Guest tokens stay in browser storage for the pilot. |
| D5 | The API and the WebSocket go directly to Render, with CORS and Origin checks. |
| D6 | Pilot sign-in: email and password, email confirmation off, public sign-up closed. The owner resets passwords from the Supabase dashboard until Resend is set up. |
| D7 | The owner creates the pilot accounts; that is the allowlist. |
| D8 | Hosting is gated: only signed-in accounts can create tables. Guests can still join by invite. |
| D9 | Settlements per session, with a cross-session summary. |
| D10 | Guests stay within their session's settlements. |
| D11 | An automated job saves an encrypted backup twice a week, Mondays and Thursdays (which also keeps Supabase from pausing; twice leaves margin before the 7-day idle limit). Backups never go into the repository. |
| D12 | PRD defaults for retention and account deletion (OQ-4, OQ-5). |
| D13 | Approved dependencies: `postgres`, `jose`, `@supabase/supabase-js` (the last only in the web app, for sign-in), pinned per the 7-day rule (TD-022 to TD-024). |
| D14 | Private card data is encrypted in the server. The key must be backed up outside the repository: losing it makes the encrypted history unreadable. |
| D15 | Vercel preview deployments never reach the production server. |

## 5. Draft database schema

The draft below was written for the audit. The migrations in `supabase/migrations/` implement it phase by phase
and are the source of truth; where they differ, the migrations win.

(Postgres, Supabase)

```sql
-- All game data lives in a private schema that Supabase's Data API does not expose.
create schema if not exists vegas;
revoke all on schema vegas from anon, authenticated;

-- The game server's own login role: least privilege, no DDL, no service role.
-- (create role vegas_server login password '…'; run once, password kept in Render only)
grant usage on schema vegas to vegas_server;

-- Profiles for Supabase Auth users (one row per account).
create table vegas.accounts (
  id            uuid primary key references auth.users(id) on delete cascade,
  display_name  text not null check (char_length(display_name) between 1 and 20),
  disabled      boolean not null default false,
  created_at    timestamptz not null default now()
);

-- Optional allowlist for an auth hook (D7); restricted data (security.md §4.2).
create table vegas.allowlist (
  email     citext primary key,
  added_at  timestamptz not null default now(),
  added_by  uuid references vegas.accounts(id)
);

create table vegas.tables (
  id               text primary key check (id like 'tbl\_%'),
  name             text not null,
  host_account_id  uuid references vegas.accounts(id) on delete set null,
  config           jsonb not null,
  settings         jsonb not null,
  status           text not null check (status in ('open', 'ended')),
  created_at       timestamptz not null default now(),
  ended_at         timestamptz
);

create table vegas.invites (
  token_hash  text primary key,                 -- SHA-256 of the invite token; never the token
  table_id    text not null references vegas.tables(id),
  expires_at  timestamptz not null,
  revoked_at  timestamptz
);

create table vegas.participants (
  table_id          text not null references vegas.tables(id),
  alias             text not null,               -- per-session pseudonym (sp_…)
  nickname          text not null default '',
  account_id        uuid references vegas.accounts(id) on delete set null,  -- null = guest; anonymize on deletion (OQ-5)
  guest_token_hash  text unique,                 -- SHA-256 only
  is_host           boolean not null default false,
  joined_at         timestamptz not null default now(),
  linked_at         timestamptz,
  primary key (table_id, alias)
);
create index on vegas.participants (account_id);

-- Append-only, versioned event log (INV-4, INV-5). Restricted payloads are encrypted by the app (TD-014).
create table vegas.events (
  stream_id       text not null,                 -- tbl_…:session or tbl_…:hand:N
  seq             integer not null check (seq > 0),
  table_id        text not null references vegas.tables(id),
  type            text not null,
  visibility      text not null check (visibility in ('PUBLIC', 'SEAT_PRIVATE', 'SYSTEM_RESTRICTED')),
  seat            smallint,
  schema_version  smallint not null,
  payload         jsonb,                         -- PUBLIC only
  payload_enc     bytea,                         -- SEAT_PRIVATE / SYSTEM_RESTRICTED, AES-256-GCM
  occurred_at     timestamptz not null,
  primary key (stream_id, seq),
  check ((visibility = 'PUBLIC') = (payload is not null and payload_enc is null))
);
create index on vegas.events (table_id, occurred_at);

create function vegas.events_append_only() returns trigger language plpgsql as $$
begin raise exception 'vegas.events is append-only (INV-4)'; end $$;
create trigger events_no_update before update or delete on vegas.events
  for each row execute function vegas.events_append_only();
grant select, insert on vegas.events to vegas_server;   -- no update, no delete

-- Between-hands snapshot of a table's live state (a cache; the event log is the source of truth).
create table vegas.table_snapshots (
  table_id     text primary key references vegas.tables(id),
  hand_number  integer not null,
  session_seq  integer not null,                 -- last session-stream seq folded into the snapshot
  state        jsonb not null,                   -- no hidden information: written between hands only
  saved_at     timestamptz not null default now()
);

-- Projections for the lifetime ledger and settlements (rebuildable from events).
create table vegas.session_results (
  table_id     text not null references vegas.tables(id),
  alias        text not null,
  account_id   uuid references vegas.accounts(id) on delete set null,
  buy_in       integer not null,
  rebuys       integer not null,
  adjustments  integer not null,
  cash_out     integer not null,
  net          integer not null,                 -- chips only (INV-12)
  ended_at     timestamptz not null,
  primary key (table_id, alias)
);
create index on vegas.session_results (account_id, ended_at desc);

create table vegas.settlements (
  id            uuid primary key default gen_random_uuid(),
  table_id      text not null references vegas.tables(id),
  from_alias    text not null,
  to_alias      text not null,
  from_account  uuid references vegas.accounts(id) on delete set null,
  to_account    uuid references vegas.accounts(id) on delete set null,
  amount        integer not null check (amount > 0),   -- chips
  created_at    timestamptz not null default now()
);
create index on vegas.settlements (from_account);
create index on vegas.settlements (to_account);

-- Payments against a settlement: append-only; a correction is a negative entry that names what it reverses.
create table vegas.settlement_payments (
  id              uuid primary key default gen_random_uuid(),
  settlement_id   uuid not null references vegas.settlements(id),
  amount          integer not null check (amount <> 0),  -- chips; negative only when reversing
  reverses        uuid references vegas.settlement_payments(id),
  note            text check (char_length(note) <= 140),
  recorded_by     uuid references vegas.accounts(id) on delete set null,
  recorded_alias  text,                                   -- for guests, within the session
  recorded_at     timestamptz not null default now(),
  check (amount > 0 or reverses is not null)
);

create view vegas.settlement_status as
  select s.*, coalesce(sum(p.amount), 0)::integer as paid,
         s.amount - coalesce(sum(p.amount), 0)::integer as outstanding
  from vegas.settlements s left join vegas.settlement_payments p on p.settlement_id = s.id
  group by s.id;

-- Row-level security: on for every table, deny by default.
alter table vegas.accounts            enable row level security;
alter table vegas.allowlist           enable row level security;
alter table vegas.tables              enable row level security;
alter table vegas.invites             enable row level security;
alter table vegas.participants        enable row level security;
alter table vegas.events              enable row level security;
alter table vegas.table_snapshots     enable row level security;
alter table vegas.session_results     enable row level security;
alter table vegas.settlements         enable row level security;
alter table vegas.settlement_payments enable row level security;

-- The game server: full access to what it needs (events stay insert/select only via grants + trigger).
create policy server_all on vegas.tables              for all to vegas_server using (true) with check (true);
create policy server_all on vegas.invites             for all to vegas_server using (true) with check (true);
create policy server_all on vegas.participants        for all to vegas_server using (true) with check (true);
create policy server_rw  on vegas.events              for all to vegas_server using (true) with check (true);
create policy server_all on vegas.table_snapshots     for all to vegas_server using (true) with check (true);
create policy server_all on vegas.session_results     for all to vegas_server using (true) with check (true);
create policy server_all on vegas.settlements         for all to vegas_server using (true) with check (true);
create policy server_all on vegas.settlement_payments for all to vegas_server using (true) with check (true);
create policy server_read on vegas.accounts           for select to vegas_server using (true);
create policy server_read on vegas.allowlist          for select to vegas_server using (true);

-- Signed-in players (only if the schema is ever exposed for direct reads; defence in depth until then):
create policy self_read   on vegas.accounts        for select to authenticated using (id = auth.uid());
create policy self_update on vegas.accounts        for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy my_results  on vegas.session_results for select to authenticated using (account_id = auth.uid());
create policy my_settlements on vegas.settlements  for select to authenticated using (auth.uid() in (from_account, to_account));
-- No policy grants anon anything. events, invites, participants, snapshots and allowlist have no authenticated policy.
```

Notes on the schema:
- Guests never get rows readable by anyone but the server; their session record is served by the game server with their token (OQ-3).
- `settlement_payments` writes also emit an event (`SETTLEMENT_PAYMENT_RECORDED`) into the session stream, so the ledger stays derivable from the log (INV-4); the table is the projection.
- Purges (OQ-4) delete whole sessions' streams as one audited operation run by a separate admin role, never single events.


## 6. What the migrations do

Two files in `supabase/migrations/`. Supabase applies them, in this order, the first time they reach `main`.

### 6.1 `20261206120000_vegas_core.sql`

- **Schema `vegas`:** a private folder for all Vegas data, separate from Supabase's own `public`, `auth` and
  `storage` schemas, which this file does not touch.
- **Role `vegas_server`:** the account the game server logs in with. It is created **without a password**, so
  nobody can log in as it until you set one (setup step C2). It is not an admin and does not inherit anyone else's
  rights.
- **Five tables:**
  | Table | Holds |
  |---|---|
  | `vegas.tables` | One row per poker table: name, settings, open or ended |
  | `vegas.invites` | Invite links, stored only as a fingerprint (SHA-256 hash), never the link itself |
  | `vegas.participants` | Who joined each table, with each guest's seat link stored only as a hash |
  | `vegas.events` | The append-only history of everything that happened. Private card data (hole cards, discards) is stored only as ciphertext the game server made; the database cannot read it |
  | `vegas.table_snapshots` | One row per table: its state between hands, so a restart can bring it back |
- **Rules enforced by the database itself:**
  - ID formats (`tbl_…`, `sp_…`), 64-character hashes, positive sequence numbers.
  - An event marked public must have readable data; a private event must have encrypted data only.
  - Each event belongs to an existing table.
  - **`vegas.events` cannot be changed or deleted, by anyone.** A trigger blocks every UPDATE, DELETE and TRUNCATE,
    including from the `postgres` admin account and the dashboard.
- **Row level security (RLS)** is switched on for all five tables, so a role with no policy sees no rows.
- **What `vegas_server` can do:** read, add and update rows in `tables`, `invites`, `participants` and
  `table_snapshots`; read and add rows in `events`.
- **What `vegas_server` cannot do:** change or delete events; delete anything at all; create, alter or drop
  tables; see any other schema (`auth`, where Supabase keeps sign-in accounts, `public`, `storage`); set any other
  role. Checked on Supabase's own Postgres image (see 6.3).
- **Supabase's API roles** (`anon`, `authenticated`, `service_role`) are refused at the schema door (no access to
  `vegas` at all). The Data API is off for the project anyway; this is a second lock. `anon` and `authenticated`
  are revoked explicitly; `service_role` never receives access, because the schema is created with `public`
  revoked and Supabase's default grants to its API roles cover only its own schemas (`public` and the like), not
  new ones. Checked on Supabase's image (2026-12-06): no schema usage and no table privileges in `vegas` for any
  of the three. `service_role` bypasses RLS, so this lock is what keeps it out; step B checks it.

### 6.2 `20261206130000_vegas_backup_role.sql`

- **Role `vegas_backup`:** the account the twice-weekly backup job logs in with, also created without a password.
- **What it can do:** read the five `vegas` tables (with a read-only policy on each), which is all `pg_dump` needs.
- **What it cannot do:** add, change or delete anything; see any other schema.

### 6.3 What happens to the Supabase project on merge

- Supabase's GitHub integration sees the two new files on `main` and runs them, oldest first, against the project's
  database (the `postgres` role). It records each one in its migration history (`supabase_migrations.schema_migrations`).
- **Each file runs in a single transaction** (Supabase documents this for its GitHub integration). If anything in
  a file fails, everything in that file is undone, including the new role, and nothing is recorded, so a file is
  never left half applied. If the first file failed, the second would not run. If the second failed, the first
  would stay applied, and the fix would be a new migration.
- Nothing else changes:
  - no existing table or data is touched;
  - the `public`, `auth` and `storage` schemas, Auth settings and API keys are untouched;
  - there is no downtime;
  - it takes a few seconds and adds a few kilobytes.
- The new roles have no passwords, so nothing can connect with them until you complete step C below. The game server
  keeps running in memory until it is given `DATABASE_URL` (P2).
- **Safe on an empty project, verified before review (2026-12-06):**
  - Applied both files with the Supabase CLI to Supabase's own Postgres image (17.6.1.134, where `postgres` is not a
    superuser, as on the real project). Both applied, and `postgres` can set both roles' passwords.
  - Ran the storage integration tests against that database (5/5) and checked every can/cannot above, role by role.
  - Added a deliberately broken third migration: it failed, and left no table, no role and no history row behind.
  - The same files also run on plain Postgres 17 in CI on every push.

## 7. Setup checklist (owner, after you merge)

Work through it in order. It takes about 20 minutes.

**Never paste a password, key or connection string into a chat, an issue, a pull request or a commit.** Each value
goes only where a step says: the Supabase SQL editor, GitHub's secret settings, your password manager, or your own
`.env` file (which git ignores).

### A. Before you merge: check the GitHub integration (once)

1. Open the Supabase dashboard (supabase.com/dashboard) and choose the project **Vegas**.
2. In the left sidebar, click **Project Settings** (the gear icon at the bottom), then **Integrations**.
3. Under **GitHub Integration**, check that:
   - the repository is `Arjav1512/Vegas`;
   - **Working directory** is `.` (a single dot: the `supabase` folder sits at the top of the repo);
   - the production branch is `main`;
   - **Deploy to production** is switched on (it is what applies migrations when you merge).
4. Merge the pull request on GitHub when you're happy with it.

### B. Confirm the migrations were applied (a few minutes after merging)

1. In the dashboard sidebar, open **Branches** (on some dashboards: **Manage Branches**). Click the production
   branch (`main`) and open its latest run with **View logs**. The `migrate` step should show success. If it shows
   failed (`DEAD`), stop here and send me the error text from that log: it contains no secrets.
2. In the sidebar, open **SQL Editor**, click **New query** (or the **+**), paste this read-only check, and click
   **Run**:
   ```sql
   select
     (select count(*) from supabase_migrations.schema_migrations
        where version in ('20261206120000', '20261206130000'))                          as migrations_applied,
     (select count(*) from pg_tables where schemaname = 'vegas')                       as vegas_tables,
     (select count(*) from pg_tables where schemaname = 'vegas' and rowsecurity)       as tables_with_rls,
     (select count(*) from pg_policies where schemaname = 'vegas')                     as policies,
     (select count(*) from pg_roles
        where rolname in ('vegas_server', 'vegas_backup') and rolcanlogin and not rolsuper) as vegas_roles,
     (select count(*) from pg_trigger
        where tgrelid = 'vegas.events'::regclass and not tgisinternal)                 as append_only_triggers,
     has_schema_privilege('anon', 'vegas', 'usage')
       or has_schema_privilege('authenticated', 'vegas', 'usage')                      as api_roles_can_see_vegas,
     has_schema_privilege('service_role', 'vegas', 'usage')                            as service_role_can_see_vegas;
   ```
   You should see exactly: `migrations_applied` **2**, `vegas_tables` **5**, `tables_with_rls` **5**,
   `policies` **11**, `vegas_roles` **2**, `append_only_triggers` **2**, `api_roles_can_see_vegas` **false**,
   `service_role_can_see_vegas` **false**.
   `service_role` gets its own line because it bypasses row-level security: the schema lock is the only thing
   keeping it out of `vegas`, so it must say **false**. (Without schema access a role cannot touch any table in it.)
3. Optional, to see it visually:
   - **Database → Migrations** lists the two versions;
   - **Table Editor**, with the schema drop-down at the top set to `vegas`, shows the five (empty) tables;
   - **Database → Roles** lists `vegas_server` and `vegas_backup`.

### C. Give the two database roles passwords

1. Open the **Terminal** app on your Mac and run this twice, once per role:
   ```bash
   openssl rand -hex 32
   ```
   Each run prints a 64-character password. Save the first in your password manager as **"Vegas DB: vegas_server
   password"** and the second as **"Vegas DB: vegas_backup password"**. (Hex passwords contain no characters that
   need escaping in a connection string.)
2. In the Supabase **SQL Editor**, open a **New query** and type the two lines below. Paste each password from your
   password manager in place of its placeholder, keeping the single quotes:
   ```sql
   alter role vegas_server with password 'PASTE-VEGAS-SERVER-PASSWORD-HERE';
   alter role vegas_backup with password 'PASTE-VEGAS-BACKUP-PASSWORD-HERE';
   ```
   Click **Run**. You should see "Success. No rows returned".
3. The SQL editor keeps queries you run in its sidebar list. Delete this one: hover over it in the list (under
   **Private** or **Recent**), open its **…** menu and choose **Delete**.

### D. Create the event key (protects stored hole cards)

1. In Terminal:
   ```bash
   openssl rand -base64 32
   ```
2. Save the output in your password manager as **"Vegas EVENT_KEY"**, straight away.
   - **Losing this key makes every stored hole card and discard unreadable, permanently.** It is not stored in
     Supabase or GitHub, so your password manager is the only backup.
   - Never generate a second key for the same database: the server refuses to start with a key that cannot read the
     data already stored.
   - Render gets this same key in P2. You don't need to do anything with it today.

### E. Your local `.env` (optional: only to run your own computer's server against Supabase)

Day to day you don't need this: with no `DATABASE_URL` the server keeps tables in memory, which is the safest way to
develop. If you do want to try your local server against the real database:

1. In Terminal, in the repo folder: `cp .env.example .env`. Git ignores `.env`, so it never gets committed.
2. In the Supabase dashboard, click **Connect** in the top bar, choose the **Session pooler** tab, and copy the
   connection string. It looks like
   `postgresql://postgres.abcdefghijklmnop:[YOUR-PASSWORD]@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres`.
   The 20-letter part after `postgres.` is your project ref.
3. Open `.env` in your editor and set the values:
   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | The string from step 2 with three changes: `postgres.` at the start of the user becomes `vegas_server.` (keep the project ref after the dot); `[YOUR-PASSWORD]`, brackets included, becomes the vegas_server password; and `?sslmode=require` goes on the end. Result: `postgresql://vegas_server.<project-ref>:<password>@aws-…pooler.supabase.com:5432/postgres?sslmode=require` |
   | `EVENT_KEY` | The key from step D |
   | `TEST_DATABASE_URL` | Leave empty, or the local Docker test database (`vegas-pg`) only. **Never Supabase:** the tests delete and rebuild the `vegas` schema |
4. Run `pnpm dev`. The server log should say `storage: Postgres (0 table(s) to restore)`. If it says
   `could not load stored tables`, it shows only an error code (never your connection string). Send me that line.

### F. Backups (twice a week, encrypted)

1. Install age (one time): `brew install age`.
2. Create your backup key pair:
   ```bash
   age-keygen -o ~/Desktop/vegas-backup-key.txt
   ```
   It prints `Public key: age1pq1…` (a long line). Copy that public key; you need it in step 4. It is not a secret.
   Current age (1.4 and later) makes post-quantum keys by default, so the public key starts with **`age1pq1`** and
   the secret line in the file with **`AGE-SECRET-KEY-PQ-1`**. That is the type to expect, and the backup workflow
   supports it. If yours starts with plain `age1` and no `pq`, your age is older: run `brew upgrade age` and make the
   key again.
3. Open `vegas-backup-key.txt` (on your Desktop), copy its **entire** contents into your password manager as a
   secure note named **"Vegas backup key (age)"**, then delete the file: `rm ~/Desktop/vegas-backup-key.txt`.
   The line starting `AGE-SECRET-KEY-PQ-1` is the only thing that can decrypt your backups; it never goes to GitHub.
4. On GitHub, open the repository → **Settings** → in the left sidebar **Secrets and variables** → **Actions**.
   - **Secrets** tab → **New repository secret**: name `BACKUP_DATABASE_URL`; value: the same Session pooler string
     as in E3, but with `vegas_backup.` as the user and the **vegas_backup** password, ending in `?sslmode=require`.
     Click **Add secret**.
   - **Variables** tab → **New repository variable**: name `BACKUP_AGE_RECIPIENT`; value: the `age1pq1…` public key.
     Click **Add variable**.
5. Run the first backup by hand: repository → **Actions** tab → **Backup** in the left list → **Run workflow** →
   branch `main` → **Run workflow**. After a minute or two the run should be green.
6. Open the run: at the bottom, under **Artifacts**, there is one file named `vegas-<date and time>.dump.age`. That
   is your encrypted backup. From now on it runs every Monday and Thursday, and each backup is kept for 90 days.

**Where backups live:** they were workflow artifacts of this repository (Actions → a Backup run → Artifacts),
encrypted on GitHub's runner before they were saved, kept 90 days, never committed. The repository is public since
2026-12-13, so the workflow is disabled and its artifacts were deleted (2026-12-18). Backups move to the private
`vegas-backup` repository in January 2027 (`ops/vegas-backup/SETUP.md`); the steps above are the same there.

**Optional, to prove a backup restores:** download the artifact (a zip), unzip it, put your age key back in a file
from your password manager, then:
```bash
age --decrypt -i vegas-backup-key.txt vegas-….dump.age > vegas.dump
docker exec -i vegas-pg pg_restore -l < vegas.dump | grep "TABLE DATA"   # lists the five vegas tables
rm vegas-backup-key.txt vegas.dump
```
Private card data inside a backup stays encrypted with the event key, so a full restore needs both keys.

### G. Your password manager should now hold

| Entry | Used for | Lost? |
|---|---|---|
| Vegas DB: vegas_server password | The game server's `DATABASE_URL` (your `.env`; Render in P2) | Set a new one (step C) and update where it is used |
| Vegas DB: vegas_backup password | GitHub secret `BACKUP_DATABASE_URL` | Set a new one (step C) and update the secret |
| Vegas EVENT_KEY | Encrypting hole cards and discards (`EVENT_KEY`) | **Unrecoverable:** stored hole cards become unreadable |
| Vegas backup key (age) | Decrypting backups | Existing backups become unreadable; make a new key pair and update `BACKUP_AGE_RECIPIENT` |

Your Supabase account password and the project's own `postgres` password are separate, and Vegas never uses them.

### H. Tell me when you're done

Just say the setup is done (no values). If any step showed something different from what is described here, tell me
which step and what you saw. P2 (deployment) starts only after that.

## 8. Status

**P4 (lifetime ledger and settlements):** design approved 2026-12-07 with seven changes, and built; waiting for the
owner's review of the migration (`20261209120000_vegas_ledger.sql`) and the frames. See `docs/ledger.md`.

**P3 (accounts):** merged (PR #11) and tested by the owner against the real Supabase project on 2026-12-07:
- tested: sign-in, sign-out, "Sign in to host", wrong email and password errors, guest play, keeping a guest session
  on an account, and the same seat on another browser;
- the migration check passed: 4 migrations, 7 tables, 7 with RLS, 16 policies, accounts tied to auth, API roles
  locked out;
- Supabase Auth is set up per `docs/accounts.md` §3.

**Deployment:** Render (P2 setup steps C–F) is still blocked on Render's card verification. Vercel (step B) is done.

**Backups:** the owner regenerated the age backup key on 2026-12-07, because the first secret key wasn't saved.
`BACKUP_AGE_RECIPIENT` holds the new public key, and backups run green. Any backup made with the first key can't be
decrypted.

**P2 (deployment readiness):** see `docs/deployment.md`. It covers settings, cross-origin, waking up, one writer
during a deploy (a third migration, `vegas.server_lease`), the Render and Vercel config, and the owner's setup and
smoke test. Two changes from the plan in §3:
- No 5-minute HTTP heartbeat: Render counts WebSocket messages as traffic, and the client already pings every 15 s.
- GitHub secret scanning isn't available on this private personal repository (deployment.md §7).

**P1 (database and persistence)**, merged 2026-12-06 (PR #6); setup steps A–G done:
- Migrations: the `vegas` schema, `vegas_server` and `vegas_backup` roles, tables, invites, participants, the
  append-only event log, snapshots, RLS and grants (§6).
- The game server stores every table to Postgres when `DATABASE_URL` and `EVENT_KEY` are set:
  - an ordered, retrying outbox;
  - chip-moving events stored before they are announced (bounded wait);
  - private card data encrypted;
  - snapshots and restart recovery with voided hands;
  - graceful shutdown.
- Twice-weekly encrypted backups (skipped until step F is done).
- Tests:
  - unit and restart tests in memory;
  - integration tests against Postgres 17 locally and in CI;
  - a one-off check against Supabase's Postgres image (§6.3).

Not in P1: deployment configuration (P2), accounts (P3), lifetime ledger and settlements (P4).
