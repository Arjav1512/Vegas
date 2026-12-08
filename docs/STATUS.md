# Status

Where Vegas stands, for the owner or a fresh session resuming without chat history. Updated after every PR.
**Last updated:** 2026-12-09, with PR #18 (WebSocket compression).

## How we work
The owner's working agreement (2026-12-08):
- **Claude works autonomously** and stops only for:
  - database migrations (the owner reviews each one before merge);
  - visual changes (the owner approves frames before snapshots are updated);
  - anything needing a dashboard, account, secret or payment;
  - genuine product decisions.
- **Visual approvals** come as one review pack: a contact sheet or HTML page with numbered decisions.
- **Claude may merge its own PR** (merge commit, never squash) when CI is green, there's no migration, and there's no
  unapproved visual change.
- **Flaky tests** are fixed at the cause, never with retries.
- **PRs:** few, with short descriptions.
- **Branch protection:** a ruleset on `main` requires "lint · typecheck · test" and "end-to-end (Playwright,
  Chrome)" to pass. GitHub enforces it once GitHub Pro is active (Student Developer Pack); until then, Claude still
  merges only when both are green.
- **Commands:** `pnpm check` (lint, typecheck, tests) and `pnpm e2e`.
- **Visual snapshot baselines are generated only on Linux CI:**
  1. push a commit whose message contains `[visual-baselines]`;
  2. download the `visual-baselines` artifact;
  3. commit only the snapshots that really changed.

  E1 Landing phone, S7 Paused phone and P13 Add chips phone differ byte-wise between runs: that's rendering noise, so
  don't commit them.

## Done
- **Phase P1 (persistence):** Supabase Postgres, an append-only event log, encrypted private card data, restart
  recovery, twice-weekly encrypted backups. PR #6–#8.
- **Phase P2 (deployment readiness):** config validation, CORS and Origin checks, the waking screen, `render.yaml`,
  `vercel.json`. PR #9–#10.
- **Live (2026-12-09):** web https://vegas-web-pi.vercel.app, server https://vegas-server-taaa.onrender.com (Render
  free, Singapore), Postgres and Auth on Supabase. The read-only production checks all pass
  (`docs/deploy-checklist.md` §2).
- **Phase P3 (accounts):** Supabase Auth email and password with sign-up closed, the hosting rule, guest-to-account
  linking, A1–A5 screens. PR #11. Tested by the owner against the real project.
- **Phase P4 (lifetime ledger and settlements):** the fixed settle-up list, partial payments, reversals, the 30-day
  results window, `/ledger` (L1–L5). PR #12.
  - Follow-ups (PR #13): the payment-race tests; the motion test's flakiness fixed at its cause; a READ COMMITTED
    guard migration `20261210120000`.
  - All six migrations are applied on Supabase, and the owner's check passed (2026-12-08). Details:
    `docs/ledger.md`.
- **Text checks (PR #14):** `apps/web/e2e/labels.spec.ts` pins the key labels on every snapshot screen; L1–L5 got
  visual snapshots.
- **Launch (PR #16, 2026-12-09):** the read-only production checks pass, and `HEAD /api/health` answers 200 for
  UptimeRobot. Also in #16:
  - a fix for phone tables, which showed no header (no Menu);
  - the ledger walkthrough as a permanent e2e test;
  - Change password (A6), which signs out other devices;
  - the bandwidth measurement and the Render billing guard;
  - `docs/deploy-checklist.md`.
- **WebSocket compression (PR #18):** permessage-deflate without context takeover (`docs/security.md` §3.4). About
  1.7 MiB per player-hour, so about 3,000 player-hours in Render's free 5 GB. The test helper `sync()` now waits for
  the snapshot the server actually broadcast, and the server sends the ledger before the snapshot. That fixed
  flaky server tests at their cause, one of which already failed on `main` (1 run in 15).
- **Honest fairness wording (PR #17):** nothing promises shuffle verification:
  - the landing says "Secure shuffle";
  - the menu says "Verify shuffle · Coming later";
  - the hand log has no per-hand note;
  - the results page says the hands were shuffled by the server's secure random generator;
  - the README is updated;
  - the time bank is a documented exception (foundations §8.2).
- **The same words on both layouts (PR #15):** Edit buy-in, Shuffle seats, Run it twice / Run it once, Show both,
  ½ pot / ¾ pot, and H6 cards "A♥". The rule and its exceptions are in `docs/design-system/foundations.md` §8.

## In progress
- Nothing open. Two questions for the owner:
  - **L4 Payments on phones** shows a lone Close in the left column when there's nothing to record. Should it span
    the footer like A6's Done (`components/sheet.md`)?
  - **The landing lede** says "No download, and no account needed", but hosting needs an account since P3 (only
    guests joining from a link need none). Keep it, or say "no account needed to join"?

## Blocked
- Nothing is blocked on code. The owner's dashboard steps (not blocking), in `docs/deploy-checklist.md` §4:
  - UptimeRobot monitors for `/api/health` and the site;
  - Supabase minimum password length 10;
  - the two-device smoke test, if not done yet;
  - the monthly Render billing check.

## Next step
1. The owner answers the two questions above (L4's lone Close; the landing lede).
2. The owner's dashboard steps, in `docs/deploy-checklist.md` §4:
   - UptimeRobot HTTP(s) monitors (they check with HEAD);
   - Supabase minimum password length 10;
   - the two-device smoke test, if not done yet;
   - the monthly Render check.
3. Then, by `docs/mvp-plan.md`: shuffle verification (Phase 2 tasks 2.6 and 3.5), or the next phase the owner picks.

## Later (planned, not started)
- **Shuffle verification** (Phase 2 tasks 2.6 and 3.5): seed commits and reveals, and the verify page (E8).
- **Phase P5, open sign-up (after the pilot):** Resend email verification on a custom domain, a sign-up screen with a
  CAPTCHA, per-account limits, and a privacy policy. The policy must say that nicknames stay in session results and
  the event log. See `docs/persistence-audit.md` §3.
