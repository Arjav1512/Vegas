# Status

Where Vegas stands, for the owner or a fresh session resuming without chat history. Updated after every PR.
**Last updated:** 2026-12-08, with PR #15.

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
  `vercel.json`. PR #9–#10. Vercel project "vegas-web" is live; Render isn't (see Blocked).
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
- **The same words on both layouts (PR #15):** Edit buy-in, Shuffle seats, Run it twice / Run it once, Show both,
  ½ pot / ¾ pot, and H6 cards "A♥". The rule and its exceptions are in `docs/design-system/foundations.md` §8.

## In progress
- **Honest fairness wording.** Shuffle verification isn't built, but the landing page, the table menu, the hand log,
  the results page and the README promise it.
  - The review pack is open with the owner: options per place, plus the time-bank decision left from PR #15.
  - Waiting for the answers, by number.

## Blocked
- **Render deployment** (P2 setup steps C–F): Render needs card verification, which waits on the owner's bank linking
  their PAN. Once unblocked, apply the Blueprint with `SUPABASE_URL` set as well (`docs/deployment.md`).
- **Owner's hands-on ledger test:** the owner will run it after the fairness PR and report back.

## Next step
1. Apply the owner's answers from the fairness review pack: the wording in the web app, the specs, the README and the
   text checks; the time-bank exception or shortening.
2. Open one PR with the frames already approved, merge it when CI is green, and update this file.

## Later (planned, not started)
- **Shuffle verification** (Phase 2 tasks 2.6 and 3.5): seed commits and reveals, and the verify page (E8).
- **Phase P5, open sign-up (after the pilot):** Resend email verification on a custom domain, a sign-up screen with a
  CAPTCHA, per-account limits, and a privacy policy. The policy must say that nicknames stay in session results and
  the event log. See `docs/persistence-audit.md` §3.
