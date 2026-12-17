# Security audit: Vegas, 2026-12-09

**Commit audited:** `22477ce9e762416486ff12dd7ccf99c5a65257c4` (`main`, the merge of PR #19).
**Auditor:** an application security engineer who didn't build Vegas. **Scope:** threats A to D from the brief, and
checks 1 to 10.

**Method.**
- **Code review:** the server, protocol, engine view, web app, migrations, workflows and configuration.
- **Local proofs of concept:** scripts that drive the real server through its own test client (`apps/server/test/helpers.ts`).
- **Database checks:** a throwaway local Postgres 17.12 in Docker (the image CI pins), with all six migrations
  applied and Supabase's `anon`, `authenticated`, `service_role` roles and `auth.users` emulated.
- **Production:** read-only requests only. These were:
  - response headers;
  - `GET /api/health`;
  - CORS preflights;
  - three WebSocket handshakes, each closed at once without sending anything.

  No sign-in, no data created, no load and no scanners against production.

**Evidence.** The proof-of-concept scripts are in the session scratchpad
(`/private/tmp/claude-501/s/038470914201/scratchpad/sec/`), outside the repository. Their key output is quoted here,
so this report stands on its own. No secret is printed anywhere in this report.

---

## 1. Executive summary

**What was tested:**
- the WebSocket protocol: validation, authorization by seat and role, replay, malformed input, rates and floods;
- card secrecy: snapshots, logs, compression, the shuffle;
- the invite, guest and seat tokens;
- JWT checks;
- database roles, RLS, the append-only triggers and the payment checks;
- CORS, Origin, CSP and the other security headers;
- XSS sinks;
- secrets in the bundle and in git history;
- the supply chain;
- backups;
- the cost and availability limits;
- privacy.

**Findings: 13.**

| Severity | Count | IDs |
|---|---|---|
| Critical | 1 | SEC-01 |
| High | 1 | SEC-02 |
| Medium | 5 | SEC-03 to SEC-07 |
| Low | 6 | SEC-08 to SEC-13 |

**Verdict: safe for a pilot with friends? Yes, after fixes SEC-01 and SEC-02.**
- **SEC-01** leaks a player's folded, never-shown hole cards to whoever sits in their seat while the game is paused. It
  is a small server fix, and it should be fixed before the pilot. Until then, the host shouldn't approve seat
  requests or seat changes while paused.
- **SEC-02** lets anyone holding an invite link fill the append-only log and burn through Render's 5 GB a month in
  hours, which suspends the server. Until it's fixed, keep invite links inside the group and look at Render's
  bandwidth graph after each session.
- Also before the pilot, re-plan the bandwidth budget for **SEC-03**: production doesn't compress WebSocket messages,
  so expect about 750 player-hours a month, not 3,000.

The core controls hold up well:
- the server authorizes every intent by seat and role;
- frames are validated strictly (unknown fields are refused);
- tokens are 128-bit, stored hashed, and kept out of logs and URLs sent to the server;
- JWT checks are strict;
- API roles are refused at the database schema;
- events can't be changed even with the server's own password;
- the payment trigger stops overpayment;
- no secrets are in the bundle or in git history;
- Actions are pinned with read-only permissions;
- backups are age-encrypted.

---

## 2. Findings

**Status** (added after the audit; the findings below are unchanged): "Fixed in PR #n", "Deferred" with the reason,
or "Open" with the group of the fix plan it belongs to (groups 1 to 6, owner's brief of 2026-12-09).

| ID | Severity | Status |
|---|---|---|
| SEC-01 | Critical | Fixed in PR #20 (`apps/server/test/secrecy.test.ts` is the proof of concept, kept as a test) |
| SEC-02 | High | Fixed in PR #24: per-participant message limit, connection caps (participant, address, table), seat requests out of the log until answered, a 10 s request cooldown, slow connections dropped |
| SEC-03 | Medium | Fixed in PR #21 as far as Vegas can: the budget now says 750 player-hours; Render's edge doesn't negotiate compression (disabled since 2023); a log line shows where it is dropped. A workaround needs the owner's decision |
| SEC-04 | Medium | Fixed in PR #22: chip maximums, bigint columns (migration), refused writes stored row by row with a log line, a deleted user's seat stored as a guest's |
| SEC-05 | Medium | Fixed in PR #24: "New invite link" revokes older links; removing bans the account and replaces the link by default |
| SEC-06 | Medium | Fixed in PR #24: names normalized, look-alikes refused; spectators can't chat unless the host allows it |
| SEC-07 | Medium | Fixed in PR #22: `vegas.hosts` allowlist (migration), checked when a table is created |
| SEC-08 | Low | Fixed in PR #24: the 10 s seat-request cooldown limits how fast that nickname can change |
| SEC-09 | Low | Fixed in PR #24: a cap on sockets per address (from Cloudflare's client-address header), health checks limited; the cap is 40 since 2026-12-10 (owner: a home game on one Wi-Fi shares an address) |
| SEC-10 | Low | Deleted users handled in PR #22; docs corrected in PR #26 |
| SEC-11 | Low | Fixed in PR #24: an error in one message closes that connection, logged by code |
| SEC-12 | Low | Fixed in PR #26: a session nobody is connected to for 2 hours ends, results saved |
| SEC-13 | Low | Fixed 2026-12-17: the owner set the minimum password length to 10 (`docs/accounts.md` §6) |

Each finding gives its severity, the threat it falls under (A–D from the brief), the evidence, how to reproduce it
locally, and a suggested fix. Code references are `file:line` at the audited commit.

### SEC-01 · Critical · A, B: a folded player's hole cards go to the next person in their seat while the game is paused

**What happens.** The snapshot gives a viewer the cards of whichever seat number they sit in (`viewerSeat = p.seat`,
`apps/server/src/table.ts:1686`, and `cards: x.seat === viewer ? …`, `packages/engine/src/view.ts:100`; Pineapple
discards the same way, `view.ts:105`).
- After a hand closes, a player who leaves is vacated at once (`table.ts:797-810` → `vacate`, `table.ts:1073`).
- While the game is paused, the closed hand stays in `this.hand`.
- So whoever then takes that seat number receives the previous occupant's hole cards: folded, mucked and never shown.

That can be a newcomer with only the invite link, once approved, or a player already at the table who moves seats.

**Evidence** (`poc-seat-leak2.mts pause`, then `pause mover`):
```
[pause] hand 1: Bob (seat 2) hole cards: [ '5s', '7d' ]
host PAUSE: ACK
after folds: POST_HAND | seat 2 cards as host sees them: null
Bob LEAVE_SEAT: ACK
60 s later: hand 1 CLOSED paused: true Bob seat: null
Dan REQUEST_SEAT 2: ACK | Dan's snapshot: hand 1 CLOSED seat 2 cards: [ '5s', '7d' ] folded: true shown: false
LEAK CONFIRMED: Dan received Bob's folded, never-shown hole cards
```
The `mover` run (Cara, already seated, leaves seat 3 and takes seat 2) shows the same cards. Without a pause no
window was found: the next hand starts, or the table clears the hand (`poc-seat-leak.mts`, heads-up `leave` run).

**Reproduce locally.**
1. Seat three players.
2. START, then the host PAUSEs.
3. Everyone folds to one winner.
4. The folded player LEAVE_SEATs.
5. Another participant REQUEST_SEATs that seat number and the host approves it.
6. Read `hand.seats[seat].cards` in the new occupant's SNAPSHOT.

**Fix.** Give private cards by identity, not by seat number. Record the alias dealt into each seat at deal time, and
pass `viewerSeat` only when `hand.dealtAlias[seat] === p.alias`, or drop private fields from `this.hand` once it is
CLOSED. Add a per-recipient snapshot test for "vacated seat, new occupant, closed hand".

### SEC-02 · High · B (and A): one invite-link holder can flood the append-only log and Render's bandwidth

**What happens.** The only WebSocket limit is 20 messages a second per connection (`apps/server/src/app.ts:83,388-401`).
- There is no cap on connections per seat token, per participant or per IP (`table.ts:365-380` adds every socket).
- There is no cap on participants per table (`table.ts:319-351`).
- Every REQUEST_SEAT and CANCEL_SEAT_REQUEST writes an event to the append-only log (`table.ts:496-523`) and sends a
  fresh snapshot to every open socket (`table.ts:1817-1840`).

Someone with only the invite link (no seat, no approval) can therefore:
- write about 58,000 events an hour per connection, with connections multiplying that;
- make the server send every snapshot to as many sockets as they open;
- push about 0.8 GiB an hour of snapshots to the host's phone.

Render's free plan suspends the service once the 5 GB a month is used (`docs/deploy-checklist.md:40-41`).

**Evidence** (`poc-flood.mts`; the real server and protocol, a client that offers compression, 5.5 s runs):

| Run | Events appended | Bytes to the attacker's sockets | Bytes to the host |
|---|---|---|---|
| 1 socket sending | 89 (57,907/h) | 103 KiB (0.06 GiB/h) | 104 KiB |
| 50 sockets on one seat token, 1 sending | 89 (58,117/h) | 4,995 KiB (**3.11 GiB/h**) | 104 KiB |
| 10 sockets all sending | 880 (**573,290/h**) | 12,386 KiB (**7.70 GiB/h**) | 1,280 KiB (0.8 GiB/h) |

No rate-limit error was returned and no socket was closed.

Measured on Postgres 17: each such event costs **243 bytes** in `vegas.events` with its indexes (100,000 rows
inserted). That makes 573,290 events an hour about 140 MB an hour against Supabase's 500 MB free database.

A restart also loads every event of every open table into memory (`apps/server/src/persist/postgres.ts:210-213`).
So a flooded table could stop the 512 MB server from starting at all. That last part is an estimate; not tested.

**Reproduce locally.**
```
pnpm --filter @vegas/server exec node --import tsx <scratchpad>/poc-flood.mts 10 5 multi
```

**Fix.**
- Rate-limit per participant (alias) and per IP across connections, not per connection.
- Cap sockets per alias (2 or 3) and per IP.
- Cap participants per table.
- Make seat requests cheap: a cooldown after a cancel, and no event for a request cancelled within seconds.
- Coalesce snapshot broadcasts (at most one per few hundred milliseconds per table).

### SEC-03 · Medium · C (availability): production doesn't compress WebSocket messages, so the bandwidth budget is about 4× too optimistic

**What happens.** PR #18 turned on permessage-deflate, and the budget in `docs/deploy-checklist.md` §3 assumes it:
1.7 MiB per player-hour, about 3,000 player-hours a month. But a production handshake that offers compression comes
back without it, while the same client against a local server gets it. Production therefore sends about 6.8 MiB per
player-hour, so about **750 player-hours** fit in 5 GB.

**Evidence** (`ws-handshake.mjs`; each handshake closed at once):
```
production  origin=https://vegas-web-pi.vercel.app -> 101 ext=(none)
production  origin=(none)                          -> 101 ext=(none)
local       origin=(none) -> 101 ext=permessage-deflate; server_no_context_takeover; client_no_context_takeover
```
The production responses come through Cloudflare (`server: cloudflare`, `x-render-origin-server: Render`). I didn't
determine whether the header is dropped there or whether an older build is running (`/api/health` reports
`engineVersion 0.4.0`, the same as `main`).

**Reproduce.** Open the handshake against both servers with a client that offers permessage-deflate, and compare
`Sec-WebSocket-Extensions`.

**Fix.** Find where the extension is dropped (Render or Cloudflare). Until it's fixed, budget with the uncompressed
figure (the monthly check in `deploy-checklist.md:108` already uses 6.8 MiB), and confirm with Render's bandwidth
graph after a real session.

### SEC-04 · Medium · A: one storage error the database will never accept stalls a table's storage for good

**What happens.** The outbox retries a failed batch forever, and nothing behind it is written
(`apps/server/src/persist/outbox.ts:69-85`). It also marks storage unhealthy for every table, which stops chip events
waiting to be stored. Two inputs make a batch fail permanently:
1. **Chip totals over 2,147,483,647.** The ledger tables use `integer` (`supabase/migrations/20261209120000_vegas_ledger.sql:21,24,37`).
   Rebuys are allowed without approval by default (`table.ts:60-68`: `allowRebuys: true`, `approveAddedChips: false`),
   up to 1,000,000,000 each, any number of times (`packages/protocol/src/index.ts:56`).
2. **A user deleted in Supabase who still holds an access token** (valid for up to an hour, see SEC-10). Their next
   join queues `insert into vegas.accounts` for an id `auth.users` no longer has (`postgres.ts:56`).

Either way the session's results, settle-up and every later change at that table are never stored. After a restart
the table comes back from its last stored state.

**Evidence** (local Postgres, connected as `vegas_server`):
```
poc-int-overflow.mts:
Mallory REBUY 1e9: ACK  (×3)   Mallory's stack: 3000000100
host END_SESSION acknowledged after 5005 ms (bounded wait for the database)
in the database 3 s after that: { status: 'open', results: 0, stored_events: 9 }
server log: '[vegas] database write failed for tbl_…; retrying (22003)'

poc-deleted-account.mts:
deleted user follows the invite -> 200
host takes a seat afterwards: ACK
stored for this table 2.5 s later: { participants: 1, events: 2 }   (the host's seat never lands)
server log: '[vegas] database write failed for tbl_…; retrying (23503)'
```

**Reproduce.** Run either script against a local Postgres with the migrations applied.

**Fix.**
- Cap stacks and session totals below 2^31 in the protocol and the table, or move the ledger columns to `bigint`
  (that one is a migration, so it needs the owner's review).
- In the outbox, treat SQLSTATE classes 22 and 23 as permanent: set the batch aside, log it, and keep the chain moving.
- Write the account row only after confirming the user still exists.

### SEC-05 · Medium · B: a removed player comes straight back through the same invite link, which the host can't revoke

**What happens.** Following an invite always creates a new participant (`apps/server/src/registry.ts:115-132`). So a
removed guest returns with a new alias and can ask for a seat, chat (see SEC-06) and flood (SEC-02). There is no
intent to revoke or replace an invite (no such message in `packages/protocol/src/index.ts`), although
`docs/security.md:231` says "the host can revoke any time". The link stays valid for 24 hours.

**Evidence** (`poc-misc.mts` (1)):
```
(1) host REMOVE_PLAYER Mallory: ACK
    same invite again -> 200 | new alias differs: true | can request a seat: ACK
```

**Reproduce.** Remove a guest, POST `/api/invites/<same token>/join`, then HELLO with the new token.

**Fix.** Add host actions to revoke the invite and issue a new one (the `invites.revoked_at` column already exists).
Optionally throttle re-joins per table after a removal.

### SEC-06 · Medium · A, B: look-alike nicknames pass, and a spectator can chat under one without a seat

**What happens.** Names refuse only C0 and C1 control characters (`packages/protocol/src/index.ts:724,737-743`).
Zero-width, bidirectional-override and Cyrillic look-alike characters are accepted, and uniqueness is a lower-case
comparison (`table.ts:353-356`).
- REQUEST_SEAT sets the nickname before the host approves it (`table.ts:505`).
- Chat needs only a nickname (`table.ts:946-952`).

So someone with only the invite link can post in chat as "Bob" next to the real Bob, then cancel the request.

**Evidence** (`poc-misc.mts` (2), `poc-chat-imp.mts`):
```
nickname "Bob" -> REJECT NICKNAME_TAKEN      nickname "bob" -> REJECT NICKNAME_TAKEN
nickname "Bob​" -> ACK   nickname "Bоb" (Cyrillic o) -> ACK   nickname "‮bo‬B" -> ACK
spectator REQUEST_SEAT as 'Bob​' -> ACK; CANCEL -> ACK (still unseated); CHAT -> ACK
host's chat feed: "Bob​" (renders as "Bob"): host, I'm leaving, please pay my chips to sam
```

**Fix.** Refuse Unicode default-ignorable and bidirectional control characters. Compare names after NFKC and a
confusables skeleton. Allow chat only to seated players (or approved requests).

### SEC-07 · Medium · C (configuration): closed sign-up relies on the Supabase dashboard alone

**What happens.** Any access token that Supabase signs for a non-anonymous user can host and keep a lifetime ledger:
- `auth.ts:31-37` checks the signature, issuer, audience, expiry, role and subject only;
- `app.ts:287-291` requires just "an account";
- the `vegas.accounts` row is created on first use (`postgres.ts:56`).

Neither the server nor the database holds an allowlist. Email confirmation is off by design (decision D6), so if
"Allow new users to sign up" is ever switched on, anyone could create accounts with any address through the public
publishable key and host tables. Anonymous users are refused (`auth.ts:35`), which is good.

**Evidence.** The code references above. The dashboard setting itself wasn't checked (see §4).

**Fix.** Add a server-side allowlist the owner controls, for example an `ACCOUNT_ALLOWLIST` of user ids in Render's
environment, or a `vegas.allowed_accounts` table (a migration, for the owner's review). Or require an
`app_metadata` claim that only the owner can set.

### SEC-08 · Low · A (side channel): a rule in security.md §3.4 is broken, though no leak was measured

**What happens.** §3.4 says never to put free text that a player can change quickly into a message that also carries
hidden cards. The host's and co-hosts' snapshots carry their own hole cards together with pending seat-request
nicknames (`table.ts:1715-1717`). A spectator can change that nickname many times a second (`table.ts:505`, and
REQUEST_SEAT/CANCEL).

**Evidence** (`poc-misc.mts` (3), deflate of the actual host SNAPSHOT per guess). With the host holding `3h`, the
nickname `zq3h` gave 1,387 to 1,388 bytes against 1,386 to 1,389 bytes for 12 wrong guesses. That's no usable
signal: JSON escaping of `"` keeps matches short. A practical attack also needs someone watching the host's
encrypted traffic.

**Fix.** Send seat requests and the players list in their own message, as chat is, or limit how often a nickname
can change.

### SEC-09 · Low · C: no per-IP connection cap; health checks are unlimited

**What happens.** Anyone can open WebSockets without a token. Each may sit 10 s before HELLO (`app.ts:81,390-393`)
and PING 20 times a second, and nothing counts connections per IP (`app.ts:351-364`). `/api/health` has no limit
(`app.ts:270-274`). Each response is small (about 270 bytes), so this is a slow drain, not a fast one.

**Evidence.** Code references. Not load tested (production load is out of bounds).

**Fix.** Cap concurrent sockets per IP (for example 20) and put a generous per-IP limit on `/api/health`.

### SEC-10 · Low · docs: deleting or banning a user doesn't cut them off at once

**What happens.** `docs/accounts.md:145` says "To cut someone off at once, delete or ban the user in Supabase". But
the game server verifies tokens locally (`auth.ts:10-11,31-40`), so a deleted or banned user's access token keeps
working for up to an hour. Their next write also jams the table's storage (SEC-04, case 2).

**Evidence.** Code reference; `poc-deleted-account.mts`.

**Fix.** Correct the doc. Optionally shorten the JWT expiry in Supabase, or re-check the user with Supabase on HELLO
and when a table is created.

### SEC-11 · Low · defence in depth: an exception in WebSocket handling would stop the whole server

**What happens.** HTTP handling is wrapped in try/catch (`app.ts:251-347`); WebSocket message handling is not
(`app.ts:395-466`), and `main.ts` installs no `uncaughtException` handler. Any bug that throws inside
`table.handle` would end the process, restarting every table and voiding hands in progress. No input that throws
was found: malformed, oversized, binary and decompression-bomb frames are all refused (§3, V3).

**Fix.** Wrap the message handler, log only a code, and close that one socket.

### SEC-12 · Low · docs: sessions never end on their own

**What happens.** `docs/security.md:211` says a session ends "after 30 minutes with no hands". No idle end exists in
`apps/server/src`. So abandoned tables stay `open`, their seat tokens stay valid, and they are loaded with every
event on every restart (`postgres.ts:201-213`). This compounds SEC-02.

**Fix.** Implement the idle end, or correct the doc and add a cap on open tables per account.

### SEC-13 · Low · configuration: Supabase's minimum password length is still an owner step

**What happens.** Change password asks for at least 10 characters (`docs/accounts.md` §1, A6). But Supabase's own
minimum of 10 is still listed as pending (`docs/STATUS.md:79,86`). Until it's set, accounts the owner creates, or a
password changed through another path, can be shorter.

**Fix.** Set it in the dashboard (`docs/accounts.md` §3 step 2).

---

## 3. Verified controls

| # | Control | Evidence |
|---|---|---|
| V1 | Every intent is authorized by seat and role; out-of-turn, stale-hand and host-only intents from a player are refused | `poc-fuzz.mts`: `NOT_YOUR_TURN`, `STALE_HAND`, ADJUST_STACK `NOT_HOST`, END_SESSION and SET_COHOST refused; `table.ts:393-406` |
| V2 | Frames are validated strictly: unknown fields (including `seat` and `__proto__`), negative, fractional and huge amounts all refused | `poc-fuzz.mts`: all `VALIDATION`; `protocol/index.ts:721-735,826-1002` |
| V3 | Malformed input: junk frames each get an error and the server keeps answering; binary frames close with 4002; a 200 KB compressed "bomb" closes with 1009 (4 KiB limit after inflating) | `poc-fuzz.mts`; `app.ts:350,396` |
| V4 | Replay: the same `intentId` gets the same reply and is applied once | `poc-fuzz.mts` (`ACK,ACK`); `table.ts:396-405` |
| V5 | Hole cards go through `viewFor` only; others' cards are null unless shown; `legal` goes only to the actor; seat requests only to managers | `view.ts:100-105`, `table.ts:1686-1721` (apart from SEC-01) |
| V6 | Shuffle: Fisher–Yates with rejection sampling (no modulo bias), fed by `crypto.randomBytes`; the test RNG can't be reached from `main.ts` | `engine/src/rng.ts:14-36`, `server/src/rng.ts`, `main.ts:1,22` |
| V7 | WebSocket compression without context takeover, threshold 1 KiB, on the local server | `app.ts:90,350`; local handshake (SEC-03 covers production) |
| V8 | Tokens: 128-bit invite and seat tokens from the CSPRNG, base64url, stored as SHA-256 only; tokens sent in bodies, never in query strings; invite TTL 24 h; rate limits on create (20/min/IP), join (10/min/IP) and preview (60/min/IP) | `tokens.ts:4-12`, `registry.ts:65-69,186-191`, `app.ts:201-205,281-317` |
| V9 | Referer leakage: `Referrer-Policy: no-referrer` in production; the join page replaces `/join/<token>` with `/t/<tableId>` | production P1/P2 headers; `pages/Join.tsx:36` |
| V10 | JWT: asymmetric algorithms only (ES256, RS256, EdDSA; HS256 and unsigned refused), issuer, audience `authenticated`, expiry with 5 s tolerance, role, non-anonymous, UUID subject; 4 KB size cap; JWKS cached 10 min with a 30 s refetch cooldown (key rotation); the token is never logged | `auth.ts:22-40`; `test/auth.test.ts:18-54` |
| V11 | Logs carry no tokens, cards, nicknames or database messages: every log line lists ids and codes only | all 20 log calls (`main.ts`, `app.ts`, `table.ts`, `registry.ts`, `writer.ts`, `outbox.ts:78,88-91`) |
| V12 | API roles refused at the schema: `anon`, `authenticated`, `service_role` and `public` have no `USAGE` on `vegas`; `select` as anon or service_role → "permission denied for schema vegas" | local `db-roles.sql`; all 10 tables have RLS, 25 policies |
| V13 | Append-only holds even for a stolen `DATABASE_URL`: as `vegas_server`, UPDATE, DELETE and TRUNCATE on `vegas.events` are refused; `ALTER TABLE … DISABLE TRIGGER` → "must be owner"; `session_replication_role` → refused; no CREATE on `vegas` or `public`; no access to `auth.users`; not superuser, createrole or bypassrls | local `db-server.sql` |
| V14 | The payment trigger refuses overpaying (50 of 40), a partial reversal, and anything not at READ COMMITTED (SQLSTATE 25000) | local `db-server.sql`; `20261210120000_vegas_payment_isolation.sql` |
| V15 | `vegas_backup` is read-only: INSERT and UPDATE refused | local `db-backup.sql` |
| V16 | Account deletion anonymizes: deleting the `auth.users` row removes `vegas.accounts` and sets `participants.account_id` to null | local SQL check |
| V17 | CORS and Origin: a foreign origin gets 403 on the API preflight and on the WebSocket upgrade; the app's origin gets 204 with exact `Access-Control-Allow-Origin` and `Vary: Origin`; a Vercel preview-style origin gets 403 | production P4–P6 and the WebSocket handshake |
| V18 | Web headers in production: CSP (`script-src 'self'`, `style-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `nosniff`, HSTS with preload, COOP, Permissions-Policy; the build adds a meta CSP narrowing `connect-src` to the one game server | production P1; `vercel.json`; `vite.config.ts` (`gameServerCsp`) |
| V19 | XSS: names, chat and table names are rendered as React text. The one `dangerouslySetInnerHTML` (`CountingNumber.tsx:31`) shows numbers, escaped. No `eval` or `innerHTML` elsewhere | grep of `apps/web/src` |
| V20 | Secrets: the bundle scan runs on Vercel and in CI. Git history (244 commits) has no `sb_secret_`, age secret key, private key block or real JWT; the three connection strings found are fixtures (project refs `abc`, `ref`, `abcdefghijklmnop`). `.env` is git-ignored and untracked; `.env.example` has names only | `scripts/scan-bundle.mjs`; history scan (values redacted) |
| V21 | Supply chain: `minimumReleaseAge: 10080` (7 days), exact pins, install scripts denied, one override with its advisory. `pnpm audit`: 1 low (minimatch, through eslint, dev only), 0 moderate or higher. Actions are pinned by full SHA, `permissions: contents: read`, `persist-credentials: false`, no `pull_request_target`. The repository is private, with CODEOWNERS on `.github/`, docs and the lockfile | `pnpm-workspace.yaml:5-19`; `.github/workflows/*.yml`; `gh repo view` |
| V22 | Backups: `pg_dump` as `vegas_backup`, piped straight into `age` (plaintext never on disk), age installed from a checksum-pinned release, kept as 90-day artifacts of the private repository. Card payloads inside are still AES-256-GCM with the event key | `.github/workflows/backup.yml` |
| V23 | Encryption at rest of private card data: AES-256-GCM, random 96-bit IV, the stream and sequence bound as additional data, 32-byte key checked at startup | `persist/crypto.ts:19-47`, `postgres.ts:83-84` |
| V24 | Production config refuses missing `DATABASE_URL`, `EVENT_KEY`, `ALLOWED_ORIGINS` or `SUPABASE_URL`, non-https origins, and the end-to-end test overrides | `config.ts:76-129` |
| V25 | Chat is rate-limited (5 burst, then one every 2 s) and kept in memory only (not in the event log); reactions are limited to one every 2 s | `table.ts:203-205,955-975,1849` |

**What a stolen `vegas_server` password could do** (check 5). It could read every public event, nickname, table and
account id, but not hole cards (they need `EVENT_KEY`). It can insert forged events and payments that pass the
trigger's checks. The bigger risk is the rows the server trusts on restart:
- `table_snapshots.state` holds the stacks put back after a restart;
- `participants.guest_token_hash` decides which seat token opens which seat;
- `participants.account_id` decides whose ledger it is;
- `server_lease` holds the write lease (locking it out stops writes).

With those, someone could change stacks, take over seats and lock the real server out of writing (V13 shows what it
can't do). Mitigations: rotate on any suspicion (`docs/persistence-audit.md` §7 G), and consider Supabase's network
restrictions if Render's outbound addresses can be pinned.

---

## 4. Not tested

| What | Why |
|---|---|
| Supabase dashboard settings: sign-up off, anonymous sign-ins off, Data API off, minimum password length, asymmetric JWT keys, network restrictions | They need the dashboard or requests to Supabase, which are outside the read-only list allowed for production. Local emulation shows the schema is locked even if the Data API were on (V12) |
| Whether the Data API is truly unreachable from the internet | Needs a request to Supabase's REST endpoint, which isn't on the allowed list |
| Sign-out of other devices and key rotation against real Supabase | No real accounts allowed; code and tests only (V10) |
| How `X-Forwarded-For` arrives behind Cloudflare and Render (whether the rightmost entry is really the client) | Needs server-side logging in production. If it's a Cloudflare address, every per-IP limit is shared by many users, and one person could block friends from joining |
| The production page's meta CSP | Reading the page body isn't on the allowed list; the header CSP is verified (V18) |
| Load: connection floods, slow clients holding sends in memory, memory per socket, a restart with millions of events | Production load is out of bounds; locally only the rates in SEC-02 were measured |
| The cause of SEC-03 (Cloudflare or an older build) | Needs Render's deploy log or Cloudflare settings |
| Release dates of the pinned Actions | `gh api repos/<action>/commits/<sha>` returned 404 from this machine; the SHAs do resolve in CI |
| GitHub Actions minutes and who can download backup artifacts | Billing and collaborator lists need account access |
| Decrypting a real backup and where the owner keeps the keys | Owner-held keys |
| XSS with malicious names in a real browser | Code review only (V19) |
| Timing side channels | Not attempted |
| Supabase Auth abuse (password spraying, reset-email floods) | Supabase-side limits; requests not allowed |

---

## 5. Privacy (check 10)

**What is stored, and where.**
- **Supabase Auth** (`auth.users`): email, password hash, sign-in times, and Supabase's own audit and IP logs.
- **`vegas.accounts`:** the account id only (a UUID).
- **`vegas.participants`:** the alias, seat-token hash, host flag and account id.
- **`vegas.session_results`:** each player's nickname and chip results, kept permanently (append-only).
- **`vegas.events`:** the full public event log (nicknames, actions, amounts, table names), kept permanently; hole
  cards are encrypted.
- **Not stored:** chat (memory only, gone at session end).
- **On the device:** the last nickname and table presets in `localStorage`; seat tokens in `sessionStorage`.
- **Request logs:** Render, Cloudflare and Vercel hold IP addresses and paths, including `/join/<token>` paths at
  Vercel.

**Who can see it.**
- **Players:** only their own tables (by token or account), and their own lifetime ledger.
- **Owner:** everything, through the dashboard.
- **Backups:** anyone holding the age key.

**For how long.** Indefinitely: no purge exists yet (OQ-4). Deleting an account removes the link to it, but the
nicknames stay in results and events (RQ-85).

**A privacy policy would need to say:**
- what is collected (email, nicknames, game actions, chip results, technical logs with IP addresses);
- why (running the game and the ledger);
- the processors (Supabase in Singapore, Render in Singapore, Cloudflare, Vercel, GitHub for backups) and that data
  leaves the player's country;
- how long it is kept (indefinitely, until a purge exists);
- that nicknames stay in session results and the event log after an account is deleted;
- that players can ask the owner to delete their account, and what that does;
- that there is no tracking or advertising, and no age check (RQ-61);
- a contact.

---

## 6. The 5 fixes that matter most before the pilot

1. **SEC-01:** give private cards by the alias dealt in, not by seat number, and add the vacated-seat snapshot test.
   Until then: don't seat anyone while the game is paused.
2. **SEC-02:**
   - rate-limit per participant and per IP across connections;
   - cap sockets per seat token and per IP, and participants per table;
   - add a cooldown on seat requests and cancels;
   - coalesce broadcasts.
3. **SEC-04:**
   - set storage batches the database will never accept aside instead of retrying them forever;
   - cap chip totals below 2^31 (or move to `bigint`, a migration for the owner's review);
   - don't write accounts for deleted users.
4. **SEC-03:** find out why production doesn't negotiate compression, and budget 750 player-hours a month until it
   does.
5. **SEC-05 with SEC-06:** add invite revoke and replace for the host; refuse invisible and look-alike characters in
   names; allow chat only to seated players.

**Also worth doing soon:**
- **SEC-07:** a server-side account allowlist, so closed sign-up doesn't rest on one dashboard switch.
- **SEC-13:** set Supabase's minimum password length.
