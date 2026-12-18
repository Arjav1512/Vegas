# Deployment: Vercel + Render + Supabase (P2)

How Vegas runs in production (ADR 0005; decisions in `docs/persistence-audit.md` §4), every setting, the database
change P2 makes, and the owner's setup and smoke test (§5).

| Piece | Where | Live at (2026-12-09) | Config in the repo |
|---|---|---|---|
| Web app (static) | Vercel, global CDN | https://vegas-web-pi.vercel.app | `vercel.json` |
| Game server (Node, API + WebSocket) | Render free web service, Singapore | https://vegas-server-taaa.onrender.com | `render.yaml` |
| Database and sign-in | Supabase Postgres and Auth, Singapore | the Supabase project | `supabase/migrations/` (applied on push to `main`) |

**Status:** live since 2026-12-09 (owner). The read-only production checks, the bandwidth figures and the owner's
routine after launch are in `docs/deploy-checklist.md`.

The web app calls the game server directly on its own origin (decision D5): the API with CORS, the WebSocket with an
Origin check. Vercel preview deployments are built without the server's URL and are not on its allowed list, so
they never reach it (D15).

## 1. Settings

The game server checks every setting at startup (`apps/server/src/config.ts`) and refuses to start in production
if one is missing or wrong. The log names the variable, never its value.

| Where | Variable | Secret | Value |
|---|---|---|---|
| Render | `NODE_ENV` | No | `production` (in `render.yaml`) |
| Render | `TRUST_PROXY` | No | `1` (in `render.yaml`): Render's public edge is in front, so its client-address headers are trusted for per-IP limits |
| Render | `CLIENT_IP_HEADER` | No | `cf-connecting-ip` (in `render.yaml`): the header the edge sets to the client's address. If it is missing, `true-client-ip` is used (`docs/security.md` §8.1) |
| Render | `DATABASE_URL` | **Yes** | Supabase session pooler string for `vegas_server` (`persistence-audit.md` §7 E) |
| Render | `EVENT_KEY` | **Yes** | The key in your password manager (§7 D). Never a new one for an existing database |
| Render | `ALLOWED_ORIGINS` | No | The Vercel production URL, `https://vegas-web-pi.vercel.app`: scheme and host only, no trailing slash. Several: comma-separated |
| Render | `SUPABASE_URL` | No | `https://<project-ref>.supabase.co`: sign-in tokens are checked against this project's published keys; only signed-in accounts create tables (`docs/accounts.md`) |
| Render | `PORT` | No | Set by Render (10000) |
| Render | `BANDWIDTH_PERIOD_START_DAY` | No | P5: `1` (Render's billing period starts on the 1st; in `render.yaml`, and in the dashboard since Auto Sync is off). The bandwidth guard counts per period |
| Render | `MAX_OPEN_TABLES` | No | P5, optional: the most tables open at once (default 20, owner's D5 from the capacity test) |
| Vercel (Production only) | `VITE_SERVER_URL` | No (public) | The Render URL, `https://vegas-server-taaa.onrender.com`. The production build fails without it |
| Vercel (all environments) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | No (public) | Sign-in (P3): the project URL and its publishable key, never the secret key. The CSP allows `*.supabase.co`; each build's meta policy names the exact project |
| Vercel (Production) | `VITE_TURNSTILE_SITE_KEY` | No (public) | P5: Cloudflare Turnstile's site key. The secret key goes only into Supabase (Attack Protection) |
| Vercel (Production) | `VITE_CONTACT_EMAIL` | No (public) | P5: the Vegas Gmail address, shown on the Privacy notice and Terms |
| Vercel (all environments) | `ENABLE_EXPERIMENTAL_COREPACK` | No | `1`: Vercel then uses the exact pnpm version from `package.json` |

Never give a secret a `VITE_` name: Vite builds every `VITE_` value into the public web bundle. The Vercel build
fails if the bundle contains secret material (`scripts/scan-bundle.mjs`; CI runs the same check).

Production refuses the end-to-end test settings `VEGAS_E2E_RATE_LIMIT` and `VEGAS_E2E_BETWEEN_HANDS_SEC`.

## 2. What the web app sends and allows

- **Security headers** (`vercel.json`), on every page:
  - a Content-Security-Policy: scripts, styles and fonts from the app only; connections to `*.onrender.com`;
    no plugins; no framing;
  - each build adds a second policy (a meta tag) naming the exact game server, and browsers enforce both;
  - `Referrer-Policy: no-referrer`, so an invite link in the address bar is never sent to another site;
  - `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and a Permissions-Policy that turns off camera,
    microphone and location.
- **Pages** `/new`, `/join/…` and `/t/…` are served by the app (rewrites).
- **Waking up:** pages that need the server first check `/api/health`. If it hasn't answered within 2 seconds
  (the free server sleeps after 15 idle minutes and takes about a minute to wake), they show "Waking up the table
  server. This can take up to a minute." and keep checking. After 2 minutes: "Can't reach the table server",
  with Try again. The landing page starts waking the server in the background.
- **Keeping it awake:** during a game the client's `PING` every 15 s keeps the server awake. Render counts WebSocket
  messages as traffic (Render docs, "Spinning down on idle"), so no extra HTTP heartbeat is needed.
- **Reconnecting:** the table reconnects with back-off (1, 2, 4 … 30 s). It reconnects at once when the tab
  becomes visible again or the network comes back.

## 3. One writer during a deploy

On every deploy Render starts the new server, switches new connections to it, and stops the old one **60 seconds
later**. Old WebSockets stay on the old server until then. Without coordination both servers would hold the same
tables in memory and write the same streams, and the new one would miss everything the old one stored after it
started.

A single-row lease in the database (`vegas.server_lease`, migration `20261207120000_vegas_server_lease.sql`,
`apps/server/src/persist/lease.ts`) makes one server the writer:

1. The new server answers health checks at once, so Render switches traffic to it. It does not load any table yet.
2. The first player request that reaches it (an invite, a reconnecting socket) asks the old server to hand over.
   Render's own requests don't: its health checks, and the port check it makes on `/` while the new server starts,
   which is answered at once (404) without waiting for the tables. The old server notices within 2 s. It closes its sockets with code 1012 ("service restart"), so clients
   reconnect to the new server. It stores everything queued, then lets go of the lease.
3. The new server takes the lease, loads the tables, voids any hand in progress (`HAND_VOIDED`), and brings the
   game back paused for the host. Player requests that arrived meanwhile were waiting (up to 25 s) and now go
   through. In the local rehearsal (§6) this took about 3 seconds.
4. If no player reaches the new server first, the old one gets SIGTERM after 60 s, does the same, and releases.

Every write checks the lease inside its own transaction, so a server that has been replaced can never write again.
A crashed server's lease expires after 15 s.

**With no table open** (since 2026-12-17) the holder renews every 10 s instead of every 2 s, which cuts an idle server's
billed traffic by two thirds. The handover isn't slower for it, because a waiting server rings a doorbell:
- Postgres `NOTIFY` on the channel `vegas_lease`, when it starts waiting, when it asks, and every 10 s while it waits.
  The holder listens on a connection of its own, renews at once when it hears it, and stays at 2 s while anyone waits.
  Measured: 1.0 s from request to handover with no table open (it was 2.0 s).
- Every idle renewal rings the holder's own bell too. If that isn't heard (a pooler that drops notifications, a lost
  connection), the holder goes back to 2 s until it is. So it needs a session-mode connection to save anything, but
  never to be safe.
- A request in the few seconds before a lost bell is noticed waits for the next renewal, 10 s at most.

A development server pointed at the production database never asks for a handover. It only waits for a free lease.
Even so, don't run one against production while Render is live.

Deploys void a hand in progress. To keep them rare, Render deploys only after CI passes on `main`
(`autoDeployTrigger: checksPass`), and only when files the server uses change (`buildFilter`). Web and docs changes
don't restart it.

## 4. The database change in P2

`20261207120000_vegas_server_lease.sql` adds one table, `vegas.server_lease`:
- It has one row at most, and holds which server writes and until when. No player data.
- RLS is on.
- `vegas_server` may read, add and update it. It cannot delete it.
- `vegas_backup` may read it, like every vegas table: the storage tests fail for any table without that policy.
- No other role has any access.

It applies in one transaction on merge, like the others. If it hasn't been applied yet when the new server starts
(Render and Supabase both act on the push to `main`), the server waits and retries until it has.

## 5. Owner setup (after you merge P2) — done 2026-12-09

Steps A to D are done: the site and the server are live at the addresses above. Step E (the two-device smoke test
with a redeploy mid-hand) is listed in `docs/deploy-checklist.md` §4 if it hasn't been run yet.

Values go only where a step says: the Render or Vercel dashboard. Nothing goes in the repository or the chat.

### A. Confirm the new migration (a few minutes after merging)

In Supabase, open **SQL Editor** → **New query**, paste and **Run**:

```sql
select
  (select count(*) from supabase_migrations.schema_migrations
     where version in ('20261206120000', '20261206130000', '20261207120000'))        as migrations_applied,
  (select count(*) from pg_tables where schemaname = 'vegas')                       as vegas_tables,
  (select count(*) from pg_tables where schemaname = 'vegas' and rowsecurity)       as tables_with_rls,
  (select count(*) from pg_policies where schemaname = 'vegas')                     as policies,
  has_table_privilege('vegas_backup', 'vegas.server_lease', 'select')               as backup_reads_lease,
  has_schema_privilege('anon', 'vegas', 'usage')
    or has_schema_privilege('authenticated', 'vegas', 'usage')
    or has_schema_privilege('service_role', 'vegas', 'usage')                       as api_roles_can_see_vegas;
```

Expected: `migrations_applied` **3**, `vegas_tables` **6**, `tables_with_rls` **6**, `policies` **13**,
`backup_reads_lease` **true**, `api_roles_can_see_vegas` **false**. If not, send me the numbers (no secrets in them).

### B. Create the Vercel project (to learn the web app's address)

1. Go to vercel.com → **Sign Up** / **Log In** with GitHub.
2. **Add New…** → **Project** → find `Vegas` under your GitHub account → **Import**. If it isn't listed, click
   **Adjust GitHub App Permissions** and give Vercel access to that one repository.
3. On the configure screen:
   - **Framework Preset:** `Other`.
   - **Root Directory:** leave `./`.
   - **Build and Output Settings:** leave everything as it is (`vercel.json` sets them).
   - Open **Environment Variables** and add `ENABLE_EXPERIMENTAL_COREPACK` = `1`, then click **Add**.
4. Click **Deploy**. **This first build is expected to fail** with `VITE_SERVER_URL must be set for the production
   deployment`: the server doesn't exist yet. That message means the safety check works.
5. Open the project → **Settings** → **Domains**. Note the `….vercel.app` address, for example
   `vegas-abc.vercel.app`. That is your web app's address.
6. **Settings** → **General** → **Node.js Version**: choose `22.x` → **Save**.

### C. Create the game server on Render

1. Go to render.com → **Get Started** → sign up with GitHub.
2. In the dashboard: **New** → **Blueprint**. Connect your GitHub account if asked, giving Render access to the
   `Vegas` repository only. Select it.
3. Render reads `render.yaml` and shows one service, `vegas-server` (Free, Singapore). It asks for three values:
   - `DATABASE_URL`: the same Session pooler string as in your local `.env` (setup step E): user
     `vegas_server.<project-ref>`, the **vegas_server** password from your password manager, ending in
     `?sslmode=require`. If you skipped step E, build it as step E describes.
   - `EVENT_KEY`: copy **"Vegas EVENT_KEY"** from your password manager. Exactly that one; never a new key.
   - `ALLOWED_ORIGINS`: `https://` + your Vercel address from B5, for example `https://vegas-abc.vercel.app`.
     No trailing slash.
   - `SUPABASE_URL`: your project URL, `https://<project-ref>.supabase.co` (Supabase → **Project Settings** →
     **Data API** or **API Keys** shows it). Public, not a secret.
4. Click **Apply** (or **Deploy Blueprint**). Open the service → **Logs**. After the build (a few minutes) you should
   see `game server listening on port 10000 (production)` and `storage: Postgres (0 table(s) to restore)`. If you see
   `config: …`, the line names the setting to fix: change it under **Environment**, and Render redeploys.
5. At the top of the service page, copy its URL, for example `https://vegas-server.onrender.com`. Open
   `<that URL>/api/health` in your browser: it should show `{"ok":true,…}`.

### D. Point the web app at the server

1. Vercel → your project → **Settings** → **Environment Variables** → add:
   - **Key:** `VITE_SERVER_URL`, **Value:** the Render URL from C5 (no trailing slash).
   - **Environments:** tick **Production** only. Untick Preview and Development, so previews never reach the
     production server (D15).
2. **Deployments** → the failed deployment → **⋯** → **Redeploy**. The build log should end with
   `scan-bundle: apps/web/dist is clean.` and the deployment should be **Ready**.

### E. Smoke test on the real stack

Use your laptop and a phone on **mobile data** (not your Wi-Fi), so the phone is a real outside device.

1. **Create:** open your Vercel address on the laptop → **Create a table** → create it and take a seat.
   - If the server was asleep, you see "Waking up the table server" for up to a minute, then the page.
   - Logs (Render) should show `table tbl_… created`.
2. **Join:** copy the invite link (table menu) and open it on the phone. Ask for a seat, approve it on the laptop.
3. **Play:** start the game and play one full hand to the end, then start a second hand. Put chips in, but don't
   finish it.
4. **Redeploy mid-hand:** Render → service → **Manual Deploy** → **Deploy latest commit**. Keep playing; the table
   works as normal while the new server starts.
5. **Watch the handover:** when the deploy shows **Live**, reload the page on the laptop (that is a new player
   reaching the new server).
   - Within a few seconds both screens should show **Game paused**.
   - Stacks should be as they were before the interrupted hand.
   - The ledger should be unchanged, and hand 1's result kept.
   - Logs: the old instance says `a newer server is taking over … handed over`; the new one says
     `restored 1 table(s)`.
   - If you don't reload, the same happens about a minute after **Live**, when Render stops the old server.
6. **Resume:** the host presses **Resume**; the next hand is dealt.
7. **Check the data:** Supabase → **Table Editor** → schema `vegas` → `events`: rows for your table, including one
   `HAND_VOIDED`. Private card rows have an empty `payload` and a filled `payload_enc`.
8. **Sleep and wake (optional):** leave everything closed for 20 minutes, then open the invite link again. You
   should see "Waking up the table server", then your table, paused, with the same stacks.

### F. Tell me when you're done

Tell me which steps passed, and paste any log line that looked wrong (logs contain no secrets).

## 6. Verified before review (2026-12-07)

- **Unit and integration tests:**
  - config: production requirements, origins, numbers, no secret in any error;
  - CORS and Origin checks on the API and the WebSocket;
  - client IP behind a proxy, with per-IP limits per player;
  - a starting server waits for its tables; a retiring server closes its sockets with 1012 and answers 503;
  - lease: one writer, the fence, expiry of a crashed holder, no takeover from a development server, and the idle pace
    with its doorbell (2026-12-17);
  - a full simulated deploy against Postgres: the new server gets the hand the old one finished after it started,
    and voids the hand in progress;
  - the bundle scan; the server URL check.
- **Local rehearsal of the real stack:**
  - the production build served with `vercel.json`'s headers, on a different origin from the server;
  - a load balancer that switches new connections and keeps old ones, as Render does;
  - two browsers playing; server B started mid-hand; traffic switched; a third player arrived.
  - Results: handover and reconnect in about 3 s; both players saw Game paused; resume dealt hand 2 on server B;
    the database held `HAND_VOIDED` and encrypted private rows; zero console errors and zero CSP violations.
- **Render build:** a clean checkout installs the server only (`--filter "@vegas/server..."`) with
  `NODE_ENV=production` and starts with tsx.

Not verified here, because it needs your accounts:
- The real Render and Vercel deployments: the smoke test (§5 E) checks them. The read-only checks of the live
  stack passed on 2026-12-09 (`docs/deploy-checklist.md` §2).
- Which headers reach Vegas itself: the log lines `[vegas] client address headers (HTTP)` and `(WebSocket)` say.
  Public header-echo services behind the same Render edge received the client's address in `cf-connecting-ip` and
  `true-client-ip`, for both kinds of request (2026-12-16). The last `X-Forwarded-For` entry is **not** the client:
  it's a machine inside Render.

## 7. GitHub secret scanning

The repository is public since 2026-12-13, so GitHub's secret scanning and push protection are free, and both are on
(checked 2026-12-18 through the repository's API). They add to what already protects secrets:
- `.env` is git-ignored, and `.env.example` holds names only;
- the bundle scan fails Vercel's build and CI if the web app contains secret material;
- secrets live only in the Render, Vercel and GitHub Actions dashboards.

Backups don't run here any more: the backup workflow is disabled and its artifacts deleted (2026-12-18). They move to
the private `vegas-backup` repository in January 2027 (`ops/vegas-backup/SETUP.md`).
