# Feature inventory

Every user-facing feature, screen, setting, house rule, variant, account flow and API route, with the tests that cover
it. Written on 2026-12-18 at commit `91087e7`, before the clean-up in list A of `docs/audits/code-audit-2026-12-17.md`,
so that the clean-up can be checked against it.

How to read the test column:

- File names without a folder: `*.test.ts` under `apps/server/test/` (server), `apps/web/test/` (web units),
  `packages/engine/test/` (engine), `packages/protocol/test/` (protocol) or `tests/` (repository checks);
  `*.spec.ts` under `apps/web/e2e/` (browser tests, Chrome). Where a name exists in two places, the folder is given.
- `visual: X` means the screen has a visual snapshot `X` (desktop and phone) in `e2e/visual.spec.ts`. Snapshots compare
  on Linux in CI.
- `a11y`, `labels`, `touch-targets`: the screen is in `a11y.spec.ts` (axe and contrast), `labels.spec.ts` (accessible
  names and wording) or `touch-targets.spec.ts` (44 pt targets).
- **Not tested** means no automated test exercises it. Those items are checked by hand after the clean-up.

## 1. Variants

| # | Variant | Tests |
|---|---|---|
| V-1 | No-Limit Hold'em (default) | engine: `betting`, `blinds`, `flow`, `pots`, `properties`; server: `table`, `e2e`; `action-panel.spec` |
| V-2 | Pot-Limit Omaha (4 cards) | engine `variants` (pot limit, two-plus-three), `properties-variants`; server `variants`; `variants.spec`; visual: V1PLOTurn, V1bPLOAllIn, V2PLOShowdown |
| V-3 | Pineapple Hold'em (discard one after preflop, timer discards) | engine `variants`; server `variants`; `variants.spec`; visual: V3PineappleDiscard |
| V-4 | Double Board Omaha | engine `variants`, `deal`; server `variants`; `variants.spec`; web `tableModel`; visual: V4DoubleBoardOmaha |
| V-5 | Choosing the variant at creation and in Game settings (next hand) | server `variants`; `variants.spec`; web `settings` |

## 2. House rules

| # | Rule | Tests |
|---|---|---|
| H-1 | Run it twice (live vote, 10 s, unanimous yes); not in Double Board Omaha (owner, 2026-12-21) | engine `home`, `robustness`; server `rules`, `house-rules`; `rules.spec`; web `tableModel`; visual: H3RunItTwiceVote, H4RunItTwiceResult |
| H-2 | Bomb pots: called by the host, automatic every N hands, amount in BB, double board | engine `home`; server `rules`; `rules.spec`; visual: H7BombPot |
| H-3 | 7-2 bounty (NLHE only, owner 2026-12-21; Pineapple before) | engine `home`, `variants`, `showdown-order`, `robustness`; server `rules`, `variants`, `house-rules`; visual: H8Bounty |
| H-4 | Rabbit hunt | engine `home`; server `rules`; `rules.spec`; visual: H5RabbitHunt |
| H-5 | Show cards after the hand | engine `home`; server `rules`; `rules.spec`; visual: H6ShowCards |
| H-6 | Reveal all hands at all-in | engine `home`; server `rules` |
| H-7 | Deal to away players | server `rules` |
| H-8 | Session bad beat jackpot (drop, cap, qualifier, minimum dealt in, payout, pro rata return) | engine `home`, `showdown-order`; server `rules`; web `tableModel`; visual: H9Jackpot |
| H-9 | High hand of the session (announced from a full house) | engine `home`, `showdown-order`; server `rules`; web `tableModel`; visual: H10HighHand |
| H-10 | Rising blind levels | server `blinds`, `rules`; `phone-header.spec` |
| H-11 | Antes | engine `blinds`, `variants` |
| H-12 | Action timer, time bank and refill; auto-fold, sit out after repeated timeouts | server `table`, `rules`; web `floatcollapse` |
| H-13 | Rebuys / add chips (between hands, queued during a hand, no cap) | server `table`, `ledger`, `rules`; web `addchips`; `seat-approval.spec`; visual: P13AddChips |
| H-14 | Approve added chips | server `ledger`; `seat-approval.spec` |
| H-15 | Own hand strength label (amended INV-8, on by default, host can turn off) | server `seats`; engine `evaluator`, `handText`; web `tableModel`; `labels.spec`; `hand-label-wording` |

## 3. Host settings (Settings window: Game, Players)

Every key of `TableSettings` (`packages/protocol/src/index.ts`). Type and range checks: protocol `validation`. Who may
change what and when (next hand or at once): server `rules`; web `settings`; `rules.spec`; visual: P2SettingsGame,
P3SettingsPlayers.

| # | Setting | Behaviour tests |
|---|---|---|
| S-1 | `variant`, `smallBlind`, `bigBlind`, `ante`, `minBuyIn` | server `rules`, `table`, `variants`, `chip-limits`; web `validate` |
| S-2 | `actionTimeoutSec`, `timeBankSec`, `timeBankRefillHands` | server `table`, `rules` |
| S-3 | `autoApprove` | server `seats` |
| S-4 | `showHandStrength` | server `seats` |
| S-5 | `chatEnabled`, `guestChat`, `spectatorChat` | server `manage` |
| S-6 | `liveLog` | server `manage`, `livelog`; `manage.spec` |
| S-7 | `allowRebuys`, `approveAddedChips` | server `rules`, `ledger`; `seat-approval.spec` |
| S-8 | `dealToAway`, `runItTwice`, `rabbitHunt`, `showCards`, `revealAllIn`, `bounty72` | server `rules` |
| S-9 | `bombPotEvery`, `bombPotBB`, `bombPotDoubleBoard` | server `rules` |
| S-10 | `jackpot`, `jackpotDropBB`, `jackpotCapBB`, `badBeatQualifier`, `jackpotMinDealtIn` | server `rules` (defaults); engine `home`. `jackpotMinDealtIn` changed by a player: **not tested** at server level |
| S-11 | `highHand` | server `rules` |
| S-12 | `blindLevels`, `blindLevelMinutes` | server `blinds`, `rules` |
| S-13 | Presets of game settings (saved in the browser, by name) | web `settings`; `rules.spec` |
| S-14 | House rules chosen on Create table | web `entry`; server `api`; protocol `validation` |

## 4. Personal preferences (Settings → Preferences, stored in the browser)

| # | Preference | Tests |
|---|---|---|
| P-1 | Theme (Jade default, others) | web `prefs`; `a11y.spec` (contrast per theme); `gallery.spec` |
| P-2 | Match deck to theme / four-colour deck | web `prefs`; `gallery.spec` |
| P-3 | Sound on/off and volume (70% default) | web `cuePlan` (defaults). Playback itself: **not tested** |
| P-4 | Animation speed / off (follows reduced motion) | web `prefs`, `cuePlan`; `motion.spec` |
| P-5 | Large card index | web `prefs` |
| P-6 | Keyboard shortcuts (F, K, C, R, Enter, Esc) | web `preActions`; `action-panel.spec` |
| P-7 | Your-turn alert (chime and tab title) | defaults only (web `cuePlan`). The alert itself: **not tested** |
| P-8 | Preferences screen | visual: P4SettingsPrefs |

## 5. Screens and routes (web)

| # | Screen | Route | Tests |
|---|---|---|---|
| W-1 | Landing (create, paste an invite) | `/` | `entry.spec`; web `entry`; visual: E1Landing |
| W-2 | Create table form and summary | `/new` | `entry.spec`, `accounts.spec`; web `validate`, `entry`; visual: E2CreateTable, P5E2Full, P5E2HostLimit, P5E2DailyLimit |
| W-3 | Join from an invite | `/join/:token` | `entry.spec`, `seat-memory.spec`; server `api`, `invites` |
| W-4 | Link not valid / table link not seated / unknown page | any | `entry.spec`; visual: E5LinkInvalid |
| W-5 | Table full | (join) | visual: E6TableFull |
| W-6 | Table screen | `/t/:tableId` | most `e2e/*.spec.ts` |
| W-7 | Session ended (results, start a new table with these settings) | `/t/:tableId` | web `sessionended`; `ledger.spec`; visual: E7SessionEnded |
| W-8 | Lifetime ledger page | `/ledger` | `accounts.spec`, `ledger-walkthrough.spec`; web `settle`; visual: L1LifetimeLedger |
| W-9 | Privacy notice, Terms | `/privacy`, `/terms` | `signup.spec`; visual: P5Privacy, P5Terms |
| W-10 | "Server is waking up" gate (Render free tier sleeps) | before server pages | **Not tested** |
| W-11 | Vercel rewrites for every route, security headers | `vercel.json` | `vercel-rewrites` |
| W-12 | PWA: manifest and icons, installable | `/icons/site.webmanifest` | `assets` |
| W-13 | Development screens (`/dev/screen/*`, gallery) | dev only | `visual.spec`, `gallery.spec` |

## 6. Table states and panels

| # | State or panel | Tests |
|---|---|---|
| T-1 | Watching (no seat) | visual: S1Viewing |
| T-2 | Seat request, waiting for the host, host approval card (and collapsed) | server `seats`, `limits`; `seat-approval.spec`; visual: S2SeatRequest, S3HostApproval, S3bHostApprovalCollapsed, S4WaitingHost, S5WaitingGuest |
| T-3 | Action console: amounts, raise sizing, presets, key hints | engine `presets`; web `tableModel`; `action-panel.spec`, `touch-targets.spec`; visual: S6PreActions |
| T-4 | Pre-actions (Check/Fold, Check, Call N, Call any), once per turn | web `preActions`; `action-panel.spec`, `preaction-once.spec`; visual: S6bPreActionsBet |
| T-5 | Paused | server `seats`; visual: S7Paused |
| T-6 | Reconnecting | web `reconnect`; visual: S8Reconnecting |
| T-7 | Sitting out (why) | web `tableModel`; visual: E4SittingOut |
| T-8 | After the hand: showdown, split pot, kickers | web `tableModel`, `kicker`, `hand`; visual: H1Showdown, H2SplitPot |
| T-9 | Menu (desktop and phone), copy invite | `menu.spec`; visual: P1Menu, VSMenu |
| T-10 | Players tab: edit stack with reason, co-host, remove, mark away | web `feed`, `players`; `manage.spec`; visual: P5Players, P6EditStack |
| T-11 | Chat (unread badge, collapsed, watching) | server `manage`; `manage.spec`; visual: P11Chat, P11bChatCollapsed, P11dChatWatching |
| T-12 | Hand log and action banner | web `handlog`, `feed`; `manage.spec`; visual: P10HandLogOn, P10HandLogOff, P10bActionBanner, VSHandLog |
| T-13 | Reactions and quick phrases | server `manage`, `table`; `manage.spec`; visual: P12Reactions |
| T-14 | Session ledger, timeline, CSV export, copy summary | server `ledger`; web `ledger`; `ledger.spec`; visual: P7Ledger, P8LedgerTimeline |
| T-15 | Settle-up (live preview and final) | server `ledger`, `settlements`; web `settle`; visual: P9SettleUp, L2SettleUp |
| T-16 | End session dialog | server `seats`; visual: P14EndSession |
| T-17 | Toasts (at most three) | web `toasts`; `menu.spec`; visual: E3Toasts |
| T-18 | Disconnected player shown | server `presence`; web `tableModel` |
| T-19 | Deal, bet, gather and win animations | web `cuePlan`; server `cues`; `motion.spec`, `card-layout.spec`, `short-phone-motion.spec` |
| T-20 | Stage fits every window size | web `stage`; `action-panel.spec`, `phone-header.spec` |
| T-21 | Best hand highlight during play | web `tableModel`; `labels.spec` |

## 7. Host and co-host controls

| # | Control | Tests |
|---|---|---|
| C-1 | Start the game (host or co-host) | server `table`, `manage` |
| C-2 | Pause and resume | server `seats`, `manage` |
| C-3 | End session (finishes the hand) | server `seats`, `ledger` |
| C-4 | Approve or reject seats, change the stack, auto-approve | server `seats`; `seat-approval.spec` |
| C-5 | Shuffle seats before the game | server `seats`, `ledger` |
| C-6 | Appoint co-hosts | server `manage`; `manage.spec` |
| C-7 | Remove a player (account banned from the table) | server `manage`, `accounts`; `manage.spec` |
| C-8 | Mute a player | server `manage`; `manage.spec` |
| C-9 | Mark a player away | server `manage`; web `players` |
| C-10 | Transfer host (signed-in players only; automatic after 5 min away) | server `accounts` |
| C-11 | Edit a stack with a reason | server `ledger`, `chip-limits`; `manage.spec` |
| C-12 | New invite link (old one stops working) | server `invites` |
| C-13 | Call a bomb pot for the next hand | server `rules`; `rules.spec` |

## 8. Player actions

| # | Action | Tests |
|---|---|---|
| A-1 | Request a seat (nickname, stack, sit as away) and cancel | server `seats`, `limits`; protocol `names` |
| A-2 | Fold, check, call, bet, raise, all-in (raise-to amounts) | engine `betting`, `variants`; server `table` |
| A-3 | Sit out and sit in | server `table`, `rules` |
| A-4 | Leave seat (folds now, frees the seat after the hand) | server `table`, `secrecy` |
| A-5 | Run-it-twice vote, show cards, rabbit hunt, Pineapple discard | see H-1, H-4, H-5, V-3 |
| A-6 | Get the seat back in a new tab or through the invite link | server `seat-memory`, `table`; `seat-memory.spec` |

## 9. Fairness

| # | Feature | Tests |
|---|---|---|
| F-1 | Verifiable shuffle (server commitment, deck commitment, reveal after the session), on with `FAIRNESS` | server `fairness`, `fairness-table` |
| F-2 | Player seeds (commit before the deal, reveal after) | server `fairness-seeds`; web `fairness-seeds` |
| F-3 | Verify shuffle panel and its verdicts | web `fairness`, `fairness-seeds`; `verify-shuffle.spec`; visual: VSVerified, VSResults, VSServerOnly, VSMissing, VSMissingOften, VSMismatch, VSRestarted, VSRestartedMissing, VSMineUnused, VSMineUnusedOften, VSMineRestarted |
| F-4 | Standalone verifier `scripts/verify-shuffle.mjs` | server `fairness`; web `fairness`, `fairness-seeds` |

## 10. Accounts (Supabase Auth)

| # | Flow | Tests |
|---|---|---|
| U-1 | Sign in to host; wrong password; signed-in header; sign out | `accounts.spec`; server `accounts`, `auth`; visual: P5A1SignIn, A2AccountMenu |
| U-2 | Create an account with an emailed code (wrong, expired, resent, too many) | `signup.spec`; visual: P5A7CreateAccount, P5A7Error, P5A8Code, P5A8Wrong, P5A8Expired, P5A8Resent, P5A8TooMany, P5A9CreatePassword, P5A9Mismatch, P5E1AccountCreated |
| U-3 | Forgot password (code, new password, other devices signed out; same screens for unknown addresses) | `signup.spec`; visual: P5A10Code, P5A10Reset, P5A9SetNew, P5A9Changed |
| U-4 | Change password from the account menu | `accounts.spec`; visual: A6ChangePassword, A6ChangePasswordError, A6ChangePasswordMismatch, A6PasswordChanged |
| U-5 | Move a guest seat to an account; the seat on another device | server `accounts`; `accounts.spec`; visual: P5TableAccountCreated, P5A11FinishSetup |
| U-6 | Hosting rules: verified accounts only, 2 open tables, 10 a day, global cap, revoked hosts | server `accounts`, `persist-postgres`; visual: P5E2HostLimit, P5E2DailyLimit, P5E2Full |
| U-7 | Turnstile captcha on sign-up | `signup.local.ts` (local Supabase only, not in CI). In CI: **not tested** |
| U-8 | "Keep this session" after a seat moves to an account | `labels.spec` |
| U-9 | Welcome toast after sign-up | `signup.spec` |

## 11. Ledger and settlement

| # | Feature | Tests |
|---|---|---|
| L-1 | Session ledger, live for everyone | server `ledger`; `ledger.spec` |
| L-2 | Final settle-up list (minimum transfers) | server `settlement`, `settlements` |
| L-3 | Record a payment (payer, payee, host within 30 days) | server `settlements`; web `settle`; `ledger-walkthrough.spec`; visual: L3RecordPayment, L3RecordPaymentError, L4Payments, L4PaymentsPaid |
| L-4 | Reverse a payment | server `settlements`; web `settle`; visual: L5ReversePayment |
| L-5 | 30-day results window | server `settlements` |
| L-6 | Lifetime ledger across sessions (accounts) | server `settlements`, `persist-postgres`; `accounts.spec`, `ledger-walkthrough.spec` |

## 12. Sessions, connections and the server

| # | Feature | Tests |
|---|---|---|
| X-1 | Reconnect with the same view; two tabs share a seat | server `table`; web `reconnect` |
| X-2 | Idle session ends after 2 hours with nobody connected | server `idle` |
| X-3 | Restart recovery (hand voided, stacks and ledger restored, paused) | server `restart`, `persist-postgres` |
| X-4 | Deploy handover: one writer, lease, a retiring server closes sockets and deals no more hands | server `deploy`, `persist-postgres`, `retire` (added 2026-12-18, BUG-1) |
| X-5 | Event log append-only, payloads encrypted | server `units`, `persist-crypto`, `persist-outbox`, `persist-postgres` |
| X-6 | Rate limits, connection caps, chip maximums | server `limits`, `chip-limits`, `api`, `settlements` |
| X-7 | Allowed origins, client IP behind Render | server `deploy` |
| X-8 | WebSocket compression without cards | server `compression`, `wire` |
| X-9 | Bandwidth guard (new tables refused near the limit) | server `bandwidth`, `persist-postgres` |
| X-10 | Hidden information never leaks (views, logs, cues) | engine `view`, `properties*`; server `secrecy`, `cues`, `livelog`, `accounts` (tokens in logs), `log-scrub` (added 2026-12-18: no card, seed or token in any log line) |
| X-11 | Production config checks | server `config` |
| X-12 | No secrets in the web bundle; bundle size budget | `scan-bundle`, `bundle-budget` (and CI steps) |

## 13. API

### HTTP

| # | Route | Tests |
|---|---|---|
| R-1 | `GET`, `HEAD /api/health` | server `api`, `deploy`, `bandwidth`, `limits` |
| R-2 | `POST /api/tables` | server `api`, `accounts`, `bandwidth` |
| R-3 | `GET /api/invites/:token` | server `api` |
| R-4 | `POST /api/invites/:token/join` | server `api`, `seat-memory`, `accounts` |
| R-5 | `POST /api/tables/:id/fairness` | server `fairness-table`, `fairness-seeds` |
| R-6 | `GET /api/v1/me/ledger` | server `settlements` |
| R-7 | `POST /api/v1/settlements/:id/payments` | server `settlements` |
| R-8 | `POST /api/v1/payments/:id/reverse` | server `settlements` |
| R-9 | `OPTIONS` (CORS preflight), 404 for everything else | server `deploy`, `api` |

### WebSocket (`/ws`)

Every client message type is parsed in protocol `validation` ("accepts each frame type").

| # | Client message | Behaviour tests |
|---|---|---|
| M-1 | `HELLO`, `RESYNC`, `PING` | server `table`, `compression`; web `reconnect` |
| M-2 | `LINK_ACCOUNT` | server `accounts` |
| M-3 | `NEW_INVITE` | server `invites` |
| M-4 | `FAIRNESS_REVEAL`, `SEED_COMMIT`, `SEED_REVEAL` | server `fairness-table`, `fairness-seeds` |
| M-5 | `REACT` | server `manage`, `table` |
| M-6 | `REQUEST_SEAT`, `CANCEL_SEAT_REQUEST`, `ANSWER_SEAT_REQUEST`, `SHUFFLE_SEATS` | server `seats`, `limits` |
| M-7 | `PAUSE`, `RESUME`, `END_SESSION`, `START` | server `seats`, `table`, `manage` |
| M-8 | `ACTION`, `DISCARD`, `RIT_VOTE`, `SHOW_CARDS`, `RABBIT_HUNT` | server `table`, `variants`, `rules` |
| M-9 | `SIT_OUT`, `SIT_IN`, `LEAVE_SEAT`, `REBUY`, `ANSWER_CHIPS_REQUEST` | server `table`, `rules`, `ledger` |
| M-10 | `ADJUST_STACK`, `SET_COHOST`, `MARK_AWAY`, `TRANSFER_HOST`, `REMOVE_PLAYER`, `MUTE` | server `ledger`, `manage`, `accounts` |
| M-11 | `CHAT` | server `manage` |
| M-12 | `UPDATE_SETTINGS`, `TRIGGER_BOMB_POT` | server `rules` |
| M-13 | `RECORD_PAYMENT`, `REVERSE_PAYMENT` | server `settlements` |

Server messages (`WELCOME`, `SNAPSHOT`, `SNAPSHOT_DIFF`, `ACK`, `SEAT_TOKEN`, `INVITE`, `FAIRNESS_REVEAL`, `REJECT`,
`ERROR`, `PONG`, `REACTION`, `NOTICE`, `LEDGER`, `CHAT`, `LOG`) are covered by the server tests above and protocol
`diff`.

## Not tested (checked by hand after the clean-up)

- W-10, the "server is waking up" gate.
- P-3 and P-7, sound playback and the your-turn alert.
- U-7, the Turnstile captcha (only the local-Supabase test, not in CI).
- S-10, `jackpotMinDealtIn` changed in settings (the engine rule is tested).
- The keyboard "?" shortcut sheet exists but no key opens it (audit DEAD-3); nothing to check until the owner decides.

## Checked after the clean-up (2026-12-18)

List A was merged in PRs #54 to #59. Code that changed since the audit (`git diff 91087e7 fb14a78 -- apps packages`):

- **Behaviour:** `apps/server/src/table.ts` only (BUG-1: a retired server's tables hold no timers and set none).
- **Removed, never used:** six web exports (DEAD-1) and five CSS rules no markup used (DEAD-4).
- **Renamed:** the `ReactionTray` import in `TableScreen.tsx` (no `New…` alias).
- **Scripts:** `test:fast` and `check:fast` in the root `package.json`; `pnpm test` and CI are unchanged.
- **Everything else:** comments only. A filter of the diffs for changed lines that aren't comments found none.

Evidence that every item above still works:

1. **Automated tests, on `main` after the merges** (CI at `fb14a78`, run 50220664009): Vitest
   92 of 92 files and 782 of 782 tests passed, none skipped (the 24 Postgres tests included); Playwright in Chrome
   523 of 523 passed, including the 189 visual snapshots, so nothing on screen changed. The WebKit smoke tests passed
   on every pull request. All 97 test files named in this inventory exist and are in those runs, except
   `signup.local.ts`, which needs a local Supabase and was never in CI.
2. **The items no test covers,** checked by hand on the local dev servers at `9f47ba0` (the web app as merged):
   - W-10: with the game server stopped, `/new` showed "Waking up the table server. This can take up to a
     minute."; once the server started, the Create table form appeared.
   - P-7 and P-3: at a two-player table with headless Chrome as one player, the tab title became "Your turn · Turn
     check" when the action reached it, and the page had synthesised 24 Web Audio sounds (the deal and the chime)
     after a click unlocked audio.
   - S-10: `UPDATE_SETTINGS` changed `jackpotMinDealtIn` from 4 to 5; 99 was refused.
   - U-7: the Turnstile code is unchanged since the audit (`git diff` of the account files is empty); it can't be
     run without the site key.
   - The "?" shortcut sheet is unchanged (DEAD-3 waits for the owner).
3. **Production after each server merge** (#57, #58, #59): `GET /api/health` answered `ok: true`, and a WebSocket
   from the web app's origin opened and answered `PING` with `PONG`.
