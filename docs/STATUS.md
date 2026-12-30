# Status: the maintainers' development log

> **This is the maintainers' development log**, kept for the owner and for AI sessions resuming without chat history:
> how we work, every merged pull request, the owner's chores. For the project's public status, see the README's
> "Status" section; to contribute, see `CONTRIBUTING.md`.

Where Vegas stands, for the owner or a fresh session resuming without chat history. Updated after every PR.
**Last updated:** 2026-12-30: a batch of pre-launch hardening fixes is merged and live (#93 to #98); next, the owner turns on the Supabase Auth settings for the new change-password flow (`docs/accounts.md`).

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
- **Merge commits hold conflict resolution only (owner, 2026-12-16).** When `main` is merged into a branch, never put
  another change inside the merge commit; any other change goes in its own, clearly named commit.
- **After any merge to `main`, check CI on every open PR** and tell the owner about any red one in the next message
  (owner, 2026-12-16).
- **Don't merge to `main` while a game is likely on, e.g. evenings (owner, 2026-12-16):** Render deploys server changes
  on merge, which restarts the server, cancels the hand in play and, with `FAIRNESS=on`, marks the next hand's check
  "restarted". Docs-only and web-only merges don't restart it. Details: `docs/deploy-checklist.md` §1.
- **Flaky tests** are fixed at the cause, never with retries.
- **PRs:** few, with short descriptions.
- **CI runs** on pull requests and on pushes to `main` only (owner, 2026-12-09).
- **Branch protection:** a ruleset on `main` requires "lint · typecheck · test" and "end-to-end (Playwright,
  Chrome)" to pass. GitHub enforces it once GitHub Pro is active (Student Developer Pack); until then, Claude still
  merges only when both are green.
- **Cost: ₹0 (owner, 2026-12-12).** No domain purchase and no paid services or dependencies; a new service needs a
  free tier without a payment card; no card on any other account (Render already has one, so its bandwidth is
  guarded by the monthly check). `CLAUDE.md`; limits in `docs/deploy-checklist.md` §5.
- **The repository is public (2026-12-13), so GitHub Actions is free** for it. Before that the private repository ran
  out of Actions minutes: PR #22 (2026-12-11) was verified on a locally run CI instead (every CI job in a Linux
  container, at commit `360bade`), and the owner merged it with a temporary ruleset bypass.
- **Commands:** `pnpm check` (lint, typecheck, tests) and `pnpm e2e`.
- **Visual snapshot baselines are generated only on Linux CI:**
  1. run the workflow by hand on the branch: `gh workflow run CI --ref <branch>` (or Actions → CI → Run workflow);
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
- **PR #19 (owner's answers, 2026-12-09):**
  - L4 Payments with nothing left to record: Close, alone, spans the phone sheet's footer (`components/sheet.md`).
  - The landing intro says what's true: "Play money, real friends. Create a table, send the link, deal. No
    download. Friends join with just a link." (Hosting needs an account; joining doesn't.)
- **The same words on both layouts (PR #15):** Edit buy-in, Shuffle seats, Run it twice / Run it once, Show both,
  ½ pot / ¾ pot, and H6 cards "A♥". The rule and its exceptions are in `docs/design-system/foundations.md` §8.

- **Audit fixes, group 1 (PR #20):** both audit reports are committed in `docs/audits/`, each with a status per
  finding.
  - SEC-01: private cards go to the participant dealt into the hand, never by seat number
    (`apps/server/test/secrecy.test.ts`).
  - QA-01 and QA-13: a hand that could qualify for the bad beat jackpot is always shown, so the jackpot no longer
    depends on showdown order. Engine 0.4.1. Every order is tested, plus a property test against an order-free
    oracle (`packages/engine/test/showdown-order.test.ts`). The high hand and the 7-2 bounty were checked the same
    way; they were already order-free.

- **Audit fixes, group 5 (PR #21):** SEC-03. Production runs the compression build but Render's edge doesn't
  negotiate WebSocket compression, so the budget is about 750 player-hours a month (`docs/deploy-checklist.md` §3).
  The server logs once per start whether the offer reached it. A workaround needs the owner's decision.

- **Audit fixes, group 2 (PR #24, merged 2026-12-10):** SEC-02, SEC-05, SEC-06, SEC-08, SEC-09 and SEC-11: abuse
  limits, names, spectator chat (seated only unless the host allows it), "New invite link", removal as a ban that also
  replaces the link. Production has `CLIENT_IP_HEADER=cf-connecting-ip`, set by the owner in the Render dashboard.
  The per-address socket cap is 40 since 2026-12-10 (owner: a home game on one Wi-Fi shares an address).
  - Follow-up (2026-12-16): the header log line covers only requests through Render's public edge, once for HTTP and
    once for WebSocket; per-IP limits fall back to `true-client-ip`, never to `X-Forwarded-For`; Render's port check
    no longer triggers the server handover during a deploy.
- **Audit fixes, group 4 (PR #25, merged 2026-12-10):** QA-02, QA-03, QA-04, QA-06: guest seats survive new tabs and
  reopened links (localStorage, cleared at session end), "Disconnected" for dropped players, reconnecting within 3 s,
  and Make host with a 5-minute hand-over.
- **Audit fixes, group 6 (PR #26, merged 2026-12-10):** the remaining Lows. Focus return (QA-05), restart wording
  (QA-07), high hand from a full house (QA-08), contrast tokens (QA-09; folded seats and paid rows stay dimmed, owner
  2026-12-10), rebuy count (QA-10), docs (QA-11, SEC-10), the WebKit cause and a WebKit smoke job on PRs (QA-14), no
  fixed sleeps (QA-15), sign-out of other devices tested (QA-16), idle sessions end after 2 hours (SEC-12), an axe-core
  scan (TD-028).
- **Audit fixes, group 3 (PR #22, merged 2026-12-10 after the owner's migration review):** SEC-04 and SEC-07.
  - `20261211120000_vegas_bigint_chips.sql`: chip columns to `bigint`.
  - `20261211130000_vegas_hosts.sql`: the hosting allowlist; the owner adds hosts with SQL (`docs/accounts.md` §3).
  - Chip maximums (owner, 2026-12-09): blinds 100,000; a buy-in or rebuy 10,000,000; a stack 100,000,000; one
    player's buy-ins in a session 1,000,000,000.
  - A write the database refuses for good is stored row by row, skipping only the bad row, with a log line; a deleted
    user's seat is stored as a guest's.
- **QA-12, touch targets (PR #28, merged 2026-12-10; frames approved by the owner):** every console target stays at
  least 44 pt on short and narrow phones (WebKit test at 390×664, 375×600, 360×640). On a short screen the gap under
  the console shrinks first, then the console compresses (smaller hero cards; no target shrinks), then the table;
  narrow phones reflow the console to the width. Flights to and from you land on your cards. Bet-size presets are
  44 pt tall at full size. Table at 375×600: 0.57 (seat names about 7.4 pt). The owner keeps the targets at 44 pt
  for now; bigger targets (letting the console shrink on small phones) only if pilot players find names too small.

- **Phase P5, open sign-up (PR #32, merged by the owner and live 2026-12-17):**
  - Sign up with an email and a 6-digit code, then a password (A7–A9); Forgot password (A10); "Set a password" for a
    sign-up that never finished (A11); Turnstile on sign-up, reset and every password sign-in, A6 included; the
    welcome toast; Privacy notice and Terms (`/privacy`, `/terms`, linked from A7 and the landing footer).
  - Server: `vegas.host_status` decides who hosts (verified email, not revoked; SEC-07 stays true); 2 open tables per
    account (override in `vegas.hosts.max_open_tables`), 10 new a day, 20 open in all (D5); the bandwidth guard
    (warning at 3 GB, new tables refused at 4 GB per Render billing period, `/api/health` shows it).
  - Migration `20261212120000_vegas_open_hosting.sql` applied; the read-only count check returned what's expected:
    12 tables, 12 with RLS, 29 policies, 10 triggers, 5 functions (`docs/deploy-checklist.md` §2.1).
  - The owner's settings (`docs/accounts.md` §6 and §7) are done: Gmail SMTP, the three code templates, Confirm email,
    6-digit codes for 600 s, minimum password 10 (closes SEC-13), the rate limits, CAPTCHA, sign-up on, and this
    month's bandwidth so far (0.078 GB since 2026-12-01).
  - Tested by the owner on the live site: sign-in with CAPTCHA, Forgot password (the code arrived within seconds) and
    a full new sign-up, then hosting a table with that account. Before the merge: server and Postgres tests, `e2e/signup.spec.ts` (CI), and the whole journey
    against the local Supabase stack (`e2e/signup.local.ts`).
- **The bandwidth guard counts the server's own traffic (2026-12-17, owner):** an estimate of its database queries, which
  Render bills too; limits unchanged (3 GB and 4 GB). With no table open the write lease is renewed every 10 s instead
  of 2 (0.29 → 0.09 GB a month), and a deploy's handover is heard at once through a Postgres notification
  (`docs/deployment.md` §3, figures in `docs/deploy-checklist.md` §3).
- **Pilot feedback, batch 1 (PR #51, merged and live 2026-12-17; P1–P8 approved):**
  - Nothing covers a shown card, and every bet is clearly nearest its own seat: `e2e/card-layout.spec.ts` measures every
    game, table size (2 to 9) and five screen sizes, plus a live hand.
  - Shown cards about twice as large on phones (four cards two by two), 1.6 to 1.9 times on desktop.
  - Three Pineapple cards leave the stack and hand label in view; the phone header stays on one line.
  - Hand names in short ("Pair of A", "Two Pair (A, 8)"; foundations §8.3); screen readers keep the full words.
  - "Larger cards" removed from Preferences: it never did anything, and no larger step fits a full table.

- **Code audit, list A (2026-12-17 audit, fixed 2026-12-18; owner's brief of 2026-12-18):** report and status per
  finding in `docs/audits/code-audit-2026-12-17.md`; every feature with its tests in `docs/feature-inventory.md`,
  checked again after the merges.
  - #54 entry documents (CONTRIBUTING rewritten, Code of Conduct, README status and layout, `.editorconfig`); #55 docs
    that contradicted the code, plus a test that no card, seed or token reaches the logs; #56 and #57 unused web code
    and wrong comments; #58 BUG-1 (a retired server dealt hands: every table timer is now tracked and cleared);
    #59 `pnpm check:fast` and the storage tests explained.
  - Coverage (all packages, unit and server tests with Postgres): statements 60.26% → 60.35%, branches
    48.49% → 48.53%. The web folder's statements fell 0.02 points: three deleted dead constants were counted as
    covered because their files load. The engine's branch count moves by one between identical runs: an unseeded
    property test in `evaluator.test.ts`.
  - After each server merge (#57, #58, #59) production answered `/api/health` and a WebSocket `PING`.
  - Owner's answers (2026-12-18): #60 approved and merged (DEAD-6); labels `adr`, `open-question`, `engine`,
    `server`, `web`, `protocol` and seven "good first issue" issues created (#62–#68); #69 fixes the seed-message race
    in `fairness-seeds.test.ts` and seeds the random hands in `evaluator.test.ts` (both approved as test changes).
  - The Render health-check exclusion (approved 2026-12-17) went in with #72.
- **Pilot feedback, batch 2 (merged 2026-12-21):** the owner's answers: 10 and own bet approved, bets option B, last action at
  the seat, the timings, a host pace setting, "Reveal all-in" on by default, design direction 1 (Table light), the final look.
  1. #71 "10" instead of "T", your own bet on the table.
  2. #72 pacing from the server (game-rules §10.4, foundations §6.1), engine 0.5.0; fixes the winner named before the last
     cards and the clock that ran during the deal; leaves Render's health checks out of the bandwidth count.
  3. #73 the Pace setting; hands turn up at an all-in by default on new tables.
  4. #74 bets as a chip stack with large digits; the last action at each seat.
  5. #75 Table light: tokens, then components; `contrast.spec.ts` measures the text contrast in all four themes.
  6. README pictures and the social preview image in the new look.
  - After each of the three server restarts, health, the live connection and the landing page (desktop and phone) were
    checked in production. The owner's real game on 2026-12-21 played this version; its
    feedback is batch 3.
  - Pacing costs bandwidth: 0.76 MiB per player-hour instead of 0.51 (`docs/deploy-checklist.md` §3).

- **Pilot feedback, batch 3 (merged 2026-12-21; the owner's real game on batch 2 found these):**
  1. #77 the action announcement moves into the header (it covered the top seats on phones); seat pills and the
     dealer button no longer cover avatars, names or stacks. `e2e/card-layout.spec.ts` checks every overlay at every
     seat, table size and screen size. Web only.
  2. #78 run it twice is never offered on two boards (Double Board Omaha, and double-board bomb pots in any game); the
     7-2 bounty only in No-Limit Hold'em (Pineapple lost it). The server refuses them, a change of game turns them off,
     saved tables come back without them; settings and Create table show only the rules each game plays.
     `apps/server/test/house-rules.test.ts`. **Server**: restarted 2026-12-21 at 13:23 IST; the site, health (engine 0.5.0) and a WebSocket checked after.
  3. #79 Double Board evaluation checked against the standard rule (engine tests; no engine change); the result says
     "Each board uses its own best two of your four hole cards." On short phones (console squeezed) the sentence is
     left out (owner's choice). Web only.

## In progress
- **Pre-launch hardening (owner's brief, 2026-12-22):** a series of small, behaviour-preserving PRs, each with tests
  first, merged in the daytime with no game on and announced before any server merge.
  - #81 (merged, live 2026-12-22): validate text encoding at every text input — names, table names, chat, reasons —
    and make restart recovery tolerant of an out-of-sequence stored row (log it, keep the rest of the table). `packages/protocol`
    validation + `apps/server` `eventlog`/`registry`.
  - #82 (merged, live 2026-12-22): handle malformed HTTP requests and WebSocket upgrades per connection, with
    process-level handlers for otherwise-unhandled errors. `apps/server`.
  - #93–#98 (merged, live 2026-12-30; owner confirmed no game on, evening IST): a batch of behaviour-preserving
    fixes, each failing-test-first, pushed and merged one by one with both required checks green.
    - #93: a host (or co-host) cannot end another player's hand. A removed or marked-away player keeps their seat,
      cards and normal timer and may act and reconnect until the hand ends; only then are they removed (cashed out,
      tab disconnected) or sat out. The pending removal survives a server restart. `apps/server`; PRD HOST-006.
    - #94: a player's own hand label and best five are sent at a fixed width, resent only when the public hand state
      changes, and never compressed — so message sizes never reveal a hand. A Pineapple discard refreshes the
      player's own label at once (the whole table discards, so it leaks nothing). +1.0% bandwidth per player-hour.
      `apps/server` + `apps/web` + `packages/protocol`; security.md §3.4.
    - #95: a bomb pot never freezes the table; a scheduled (every-N) or requested bomb that cannot run this hand is
      held over to the next, not skipped. `apps/server`; game-rules.md.
    - #96: a CI guard so dependency install-time scripts can never run where secrets are present — no package
      lifecycle scripts, no `.pnpmfile.cjs`, no broad `allowBuilds`. `tests/install-scripts.test.ts`; security.md §8.
    - #97: once database writes have been failing for 30 s, no new hand is dealt until they recover; the current hand
      still finishes and dealing resumes on its own. `apps/server`; security.md §3.4.
    - #98: the change-password flow supports Supabase "Secure password change" (emailed code) and "Require current
      password", with Forgot password still working without one. `apps/web`; accounts.md. **Owner action:** turn on
      the matching Auth settings and the reauthentication email template (see `docs/accounts.md`).
  - Owner stop-switch and close-a-table (local, this branch): an owner control read from the database on the server's
    periodic poll — pause new tables while open games keep playing, and end a chosen table — both set from SQL, no
    admin route; last known state kept if the read fails. Migration `20261222120000_vegas_server_controls`
    (owner review). **Server change.**
  - Next, after the owner approves the per-limit budgets: restore from snapshot; idle-table close; and the metering
    and limits for the remaining paths.

- **Code audit, list B** (`docs/audits/code-audit-2026-12-17.md`): not started; the owner picks what comes next.
  Unseeded randomness remains in `apps/server/test/fairness.test.ts`, `settlement.test.ts` and
  `apps/web/test/fairness.test.ts` (changing them needs the owner's approval).
- **Fixing both audits (2026-12-09 brief):** all six groups are merged (PRs #20–#22, #24–#26; QA-12 in #28), and
  SEC-13 closed with P5's settings (2026-12-17). The status of each finding is in the audit reports (`docs/audits/`).
- **Owner-away session (2026-12-14; brief: tasks 1–6):**
  - Merged: #33 README for visitors, SECURITY for the live pilot, LICENSE holder Arjav Jain; #34 `ops/vegas-backup/`
    (files and `SETUP.md` for a private backup repository); #36 minimatch 11.0.10 (Dependabot alert 1; CodeQL alert
    1 dismissed as a false positive); #37 CI bundle budget (initial JS 200 KiB gzip); #38 verifiable shuffle, server
    and verifiers, behind `FAIRNESS=on` (off); #39 contrast in four themes and engine robustness tests.
  - #32 (P5) merged 2026-12-17. Open, not to merge yet: #35 draft (removes `backup.yml` after the owner's first run
    in `vegas-backup`).
  - Capacity: `docs/capacity-render-free.md` (25 full tables fit 0.1 CPU; p99 about 1 s; bandwidth is the limit).
  - The review pack was answered on 2026-12-15. Waiting for the owner: the `vegas-backup` setup.
- **Owner's order of work (2026-12-15; V1–V9 approved, D1–D9 answered):**
  1. **Shuffle screens (#41, merged):** V4–V9 wired behind `FAIRNESS`, D4 labels above values, the owner's reveal
     wording; baselines from CI.
  2. **Snapshot deltas, D6 (#42, merged):** production bandwidth 6.95 → 1.16 MiB per player-hour.
  3. **Our own compression, D7 (#43, merged):** big messages without cards are deflated one by one (`security.md` §3.4);
     0.51 MiB per player-hour, about 10,000 player-hours in the free 5 GB; CPU at 25 tables 0.062 of 0.1.
  4. **Players' browser seeds, shuffle phase 2 (#45, merged 2026-12-16):** design in `docs/verifiable-shuffle.md` §7 (disconnects and
     missing seeds), built behind `FAIRNESS`. The owner's answers (2026-12-16) are built: a hand with a missing seed
     or a restarted shuffle gets its own verdict, stronger when the player's own seed wasn't used; two tabs share one
     seed; no 3-hand notice. Frames approved (B1.1–B1.6).
  - README screenshots and the social preview image (#44, merged 2026-12-16; V1–V3). The owner uploads
    `docs/images/social-preview.png` in GitHub → Settings → General → Social preview.
  - Still open: #35 (draft).
  - **D5 (20 open tables)**, the default of `MAX_OPEN_TABLES`, is in production since #32 (2026-12-17).
  - D3: done, the owner turned `FAIRNESS=on` in Render; D8 later; D9 the owner turns on push protection.
- **Merged branches deleted (2026-12-14):** only `main` and open PR branches remain; the tag `archive/old-plan-v0.1`
  stays.

## Blocked
- Nothing is blocked on code. The owner's steps (not blocking):
  - set up `vegas-backup` (`ops/vegas-backup/SETUP.md`); after its first green run, merge #35;
  - the monthly routine (`docs/deploy-checklist.md` §4), now also Render's bandwidth against `/api/health` and deleting
    sign-ups that never entered their code;
  - upload the new `docs/images/social-preview.png` (GitHub → Settings → General → Social preview; changed 2026-12-21) and
    turn on push protection (D9).

## Next step
1. The owner turns on the Supabase Auth settings for the new change-password flow (#98): "Secure password change"
   and, after testing that Forgot password still works, "Require current password", plus the reauthentication email
   template — the exact switches, token and timing are in `docs/accounts.md`.
2. The next batch of pilot feedback from the owner.
3. Then, by `docs/mvp-plan.md`, the next phase the owner picks.

## Later (planned, not started)
- **Lazy-load GSAP** (owner's D8, 2026-12-15: later).
