# Deploy checklist: what's live, how it's checked, and what to watch

The running production stack, the read-only checks that verify it, how much traffic it can carry on Render's free
plan, and the owner's routine after launch. How it is set up: `docs/deployment.md`.

## 1. What's live (2026-12-09)

| Piece | URL | Plan |
|---|---|---|
| Web app | https://vegas-web-pi.vercel.app | Vercel Hobby (free) |
| Game server | https://vegas-server-taaa.onrender.com (health: `/api/health`) | Render free web service, Singapore |
| Database and sign-in | The Supabase project (Singapore) | Supabase free |

- All six migrations are applied (`docs/ledger.md` §4); accounts are on (`/api/health` says `"accounts":true`).
- Render deploys only after CI passes on `main`, and only when server files change (`render.yaml`).
- The Blueprint can only declare the free web service: `tests/render-billing.test.ts` fails CI on any other plan,
  on a service without a plan (Render's default is paid), and on databases, disks, workers, private services, cron
  jobs, key-value stores, scaling or preview environments.

## 2. Production checks (read-only)

Never create tables, sessions or any other data in production to test it: the event log is append-only. These
checks only read. Last run 2026-12-09: **all pass**.

| # | Check | How | Result |
|---|---|---|---|
| 1 | Health | `curl -i https://vegas-server-taaa.onrender.com/api/health`, and `curl -I` (HEAD) | 200, `{"ok":true,"engineVersion":"0.4.0","protocolVersion":1,"accounts":true}`; HEAD: 200, the same headers, no body (from PR #16; it answered 404 before) |
| 2 | Security headers | `curl -I https://vegas-web-pi.vercel.app/` | CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`, COOP, Permissions-Policy all present |
| 3 | CSP `connect-src` | The header allows `*.onrender.com` and `*.supabase.co`; the page's meta policy narrows it to `https://vegas-server-taaa.onrender.com`, `wss://vegas-server-taaa.onrender.com` and the one Supabase project, and browsers enforce both | In Chrome, `fetch` to another `*.onrender.com` app and to another Supabase project were both blocked as CSP violations; the real server answered |
| 4 | CORS, allowed origin | `curl -X OPTIONS …/api/v1/me/ledger -H "Origin: https://vegas-web-pi.vercel.app" -H "Access-Control-Request-Method: GET"` | 204 with `access-control-allow-origin` set to that origin |
| 5 | CORS, any other origin | The same with `Origin: https://evil.example.com`, and with a Vercel preview-style origin | 403, no CORS headers; a POST preflight answers `FORBIDDEN_ORIGIN` |
| 6 | WebSocket from another origin | `curl --http1.1 …/ws -H "Connection: Upgrade" -H "Upgrade: websocket" -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: …" -H "Origin: https://evil.example.com"` | 403 Forbidden (the allowed origin gets 101) |
| 7 | Landing page and sign-in dialog | Chrome (desktop 1440×900 and phone 390×844) opens the landing page and the Sign in dialog, recording console messages and CSP violations | No console errors, no failed requests, no CSP violations |

Note on check 6: a socket with no `Origin` header is accepted. Browsers always send one, so cross-site hijacking
is still refused; a non-browser client can set any header it likes anyway.

## 3. Bandwidth (measured 2026-12-09)

Render's free plan includes **5 GB of outbound bandwidth a month** for the workspace. Without a payment method on
file, going over suspends free services until the next month.

**How it was measured:** `pnpm --filter @vegas/server exec tsx test/bandwidth.measure.ts`. A 9-player NLH 1/2
table plays 60 hands (about an hour of play) over real HTTP and WebSocket against the local in-memory server. The
players act at random, loose and passive: 1,118 actions, 31 showdowns. The script counts every byte the server
writes to each socket, WebSocket framing included. TLS adds about 1% more (some 22 bytes on each of about 1,400
messages).

| What | Server outbound |
|---|---|
| Per player, joining (first snapshot to seated) | about 98 KiB |
| Per player, per hand | about 116 KiB |
| **Per player-hour** (60 hands, plus a 2-byte ping every 30 s) | **about 6.8 MiB** |
| A full 9-player table, per hour | about 61 MiB |
| Landing-page visit | 291 bytes (one `/api/health`); the page itself (about 345 KiB on a first visit, cached afterwards) comes from Vercel, not Render |

**What fits in 5 GB a month:** about **750 player-hours**. That's about 80 hours of a full 9-player table, or
about 27 three-hour, 9-player sessions a month (6 or 7 a week). A weekly home game uses a small part of it.

Almost all of it is table snapshots: 1,205 of the host's 1,439 messages. Each is the whole table as that player
sees it, about 5 KiB for 9 players (the largest 15 KiB), sent to every player after every action.

### Proposal: WebSocket compression (permessage-deflate)

| | Per player-hour | Player-hours in 5 GB |
|---|---|---|
| Today, uncompressed | 6.8 MiB | about 750 |
| Compressed, each message on its own (no context takeover) | 1.7 MiB (−76%) | about 3,000 |
| Compressed, one stream per connection (context takeover) | 0.22 MiB (−97%) | about 23,000 |

- **Cost:** one option in the server's `WebSocketServer` (the `ws` library supports it; every browser negotiates
  it), with no client change and no new dependency. It costs some CPU and about 50–300 KiB of memory per
  connection, depending on settings: small for a few tables on the free instance's 512 MB.
- **The catch (security):** compression makes a message's size depend on its content. A snapshot carries your hole
  cards, plus text other players chose (nicknames, and chat if it shares the stream). In theory, someone who can
  see the encrypted traffic of your connection *and* inject chosen text into it could learn something from the
  sizes (the CRIME/BREACH family). Context takeover makes that easier, because earlier messages become the
  dictionary.
- **Decision (owner, 2026-12-09): A**, on without context takeover, in its own PR (#17).
- **Recommendation:** turn it on **without context takeover** (`serverNoContextTakeover` and
  `clientNoContextTakeover`) and only for messages over 1 KiB. That keeps 76% of the saving (about 4× the
  capacity) and makes size guessing across messages impossible. Within one snapshot the only chosen text is the
  nicknames, which can't be changed during a hand. It touches `docs/security.md` (hidden information), so it waits
  for the owner's decision. At today's usage it isn't urgent.

## 4. After launch (the owner's routine)

### Once

1. **UptimeRobot** (free account at uptimerobot.com) → **Add New Monitor**, twice:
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
2. **Supabase:** Authentication → Sign In / Providers → Email → **Minimum password length** = 10 (the same as Change
   password asks; `docs/accounts.md` §3).
3. If not done yet: the smoke test in `docs/deployment.md` §5 E (two devices, a redeploy mid-hand).

### Every month (about 5 minutes)

1. **Render** → **Billing**:
   - The current bill is **$0**, with no paid service, disk or database listed.
   - **Outbound bandwidth** is under 5 GB, with room for the rest of the month (§3: about 6.8 MiB per player-hour).
   - **Free instance hours** are under 750.
2. **Render** → `vegas-server`: the plan still shows **Free**, and the last deploys succeeded.
3. **Supabase** → Project → **Usage**: database size under 500 MB and egress under 5 GB. Free projects are paused
   after a week of inactivity. Games and the twice-weekly backup connect to it; if the dashboard ever shows it
   paused, press **Restore**.
4. **UptimeRobot:** no unexplained downtime. Each deploy restarts the server and can show a short blip.
5. **GitHub** → Actions: the twice-weekly backups ran (`docs/persistence-audit.md`).
EOF
