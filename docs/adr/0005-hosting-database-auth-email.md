# ADR 0005: Hosting, database, authentication and email for the pilot

- Status: Accepted (owner, 2026-12-06)
- Date: 2026-12-06
- Decision IDs: TD-005, TD-006, TD-007, TD-011, TD-012, TD-014, TD-022, TD-023, TD-024
- Related: OQ-1, OQ-2, OQ-3, OQ-4, OQ-5, OQ-7 (resolved as RQ-82 to RQ-86; RQ-87 and RQ-88 record the restart and settlement rules); `docs/persistence-audit.md`; INV-2, INV-4, INV-7, INV-12, INV-13; LEDG-005

## Context
Vegas runs entirely in one Node process with in-memory storage (ADR 0002). Players lose every table, ledger and
seat link when the server restarts. The pilot needs permanent history and ledgers, accounts, and a public
deployment, on free tiers.

## Options
1. Vercel (web) + Render free web service (game server, Singapore) + Supabase free (Postgres + Auth) + Resend
   later as Supabase's custom SMTP.
   Pros: free; Vercel serves the static app with no cold start; Render runs a long-lived Node process with
   WebSockets; Supabase gives Postgres and Auth together. Cons: Render sleeps after 15 idle minutes (about a minute
   to wake) and restarts on every redeploy; 512 MB / 0.1 CPU; Supabase pauses after 7 idle days and has no backups;
   three vendors; cross-origin between the app and the game server.
2. A single VM or container host running web and server, with self-hosted Postgres.
   Pros: one origin, no sleep. Cons: not free, ops burden, backups on us.
3. Serverless functions with a managed realtime service.
   Pros: scales to zero. Cons: stateful tables fit poorly (TD-011).

## Decision
Option 1 (owner's decision, 2026-12-06; details in `docs/persistence-audit.md` §4). Specifics:
- Web: Vercel, static build; `VITE_SERVER_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` only.
- Game server: Render free web service, region Singapore; in-process live state with between-hands snapshots
  (TD-006); restart recovery voids unfinished hands; graceful SIGTERM flush.
- Database: Supabase Postgres, project "Vegas", region Singapore (ap-southeast-1), next to the game server. The
  project is linked to this repository and applies `supabase/migrations/` on push to `main`, so database changes
  merge only after the owner's review. The Data API is disabled; the game server connects directly (Supavisor
  session pooler) as its own `vegas_server` role. Private `vegas` schema, RLS on every table, append-only `events`
  table (TD-005, TD-007); restricted payloads (hole cards, discards) encrypted in the server with AES-256-GCM
  (TD-014). The deck is never stored: a hand in progress at a restart is voided (`HAND_VOIDED`). Chip-moving
  events are stored before the server announces them; in-hand events are queued.
- Auth: Supabase Auth, email + password for the pilot with confirmation off and public sign-ups closed; the owner
  creates the pilot accounts in the dashboard (that is the allowlist, security.md §4.2) and resets passwords there
  until Resend is set up (TD-012, OQ-1, OQ-7). supabase-js is used in the web app only, for sign-in. The game server
  verifies the access token from `HELLO` against the project's JWKS. Only signed-in accounts can create tables;
  guests still join by invite (OQ-2).
- Email: Resend as Supabase's custom SMTP, later; then email confirmation, password reset and optionally magic
  links.
- Secrets: database credentials, the event key and (only if needed) the service role key live in Render's
  environment only; nothing secret is `VITE_`-prefixed or committed; `.env.example` lists names only. The event key
  is also backed up by the owner outside the repository (a password manager): losing it makes the encrypted card
  data in the history unreadable.
- Backups: a GitHub Actions job, twice a week (Mondays and Thursdays), dumps the `vegas` schema with `pg_dump`, encrypts it with `age` to the
  owner's public key on the runner, and keeps it as a workflow artifact of this private repository for 90 days
  (never committed). Only the owner's private key can decrypt it. The job's query also keeps the project from
  pausing after 7 idle days.
- Web previews: Vercel preview deployments never reach the production server (its allowed origins list only the
  production origin).

## Amendment 2026-12-12: open sign-up (P5)

Accepted by the owner, 2026-12-12, under the ₹0 rule (`CLAUDE.md`):
- **Sign-up:** anyone can create an account with an email address. Supabase sends a 6-digit code (OTP, valid 10
  minutes, resend after 60 s); after the code, the person sets a password of at least 10 characters. Forgot password
  uses the same code flow. Codes, not links, so the flow stays in the same tab on iPhones.
- **Email:** Supabase Auth's custom SMTP with a dedicated Gmail account and a Google App Password (`smtp.gmail.com`,
  465), sender name "Vegas", at most 20 emails an hour. No domain, so no Resend.
- **CAPTCHA:** Cloudflare Turnstile through Supabase Auth's built-in support (TD-029).
- **Hosting:** verified accounts host automatically, within per-account limits and a global cap on open tables; the
  owner revokes through `vegas.hosts`. The server checks verification in the database, so nothing depends only on
  dashboard switches (SEC-07).
- **Pages:** a privacy page and a short terms page ship with P5.

## Consequences
- Cold starts: a "waking up the server" screen; a client heartbeat keeps the server awake during a session.
- Restarts: tables survive between hands; a hand in progress at a restart is voided and stacks restored, recorded
  as `HAND_VOIDED`. Render overlaps the old and new server on each deploy, so a database lease keeps one writer
  and the new server takes over only once the old one has stored everything (P2, `docs/deployment.md`).
- Data at rest in Supabase: public events plain, private ones encrypted; the free tier has no backups, so the
  twice-weekly encrypted dump above.
- Supabase pause after 7 idle days: the twice-weekly backup job keeps it awake; if it pauses anyway, the server keeps live
  tables in memory and retries, and the owner resumes the project.
- Cross-origin: CORS allowlist for the API and an Origin check on the WebSocket; HTTP-only guest cookies need a
  custom domain later (security.md §4.3 deviation stays until then).
- Vendor terms: each free tier can change; the storage interfaces (EventLog, registry, snapshot store) keep a move
  to another Postgres host a configuration change.
- Play money only (INV-12): every stored amount is chips.

## Invariant check
- [x] INV-1…INV-13 unaffected or strengthened: INV-4 enforced by grants and a trigger; INV-2 by encryption at rest
  and no restricted data in the Data API; INV-7 unchanged (accounts add identity, not access); INV-13 by the outbox.
