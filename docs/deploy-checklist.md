# Deploy checklist: what's live, how it's checked, and what to watch

The running production stack, the read-only checks that verify it, how much traffic it can carry on Render's free
plan, the owner's routine after launch, and every free-tier limit (§5). How it is set up: `docs/deployment.md`.

## 1. What's live (since 2026-12-09; open sign-up since 2026-12-17)

| Piece | URL | Plan |
|---|---|---|
| Web app | https://vegas-web-pi.vercel.app | Vercel Hobby (free) |
| Game server | https://vegas-server-taaa.onrender.com (health: `/api/health`) | Render free web service, Singapore |
| Database and sign-in | The Supabase project (Singapore) | Supabase free |

- Ten migrations, the last `20261222120000_vegas_server_controls`; check them with §2.1 after they apply.
  Accounts are on (`/api/health` says `"accounts":true`), and anyone can sign up (`docs/accounts.md` §5).
- Render deploys only after CI passes on `main`, and only when server files change (`render.yaml`).
- **Don't merge server changes while a game is likely on, e.g. evenings (owner, 2026-12-16).** Such a merge restarts
  the server about 10 minutes later, once CI has passed on `main`. The restart cancels the hand in play (stacks go
  back to where they were before it), the table comes back paused until the host resumes, and, with `FAIRNESS=on`,
  the next hand's check reads "Verified · this hand's shuffle was restarted".
  - Restarts the server: a merge that changes `apps/server/`, `packages/` (not their tests or Markdown) or the root
    package files; `render.yaml`; a manual deploy; any change to an environment variable in the Render dashboard.
  - Doesn't: merges that change only docs, tests or the web app.
  - A migration is applied on the merge itself, so it follows the same rule.
- **Blueprint Auto Sync is off (the owner's choice, 2026-12-10):** a change to `render.yaml` does not reach Render on
  its own. Any new or changed setting there (an environment variable, the health check path, the plan) needs either a
  manual Blueprint sync in the Render dashboard, after checking the diff Render shows, or the same change made by hand
  in the service's settings. Say which in the PR that changes `render.yaml`.
  - `CLIENT_IP_HEADER=cf-connecting-ip` (PR #24): set by the owner in the dashboard. After a deploy, Render's log
    should have two lines, the second once someone opens a table:
    `[vegas] client address headers (HTTP): …; per-IP limits use cf-connecting-ip`, and the same with `(WebSocket)`.
- The Blueprint can only declare the free web service: `tests/render-billing.test.ts` fails CI on any other plan,
  on a service without a plan (Render's default is paid), and on databases, disks, workers, private services, cron
  jobs, key-value stores, scaling or preview environments.

## 2. Production checks (read-only)

Never create tables, sessions or any other data in production to test it: the event log is append-only. These
checks only read. Last run 2026-12-09: **all pass**.

| # | Check | How | Result |
|---|---|---|---|
| 1 | Health | `curl -i https://vegas-server-taaa.onrender.com/api/health`, and `curl -I` (HEAD) | 200, `{"ok":true,"engineVersion":"0.5.0","protocolVersion":1,"accounts":true}` (0.4.0 before the build with the audit fixes); HEAD: 200, the same headers, no body (from PR #16; it answered 404 before) |
| 2 | Security headers | `curl -I https://vegas-web-pi.vercel.app/` | CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`, COOP, Permissions-Policy all present |
| 3 | CSP `connect-src` | The header allows `*.onrender.com` and `*.supabase.co`; the page's meta policy narrows it to `https://vegas-server-taaa.onrender.com`, `wss://vegas-server-taaa.onrender.com` and the one Supabase project, and browsers enforce both | In Chrome, `fetch` to another `*.onrender.com` app and to another Supabase project were both blocked as CSP violations; the real server answered |
| 4 | CORS, allowed origin | `curl -X OPTIONS …/api/v1/me/ledger -H "Origin: https://vegas-web-pi.vercel.app" -H "Access-Control-Request-Method: GET"` | 204 with `access-control-allow-origin` set to that origin |
| 5 | CORS, any other origin | The same with `Origin: https://evil.example.com`, and with a Vercel preview-style origin | 403, no CORS headers; a POST preflight answers `FORBIDDEN_ORIGIN` |
| 6 | WebSocket from another origin | `curl --http1.1 …/ws -H "Connection: Upgrade" -H "Upgrade: websocket" -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: …" -H "Origin: https://evil.example.com"` | 403 Forbidden (the allowed origin gets 101) |
| 7 | Landing page and sign-in dialog | Chrome (desktop 1440×900 and phone 390×844) opens the landing page and the Sign in dialog, recording console messages and CSP violations | No console errors, no failed requests, no CSP violations |

Note on check 6: a socket with no `Origin` header is accepted. Browsers always send one, so cross-site hijacking
is still refused; a non-browser client can set any header it likes anyway.

### 2.1 Database check after a migration (read-only)

Run in the Supabase SQL editor after migrations apply (they apply on push to `main`). Only `select`s. Expected with
all nine migrations (verified on Supabase's Postgres 17.6.1.134 image, 2026-12-13, and the counts in production by the
owner, 2026-12-17; P5 added `bandwidth_usage`, its
trigger and two functions):

- **Counts:** 13 tables, 13 with RLS, 31 policies, 10 triggers, 5 functions (`bandwidth_only_grows`,
  `events_append_only`, `host_status`, `ledger_append_only`, `settlement_payment_check`).
- **Tables:** accounts, bandwidth_usage, events, hosts, invites, participants, server_controls, server_lease,
  session_results, settlement_payments, settlements, table_snapshots, tables; none marked `(NO RLS)`.
- **Policies:** per table, `backup_read` for vegas_backup, plus `server_rw` (ALL) on invites, participants,
  server_lease, table_snapshots, tables and bandwidth_usage; `server_in` (INSERT) and `server_ro` (SELECT) on accounts, events,
  session_results, settlements and settlement_payments; `server_ro` only on hosts and server_controls.
- **Triggers:** the append-only and no-truncate pair on events, session_results, settlements and
  settlement_payments, plus `settlement_payments_check` and `bandwidth_usage_only_grows`; all enabled (`O`).
- **Chip columns:** all seven `bigint`.
- **Payment check:** owner postgres, invoker, volatile (`v`), `search_path=""`, `bigint_sums` true.
- **Hosts:** `hosts` = `accounts`, `accounts_not_hosts` 0, `auth_fk` 1, the server can read but not insert.
- **P5 (query 6):** `host_status` owner postgres, `definer`, `s`, `search_path=""`; only `vegas_server` may execute it
  (`server_exec` true, `anon_exec`, `authenticated_exec`, `service_role_exec` false); `revoked_at` and
  `max_open_tables` columns exist; the server can add to `bandwidth_usage` but not delete.

```sql
-- 1. Counts
select
  (select count(*) from pg_tables where schemaname = 'vegas')                                   as tables,
  (select count(*) from pg_tables where schemaname = 'vegas' and rowsecurity)                   as rls_tables,
  (select count(*) from pg_policies where schemaname = 'vegas')                                 as policies,
  (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where c.relnamespace = 'vegas'::regnamespace and not t.tgisinternal)                       as triggers,
  (select count(*) from pg_proc where pronamespace = 'vegas'::regnamespace)                     as functions;
-- 2. Names
select string_agg(tablename || case when rowsecurity then '' else ' (NO RLS)' end, ', ' order by tablename) as tables from pg_tables where schemaname = 'vegas';
select string_agg(tablename || '.' || policyname || ' [' || array_to_string(roles, ',') || ' ' || cmd || ']', E'\n' order by tablename, policyname) as policies from pg_policies where schemaname = 'vegas';
select string_agg(c.relname || '.' || t.tgname || ' -> ' || t.tgfoid::regproc || ' (' || t.tgenabled::text || ')', E'\n' order by c.relname, t.tgname) as triggers
  from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'vegas'::regnamespace and not t.tgisinternal;
-- 3. Chip columns are bigint
select table_name || '.' || column_name || ' ' || data_type as chip_columns from information_schema.columns
 where table_schema = 'vegas' and ((table_name = 'session_results' and column_name in ('buy_in','rebuys','adjustments','cash_out','net'))
    or (table_name in ('settlements','settlement_payments') and column_name = 'amount')) order by 1;
-- 4. The payment check
select pg_get_userbyid(proowner) as owner, case when prosecdef then 'definer' else 'invoker' end as security, provolatile, proconfig,
       prosrc like '%owed      bigint;%' and prosrc like '%paid      bigint;%' as bigint_sums
  from pg_proc where oid = 'vegas.settlement_payment_check()'::regprocedure;
-- 5. Hosts
select (select count(*) from vegas.hosts) as hosts, (select count(*) from vegas.accounts) as accounts,
       (select count(*) from vegas.accounts a where not exists (select from vegas.hosts h where h.account_id = a.id)) as accounts_not_hosts,
       (select count(*) from pg_constraint where conname = 'hosts_auth_user_fk') as auth_fk,
       has_table_privilege('vegas_server', 'vegas.hosts', 'select') as server_can_read,
       has_table_privilege('vegas_server', 'vegas.hosts', 'insert') as server_can_insert;
-- 6. P5: who may host, and the bandwidth table
select pg_get_userbyid(proowner) as owner, case when prosecdef then 'definer' else 'invoker' end as security, provolatile, proconfig,
       has_function_privilege('vegas_server', oid, 'execute') as server_exec, has_function_privilege('anon', oid, 'execute') as anon_exec,
       has_function_privilege('authenticated', oid, 'execute') as authenticated_exec, has_function_privilege('service_role', oid, 'execute') as service_role_exec,
       (select count(*) from information_schema.columns where table_schema = 'vegas' and table_name = 'hosts' and column_name in ('revoked_at', 'max_open_tables')) as new_host_columns,
       has_table_privilege('vegas_server', 'vegas.bandwidth_usage', 'insert') as server_adds_bandwidth,
       has_table_privilege('vegas_server', 'vegas.bandwidth_usage', 'delete') as server_deletes_bandwidth
  from pg_proc where oid = 'vegas.host_status(uuid)'::regprocedure;
```

Expected for query 6: `postgres | definer | s | {"search_path=\"\""} | t | f | f | f | 2 | t | f`.

### 2.2 Owner controls: pause, resume, close a table (SQL)

Set from the Supabase SQL editor; the game server reads them on its periodic poll (at most ~60 seconds) and acts.
There is no admin page or route. Open games keep playing while paused and finish normally; closing a table lets its
current hand finish and saves results before the session ends. If the server can't read these, it keeps its last
known state.

```sql
-- Pause: refuse new tables and hosting (open games keep playing)
update vegas.server_controls set paused = true,  updated_at = now() where id = 1;

-- Resume
update vegas.server_controls set paused = false, updated_at = now() where id = 1;

-- See which tables are open (host email too)
select t.id, t.name, t.created_at, u.email as host
from vegas.tables t left join auth.users u on u.id = t.host_account_id
where t.status = 'open' order by t.created_at;

-- Close one table (finishes the current hand, saves results, then ends the session)
update vegas.tables set close_requested_at = now() where id = '<tbl_...>';
```

Notes: the server never writes these columns (it only reads them), so a running server never clears a pending close.
`close_requested_at` stays set on the row after the table ends; it has no further effect once the table's status is
`ended`. A close survives a restart: the server re-reads it on the next poll and acts.

## 3. Bandwidth (measured 2026-12-09; snapshot deltas measured 2026-12-15)

Render's free plan includes **5 GB of outbound bandwidth a month** for the workspace. Without a payment method on
file, going over suspends free services until the next month.

**How it is measured:** `pnpm --filter @vegas/server exec tsx test/bandwidth.measure.ts`. A 9-player NLH 1/2
table plays 60 hands (about an hour of play) over real HTTP and WebSocket against the local in-memory server. The
players act at random, loose and passive: 1,118 actions, 31 showdowns. The script counts every byte the server
writes to each socket, WebSocket framing included. TLS adds about 1% more (some 22 bytes on each of about 1,400
messages).

**Since snapshot deltas (owner's D6, 2026-12-15),** a connection gets the whole table once, then only what changed
(`SNAPSHOT_DIFF`). Same script, same seed, same 60 hands:

| What | Before deltas, uncompressed | **With deltas, uncompressed (production)** | With deltas, compressed |
|---|---|---|---|
| Per player, joining | about 27 KiB (compressed) / 98 KiB | about 10 KiB (compressed) | |
| **Per player-hour** | 6.95 MiB (7,117 KiB) | **1.18 MiB (1,213 KiB), −83%** | 0.53 MiB |
| A full 9-player table, per hour | about 63 MiB | about 11 MiB | about 5 MiB |
| Player-hours in 5 GB | about 750 | **about 4,300** | about 9,600 |

**Our own compression (owner's D7, 2026-12-15),** on top of deltas: where WebSocket compression isn't negotiated
(production), the server deflates big card-free messages itself (rules: `docs/security.md` §3.4). Measured with
`BW_MODE=edge` (no WebSocket compression, as behind Render's edge) and `BW_MODE=edge-d7`:

| | Per player-hour | Joining | Player-hours in 5 GB |
|---|---|---|---|
| Deltas only, as production without D7 (`edge`) | 1.16 MiB (1,189 KiB) | 29 KiB | about 4,400 |
| **Deltas + D7 (`edge-d7`)** | **0.51 MiB (522 KiB), −56%** (before pacing, below) | 12 KiB | **about 10,000** |
| For comparison, WebSocket compression negotiated (`local`) | 0.53 MiB (543 KiB) | 10 KiB | about 9,600 |

**With pacing (2026-12-20)** every action sends two messages (what happened, then whose turn it is), the second about 200
bytes. Same script and hands, `edge-d7`: **0.76 MiB (779 KiB) per player-hour**, +49%, so about 6,500 player-hours in
5 GB of player traffic, or about 4,500 at full tables with the server's own traffic and the verifiable shuffle. That is
for 60 hands an hour; paced hands take longer, so an hour holds fewer. `BW_PACING=off` measures without the pauses.

In the 2026-12-15 run, 842 of the host's 1,431 messages came compressed; none of them mentioned a card. From the start of this work (whole
snapshots, uncompressed, 6.95 MiB per player-hour) production now sends about 13 times less.

Size-normalising a player's own hand label (security.md §3.4): measured 2026-12-29, same script, `edge-d7` went from
0.76 to 0.77 MiB per player-hour (**+1%**) — the label and best five are resent only on a public hand change, so they
do not block compression on every frame.

The figures below are from before deltas (2026-12-09), kept for the record.

Since PR #18 the server offers to compress WebSocket messages over 1 KiB, each message on its own (permessage-deflate
without context takeover; why: `docs/security.md` §3.4). **In production it is not used:** Render's edge doesn't
negotiate it (SEC-03, below), so production sends everything uncompressed. Budget with the uncompressed column.

| What | Compressed (local, or a host that negotiates it) | **Uncompressed (production today)** |
|---|---|---|
| Per player, joining (first snapshot to seated) | about 31 KiB | about 98 KiB |
| Per player, per hand | about 28 KiB | about 116 KiB |
| **Per player-hour** (60 hands, plus a 2-byte ping every 30 s) | **about 1.7 MiB** | about 6.8 MiB |
| A full 9-player table, per hour | about 15 MiB | about 61 MiB |
| Landing-page visit | 272 bytes (one `/api/health`, uncompressed); the page itself (about 345 KiB on a first visit, cached afterwards) comes from Vercel, not Render | |

**What fits in 5 GB a month (before deltas):** about **750 player-hours** uncompressed (about 3,000 if
compression were negotiated), which was about 80 hours of a full 9-player table, or about 27 three-hour, 9-player
sessions a month. With deltas: about 4,300; with deltas and D7: about 10,000. A weekly home game still fits: four 3-hour sessions of 9 players use about 110 player-hours.

**Why production doesn't compress (SEC-03, security audit 2026-12-09):** production runs the build with compression
(`/api/health` reports engine 0.4.1, which came after PR #18), yet every handshake through
`vegas-server-taaa.onrender.com` comes back without `Sec-WebSocket-Extensions`, whatever the client offers; the same
code negotiates it locally. Render serves every app through its Cloudflare Workers proxy, and after an incident in
October 2023 Render "disabled the Cloudflare Workers feature around WebSocket Compression for the near-term"
(status.render.com, incident "Large WebSocket messages reported to be failing"); nothing says it was turned back on.
The server logs once per start whether the upgrade request offered compression
(`[vegas] WebSocket compression: …`), which tells whether the offer is removed before it reaches the server or the
answer after. There's no setting on our side to change it; any workaround (compressing inside our own messages, or
sending changes instead of whole snapshots) needs the owner's decision first.

Almost all of it is table snapshots: 1,205 of the host's 1,439 messages. Each is the whole table as that player
sees it, about 5 KiB for 9 players before compression (the largest 15 KiB), sent after every action.

### The server's own traffic (measured 2026-12-17)

Render also bills what the server itself sends out ("Service-Initiated" in its graph): here, its queries to Supabase.
Until 2026-12-17 the bandwidth guard didn't count it. Measured with the real server code in a container, against Postgres
over TLS 1.3 on its own network, from the kernel's byte counter (TCP/IP headers and ACKs included):

| | Sent to the database |
|---|---|
| Server awake, a table open | 6.7 KB a minute (the write lease renewed every 2 s, and the guard's own write) |
| Server awake, no table open | 2.2 KB a minute, about 0.09 GB a month. It was 6.7 KB (0.29 GB) before idle renewals every 10 s |
| A hand | about 4 KB, plus 3 KB per player dealt in (the figures below used the old flat estimate) |
| Per player-hour (60 hands) | 0.20 MB at a 9-player table, 0.22 at 6, 0.25 at 4, 0.30 at 2 |

For comparison, the same play sends 0.66, 0.52, 0.41 and 0.29 MB per player-hour to the players. Without the server's own
part, the guard's 4 GB would have been 5.5 GB (full tables) to 6.7 GB (4 players) on Render's bill.

Since 2026-12-28 the guard no longer uses the flat per-hand figure: it counts the size of each batch it writes
(`batchBytes` in `bandwidth.ts` — each event payload and the latest-state row, a private payload counted at its larger
encrypted size, plus a generous per-row allowance for scalar columns and statement framing), so a big latest-state row at
a full table counts as the many kilobytes it is rather than a few. It is a deliberate over-estimate: a test
(`db-batch-bytes.test.ts`) plays full 2-, 6- and 9-player hands to showdown and checks the count is never below the real
column values and payload sizes, nor below the wire figures in this row above (4 KB a hand + 3 KB a player) which include
TLS and protocol overhead the estimate otherwise omits — so the guard never under-reports. The lease renewals and the
guard's own write stay the fixed, measured
figures above. The player-hour figures above predate the change and are a floor; a table with many participants writes
more because its latest-state row is larger.

**Left out:** answers to Render's own health checks (no edge headers), about 6 KB a minute, which it doesn't seem to bill
(owner, 2026-12-17). UptimeRobot's come through the public edge and count.

**The guard now adds an estimate** from these figures (`OWN_TRAFFIC` in `apps/server/src/bandwidth.ts`): per lease renewal,
per count stored, per hand and per player dealt in. With it, Render's free 5 GB was about 5,500 player-hours a month at full
tables and about 7,000 at 4-player tables (verifiable shuffle on); with pacing (above) about 4,500 at full tables.

### Compression options (decided)

| | Per player-hour | Player-hours in 5 GB |
|---|---|---|
| **Uncompressed: what production gets today (SEC-03)** | 6.8 MiB | about 750 |
| Each message on its own (no context takeover): offered since PR #18; Render's edge doesn't negotiate it | 1.7 MiB (−75%) | about 3,000 |
| One stream per connection (context takeover): not used | 0.22 MiB (−97%) | about 23,000 |

- **Decision (owner, 2026-12-09):** on, without context takeover. A shared compression window would let earlier
  messages, including text other players chose, act as a dictionary for the size of later ones that carry your
  hole cards (CRIME/BREACH). Compressing each message alone rules that out. `docs/security.md` §3.4 has the rules
  that keep it so.
- **Cost:** one option in the server's `WebSocketServer` (the `ws` library supports it; every browser negotiates
  it), with no client change and no new dependency. It adds a little CPU per message over 1 KiB.

## 4. After launch (the owner's routine)

### Once

1. **UptimeRobot** (done, 2026-12-12: both monitors run; the server monitor was resumed after the HEAD fix). How it
   was set up, for reference: free account at uptimerobot.com → **Add New Monitor**, twice:
   - **Game server:** type **HTTP(s)**, URL `https://vegas-server-taaa.onrender.com/api/health`, interval 5 minutes.
   - **Web app:** type **HTTP(s)**, URL `https://vegas-web-pi.vercel.app/`, interval 5 minutes.
   - Alert contact: your email.

   UptimeRobot's free plan checks with **HEAD**, not GET, so the monitor checks the status only. The game server answers `HEAD /api/health` with 200 and the same headers as GET (no
   body); Vercel answers HEAD on the site. The server's other GET routes aren't for monitors: the invite preview
   needs a secret invite token, and `/api/v1/me/ledger` needs a sign-in. Render's own health check uses
   `GET /api/health` (`render.yaml`).

   A check every 5 minutes keeps the free Render server from sleeping (it sleeps after 15 idle minutes), so players
   never see "Waking up the table server". One always-on service uses about 744 of Render's 750 free instance
   hours a month, so keep it the only free Render service. Bandwidth for the checks is negligible (about 2.6 MB a
   month).
2. **Supabase sign-up settings** (done, 2026-12-17): `docs/accounts.md` §6, minimum password length 10 included.
3. If not done yet: the smoke test in `docs/deployment.md` §5 E (two devices, a redeploy mid-hand).

4. **Turning on the verifiable shuffle** (owner's D3), after PR #45 is deployed:
   1. Pick a time with no table open: saving the setting restarts the server, which cancels a hand in play and pauses
      the table. (A session that began before it stays "comes later" on its results page: only sessions whose every
      hand used the verifiable shuffle say it can be checked.) **Which tables are open** (read-only, Supabase SQL
      editor):

      ```sql
      select t.name, t.id, t.created_at, u.email as host
      from vegas.tables t left join auth.users u on u.id = t.host_account_id
      where t.status = 'open' order by t.created_at;
      ```

      Render's log line "N table(s) to restore" doesn't answer this: it counts sessions that ended in the last 30 days
      too, as they were at the last restart. To close an open table, its host opens `/t/<id>` and chooses Menu → End
      session; or wait: a table nobody is connected to ends by itself after 2 hours (counted again from a restart),
      results saved. **Never** change or delete the rows in SQL: the running server keeps the table in memory, and the
      results and ledger would be lost.
   2. Render → `vegas-server` → **Environment** → add `FAIRNESS` = `on` → save. Wait until the deploy is **Live**.
   3. Open a table and the menu: "Verify shuffle · When the session ends" (off, it says "Coming later").
   4. The landing page and the README say the shuffle is verifiable. That is fixed text and doesn't follow the setting.
   - To turn it off: set `FAIRNESS` to `off`, and change those words back. Bandwidth: about 0.62 MiB per player-hour instead of 0.51 (seeds don't
     compress), about 8,200 player-hours in 5 GB.

### Every month (about 5 minutes)

1. **Render** → **Billing**:
   - The current bill is **$0**, with no paid service, disk or database listed.
   - **Outbound bandwidth** is under 5 GB, with room for the rest of the month (§3: about 0.5 MiB per player-hour since
     snapshot deltas and D7; 1.2 MiB with deltas alone).
   - **Free instance hours** are under 750.
2. **Render** → `vegas-server`: the plan still shows **Free**, and the last deploys succeeded.
3. **Supabase** → Project → **Usage**: database size under 500 MB and egress under 5 GB. Free projects are paused
   after a week of inactivity (how we avoid it: §5); if the dashboard ever shows it paused, press **Restore**.
4. **UptimeRobot:** no unexplained downtime. Each deploy restarts the server and can show a short blip.
5. **GitHub** → Actions: the twice-weekly backups ran. Paused until they move to the private `vegas-backup`
   repository in January 2027; then check its Actions tab.
6. **P5:** `/api/health`'s `bandwidth.bytes` against Render's Billing figure. They should be close: since 2026-12-17 the
   count includes an estimate of the server's own database traffic (§3); TLS overhead to players isn't in it. If Render's
   is more than about 10% higher, the estimate needs another look. New tables stop at 4 GB, a log line warns at 3 GB. And delete sign-ups that never
   entered their code (`docs/accounts.md` §7).

## 5. Free-tier limits (₹0 rule, owner 2026-12-12)

Vegas must cost ₹0 (`CLAUDE.md`): every service runs on a free tier that needs no payment card, and no card is added
to any other account. Without a card, going over a limit pauses or suspends the service instead of billing.
**Render is the exception:** the owner's card is on file there (added for Blueprint verification), so Render bills
bandwidth overage instead of stopping; only build minutes have a $0 limit. Render's 5 GB is guarded by the
monthly check (§4) and, since P5, by the server's bandwidth guard (new tables stop at 4 GB), not by a hard stop. The figures
were read from each provider's own page on 2026-12-12; providers change them, so recheck before relying on one.

| Service | What we use | Free limit | How you'd notice we're close | Cheapest upgrade (later, the owner's decision) |
|---|---|---|---|---|
| **Supabase** (Postgres and Auth) | One project, Singapore | 50,000 monthly active users; 500 MB database; 5 GB egress a month (database and Auth together); 2 active free projects. Over the quota after a warning: restrictions such as read-only database or `402` on API requests, until the next billing cycle | Project → **Usage** (monthly routine, §4); Supabase emails when the Free quota is exceeded | Pro, about $25 a month: no pausing, 8 GB database, 250 GB egress, 100,000 users |
| **Gmail** (sign-up and reset emails, P5) | A dedicated Gmail account, App Password, Supabase custom SMTP (`smtp.gmail.com`, 465) | About 500 emails a day, rolling 24 hours ("more than 500 emails sent in a day" locks sending for 1–24 hours). Supabase's email rate limit is set to **20 an hour**, so at most 480 a day | Supabase → Auth → **Rate Limits** hits (users see "Too many tries"); bounce or "limit reached" messages in that Gmail inbox | A domain (a yearly fee) and a transactional sender with a free tier, such as Resend. Breaks the ₹0 rule, so only if the owner changes it |
| **Render** (game server) | One free web service, Singapore | 750 instance hours a month per workspace; sleeps after 15 minutes without inbound traffic; outbound bandwidth 5 GB a month (shown on the Billing page). **A card is on file, so bandwidth over 5 GB is billed, not stopped**; build minutes have a $0 limit. Over the instance hours, free services are suspended for the rest of the month | Render → **Billing** (monthly routine, §4), and since P5 the server's own guard: a warning at 3 GB, new tables refused at 4 GB (`/api/health` shows the count). §3 budgets about 5,500 to 7,000 player-hours a month, the server's own database traffic included; if a month is on course to pass 5 GB, pause hosting new tables before it does | Starter instance, about $7 a month (no sleeping); extra bandwidth billed per GB |
| **Vercel** (web app) | Hobby project | 100 GB Fast Data Transfer, 10 GB Fast Origin Transfer, 1,000,000 CDN requests, 1,000,000 function invocations, 100 deployments a day. Over a limit: that feature stops until 30 days have passed. Hobby is for non-commercial use | Vercel → project → **Usage**. A first visit is about 345 KiB, so 100 GB is roughly 300,000 first visits a month | Pro, about $20 a month per member |
| **GitHub Actions** (CI, backups) | CI in Vegas; backups (to move to a private `vegas-backup` repository) | Public repositories: standard runners are free. Private repositories: $12 of compute a month on GitHub Free (about 2,000 Linux minutes); 500 MB artifact storage. Without a card, usage is blocked once the allowance is used (as happened on 2026-12-10) | Settings → **Billing and plans** → Usage; jobs fail with "recent account payments have failed or your spending limit needs to be increased" | Keep Vegas public (free CI). The backup job uses about 20 minutes a month, far inside the allowance |
| **Cloudflare Turnstile** (CAPTCHA, P5) | One widget for `vegas-web-pi.vercel.app`, Managed mode | Free: unlimited challenges, 20 widgets, 10 hostnames per widget | Nothing to watch in practice; the Turnstile dashboard shows solve rates if sign-ups look odd | Enterprise only; not needed |
| **UptimeRobot** (monitors, §4) | Two HTTP(s) monitors, every 5 minutes | Free plan: check its current terms at uptimerobot.com before relying on it | Monitors stop or alerts stop arriving | Not needed; alternatives exist |

**Could the Supabase project pause for inactivity?** Supabase pauses a free project "after 1 week of inactivity"
and doesn't publish what counts as activity. With today's traffic it can happen:
- While the game server is awake it renews its lease in the database every 2 seconds, or every 10 with no table open
  (`apps/server/src/persist/lease.ts`), so the database is busy all the time.
- But Render puts the server to sleep after 15 minutes without visitors. After a week with no games and no visits,
  nothing touches the database.
- The twice-weekly backup connected too. It is paused (2026-12-18) until it moves to the private `vegas-backup`
  repository in January 2027.

How we avoid it, at ₹0:
1. **UptimeRobot's game-server monitor (§4, "Once", step 1)** checks `/api/health` every 5 minutes, which keeps the
   Render server awake, and the awake server keeps the database busy. This is the main guard, and it has run since
   2026-12-12.
   It uses about 744 of Render's 750 hours, so keep the game server the only free Render service.
2. **The backup workflow** (in `vegas-backup` from January 2027, about 20 minutes a month) connects twice a week.
3. **The monthly routine (§4):** if Supabase ever shows the project paused, press **Restore**. A paused project keeps
   its data.

The lease renewals also cost Supabase egress: about 0.07 GB a month of its 5 GB with no table open (measured 2026-12-17:
27 bytes a second in replies; check **Usage** after the first full month).

### If Gmail's daily limit is reached

Gmail allows about 500 emails a day over a rolling 24 hours. Supabase sends at most 20 an hour (480 a day), so this
should only happen if the account also sends other mail, or Google lowers the limit for a new account.

**What happens:** Google stops the account sending for about a day (1–24 hours). Meanwhile Supabase can't deliver
sign-up or reset codes: people who ask for a code see "We sent a code" but nothing arrives. Signing in with a password,
the tables and guests are unaffected.

**What to do:**
1. Sign in to the Vegas Gmail account. Google usually explains the block in a message or a banner; there is
   nothing to fix except waiting.
2. Check its **Sent** folder for mail Vegas didn't send. If there is any, change the account's password, which also
   revokes its App Passwords. Then create a new App Password and enter it in Supabase → Auth → **SMTP Settings**.
3. Leave Supabase's email rate limit at 20 an hour; don't raise it to catch up.
4. If someone is waiting for a code, they can try again the next day. Existing accounts can still sign in with
   their password.
