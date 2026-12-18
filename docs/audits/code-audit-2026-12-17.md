# Code quality audit, 2026-12-17

A maintainability review of the whole repository before its public launch, written as an outside maintainer would.

- **Commit audited:** `91087e7c0e9d471beded8964d891611094515f89` (`main`, 2026-12-17)
- **Where:** a fresh clone from GitHub, outside the working tree. Nothing was changed, committed or pushed. Production
  was not touched.
- **How:** read the server, the engine core, the protocol and the larger web modules; sampled the rest. Tools, run from
  outside the repository: knip 5 (unused code), madge 8 (import cycles), jscpd 4 (duplication), ESLint's `complexity`
  and `max-lines-per-function`, Vitest coverage, and a script for unused CSS classes. Every dead-code item below was
  confirmed by searching the whole repository.
- **Not covered:** the Postgres tests did not run locally (no Docker); CI runs them. Visual snapshots run only on Linux.
  Design quality and security were out of scope (see the two audits of 2026-12-09).

**Effort** (for a person): S = under half a day, M = up to two days, L = more. **Risk** = the risk of making the change.

## Overall

The base is strong. Lint, types and all tests pass from a clean clone. There are no unused dependencies, no known
vulnerabilities, no `TODO`s, no `any` casts, one `eslint-disable`, and only 1.25% duplicated lines. The engine is pure
and 96% branch-covered. Server tests drive real sockets and check behaviour.

Three things would put off an outside contributor:

1. **The entry documents are out of date.** `CONTRIBUTING.md` describes a private project that has not started.
2. **A few files hold most of the logic:** `table.ts` (2,392 lines), `TableConsole.tsx` (1,252), `app.ts`.
3. **Comments are written for the people who were there.** 665 references to internal codes (`P5`, `D7`, `QA-12`,
   "owner, 2026-12-09"), some of which mean different things in different files.

### Counts

| Area | Findings |
|---|---|
| Structure (STR) | 6 |
| Dead and duplicated code (DEAD, DUP) | 11 |
| Readability (READ) | 6 |
| AI-generated smell (AI) | 4 |
| Tests (TEST) | 6 |
| Dependencies and weight (DEP) | 2 |
| Contributor experience (CON) | 7 |
| Docs that don't match the code (DOC) | 9 |
| Bugs found on the way (BUG) | 2 |
| **Total** | **53** |

## Measurements

### From clone to running

| Step | Time |
|---|---|
| `git clone` | 33 s (137.6 MiB of history) |
| `pnpm install`, empty cache | 12 s |
| `pnpm dev` until the app and API answer | 2 s |
| Create a table and open its invite through the API | worked first time |
| `pnpm lint` / `pnpm typecheck` | 4 s / 5 s |
| `pnpm test` | **3 min 16 s** (756 passed, 24 skipped) |
| `pnpm e2e` | 3 min 13 s (334 passed, 189 skipped on macOS) |
| CI, latest run on `main` | 9 min 30 s (780 unit and server tests, 523 browser tests, none skipped) |

### Time per test suite

| Suite | Files | Tests | Test time |
|---|---|---|---|
| `packages/engine` | 17 | 213 | 397.8 s |
| `apps/server` | 37 | 263 | 12.6 s |
| `tests/` (repository checks) | 8 | 53 | 0.7 s |
| `apps/web` | 25 | 173 | 0.4 s |
| `packages/protocol` | 3 | 78 | 0.2 s |

Three property-test files take 381.7 s of that. Without them the suite finishes in about 20 s.

### Coverage

`pnpm test:coverage` measures only the engine: **98.9% statements, 96.4% branches, 100% functions, 99.7% lines.**

Measured for this audit across all packages, with unit and server tests only (no browser tests, no Postgres, no long
property tests):

| Folder | Statements | Branches |
|---|---|---|
| `packages/engine/src` | 98.4% | 95.5% |
| `packages/protocol/src` | 88.2% | 89.0% |
| `apps/server/src` | 91.0% | 84.4% |
| `apps/server/src/persist` | 47.2% | 39.8% (Postgres code runs only in CI) |
| `apps/web/src/game` | 86.0% | 71.1% |
| `apps/web/src/lib` | 57.8% | 65.3% |
| `apps/web/src/account` | 5.9% | 2.4% |
| `apps/web/src/ledger` | 15.4% | 16.8% |
| `apps/web/src/table`, `table/counter`, `pages`, `ui` | 3–7% | 0–7% |
| **All** | **58.0%** | **47.1%** |

The low web figures are React components that only the browser tests exercise. Those tests don't report coverage.

### Largest files (production code)

| Lines | File |
|---|---|
| 2,392 | `apps/server/src/table.ts` |
| 1,383 | `apps/web/src/table/counter/counter.css` |
| 1,252 | `apps/web/src/table/counter/TableConsole.tsx` |
| 1,170 | `packages/protocol/src/index.ts` |
| 849 | `packages/engine/src/hand.ts` |
| 747 | `apps/web/src/game/tableModel.ts` |
| 743 | `apps/web/src/ui/panels.tsx` |
| 701 | `apps/server/src/app.ts` |

Development only: `apps/web/src/dev/Gallery.tsx` (2,173) and `fixtures.ts` (1,151). Generated: `styles/tokens.ts` (1,034).

### Most complex functions

89 functions exceed a complexity of 15, and 41 exceed 80 lines (development files included).

| Complexity | Lines | Function |
|---|---|---|
| 157 | 216 | `parseClientMessage`, `packages/protocol/src/index.ts:937` |
| 80 | 121 | the HTTP request handler, `apps/server/src/app.ts:330` |
| 77 | 200 | `AfterHandConsole`, `apps/web/src/table/counter/TableConsole.tsx:561` |
| 75 | 119 | `snapshotFor`, `apps/server/src/table.ts:2100` |
| 67 | 130 | `foldLedger`, `apps/server/src/ledger.ts:71` |
| 61 | 142 | `planCues`, `apps/web/src/lib/cuePlan.ts:70` |
| 59 | – | `resultText`, `apps/web/src/game/tableModel.ts:351` |
| 58 | – | `seatModel`, `apps/web/src/game/tableModel.ts:54` |
| 49 | 175 | `CounterTable`, `apps/web/src/table/counter/CounterTable.tsx:71` |
| 24 | 437 | `createApp` (contains the handler above), `apps/server/src/app.ts:210` |

## Bugs found on the way

### BUG-1 · A hand can be dealt after the server has retired
- **Where:** `apps/server/src/table.ts:2302-2305` (`dispose`), `:1524` (`revealWaitTimer`), `:507` (`idleTimer`),
  `:1126` (`hostAwayTimer`)
- **What:** `dispose()` clears the turn and next-hand timers, but not the three above. When a deploy retires the server
  while it waits for players' seeds, that timer still fires and starts a hand. Confirmed with a throwaway test: after
  `app.retire()`, two timers were still pending, and 2.5 s later hand 1 had `HAND_STARTED` and `HOLE_CARDS_DEALT`.
- **Why it matters:** it needs a deploy inside a 2-second window. The write lease should reject the old server's writes
  once another server holds it, so stored data should be safe (not tested). Still, a retired server should do nothing.
- **Fix:** clear all timers in `dispose()`, and add the test above.
- **Effort S · Risk low**

### BUG-2 · The deal animation always deals two cards
- **Where:** `apps/web/src/lib/cuePlan.ts:107` (`const rounds = 2`)
- **What:** PLO and Double Board Omaha deal four cards and Pineapple three, but the animation flies two per player.
  Found by reading the code, not by watching it.
- **Why it matters:** cosmetic, but it is the "2 hole cards" assumption that `AGENT.md` principle 3 forbids.
- **Fix:** use the variant's card count. This is a visible change, so it needs the owner's approval.
- **Effort S · Risk low**

## 1. Structure

The layout matches ADR 0002: `packages/engine`, `packages/protocol`, `apps/server`, `apps/web`, `tests`. Package
boundaries hold. The engine imports only its own files, and the server and web don't import each other. The server, engine and
protocol have no import cycles.

### STR-1 · `Table` does too many jobs
- **Where:** `apps/server/src/table.ts:272-2306`, one class of about 2,000 lines
- **What:** seats, hand flow, timers, the shuffle protocol, jackpots, chat, moderation, settings, settlement payments,
  save batching, restart recovery and client views.
- **Why it matters:** any server change means reading this file, and unrelated pull requests will conflict in it.
- **Fix:** move out one part at a time behind the existing tests. Start with those that touch little state: settlement
  payments (`:842-932`), shuffle rounds (`:1458-1591`), settings text (`:2313-2360`), then the client view (`:2100`).
- **Effort L · Risk high**

### STR-2 · All HTTP routes live in one function
- **Where:** `apps/server/src/app.ts:330-465`, inside the 437-line `createApp`
- **Why it matters:** each route repeats the same steps (rate limit, read body, parse, check account). The
  "Slow down a little" reply appears nine times in the server. Forgetting a step in a new route is easy.
- **Fix:** a small route table with shared helpers. No framework needed.
- **Effort M · Risk medium**

### STR-3 · The fairness module is not the shared library the docs describe
- **Where:** `docs/architecture.md:51` and `:65` against `apps/server/src/fairness.ts`, `apps/web/src/lib/fairness.ts`
  and `scripts/verify-shuffle.mjs`
- **What:** the docs say it is a pure library that the browser verifier reuses. There are three separate
  implementations, checked against each other by tests. The server one uses `node:crypto`. The planned
  `packages/fairness` was never created.
- **Why it matters:** this is the part outsiders will look at hardest. ADR 0001 chose TypeScript largely so the
  verifier would run the server's own code.
- **Fix:** first, correct the docs: three implementations, and why that is useful. Whether to share code is a later
  owner decision.
- **Effort S (docs), M (code) · Risk low (docs), high (code)**

### STR-4 · Three import cycles in the web app
- **Where:**
  - `ui/table.tsx:9` ↔ `ui/content.tsx:10`
  - `TableScreen.tsx:11` → `CounterTable.tsx:15` → `TableHeader.tsx:20` → `TableScreen` (a type only)
  - `TableScreen.tsx:31` → `pages/LinkInvalid.tsx:9` → `pages/Landing.tsx:9` → `CounterTable`
- **Why it matters:** the table screen can't be understood or split without the landing page.
- **Fix:** give the `Panel` type, `JoinForm` and `Emoji` their own files.
- **Effort S · Risk low**

### STR-5 · The protocol is one 1,170-line file
- **Where:** `packages/protocol/src/index.ts`
- **What:** limits, REST types, WebSocket types, the table view, validators and the blind ladder together.
- **Fix:** split into `limits`, `rest`, `messages`, `view` and `validate`, with `index.ts` re-exporting.
- **Effort M · Risk low**

### STR-6 · The web folders are hard to navigate
- **Where:** `apps/web/src/`
- **What:** ledger code is in five places: `game/ledger.ts`, `ledger/`, `table/LedgerPanel.tsx`,
  `pages/SessionEnded.tsx`, `ui/content.tsx`. `table/counter/` is named after the design system's codename. The
  4,357-line development gallery sits beside production code.
- **Fix:** now, a short "where things live" map. Later, move `src/dev` out of `src` and rename `counter`.
- **Effort S (map), M (moves) · Risk low (map), medium (moves)**

## 2. Dead and duplicated code

### DEAD-1 · Six exports nothing uses
- **Where:** `ActionSlot` (`ui/console.tsx:424`), `requestSignUp` (`account/SignInHost.tsx:23`), `STATUS_LABEL`
  (`game/players.ts:4`), `suitName` (`lib/cards.ts:21`), `VARIANT_NAMES` and `VARIANT_SHORT`
  (`game/settings.ts:40`, `:47`)
- **Fix:** delete. The type checker proves it is safe.
- **Effort S · Risk low**

### DEAD-2 · Code only its own tests use
- **Where:** `potTotal` (all of `game/pot.ts`), `groupByHand` (`game/feed.ts:21`), `boardRows`, `visibleCards` and
  `secondsLeft` (`game/hand.ts:16`, `:51`, `:58`), `describeEvent` (`game/ledger.ts:94`), `countLine`
  (`ledger/settle.ts:107`), `stepAmount` (`lib/amount.ts:7`), and `verifyHand` with its types
  (`apps/server/src/fairness.ts:90-131`)
- **Why it matters:** the tests make it look alive. `verifyHand` is a fourth copy of the verification logic that no
  player ever runs.
- **Fix:** delete each with its test. For `verifyHand`, keep the test cases and run them through the standalone
  verifier.
- **Effort S · Risk low**

### DEAD-3 · Components only the gallery shows, including a missing feature
- **Where:** `ActionPanel` (`ui/console.tsx:380`), `ChipTrail` (`ui/cards.tsx:320`), `LiveHandCard` and
  `FinishedHandCard` (`ui/content.tsx:222`, `:259`), `ShortcutSheet` (`ui/panels.tsx:719`)
- **What:** the design system (`foundations.md:480`) and a comment (`table/PreferencesTab.tsx:73`) say "?" opens a list
  of shortcuts. The sheet exists, but no key opens it.
- **Fix:** the owner decides whether to connect or remove the shortcut sheet. Remove the other four from the app and
  the gallery.
- **Effort S · Risk low**

### DEAD-4 · CSS classes no markup uses
- **Where:** `table/counter/counter.css:138` (`t-stack-center`), `:159` (`t-after-actions`), `:217` (`t-phone-next`),
  `:271` (`t-dialog-text`); `ui/console.css:154` and `:364` (`c-turn--phone`)
- **Fix:** delete. The visual snapshots catch any mistake.
- **Effort S · Risk low**

### DEAD-5 · Switches that are always on, and fields nothing reads
- **Where:** `ENABLED_VARIANTS` lists every variant (`packages/engine/src/variants.ts:39`), so the checks in
  `hand.ts:101`, `table.ts:2367` and the silent switch to Hold'em at `table.ts:374` can't trigger. `evaluator` and
  `discard.count` (`variants.ts:16`, `:21`) are never read: the engine always discards one card. `TABLE_FULL` is an
  error code the server never sends.
- **Fix:** make `discard.count` work or remove it. Drop `evaluator` and `TABLE_FULL`. Make the switch to Hold'em an
  error.
- **Effort S · Risk medium** (engine data)

### DEAD-6 · Leftovers
- **Where:** `scripts/check-colours.mjs:17-21` has an empty `LEGACY_FILES` list for a branch merged long ago, and
  `tests/design-tokens.test.ts:69` checks that it is an array. `.github/workflows/backup.yml` and
  `ops/vegas-backup/.github/workflows/backup.yml` are identical.
- **Fix:** delete the list and its check. The duplicate workflow goes with PR #35, which waits for the owner's setup.
- **Effort S · Risk low**

### DUP-1 · Payment rules are written three times
- **Where:** `apps/server/src/table.ts:874-916`, `apps/server/src/app.ts:290-328`, and `paymentProblem` in
  `persist/store.ts:213`. The database trigger is a fourth.
- **Why it matters:** "already paid", "more than is left" and "already reversed" can drift apart, with different
  messages, for live and older sessions.
- **Fix:** one function that returns a reason code, used by both paths.
- **Effort M · Risk medium**

### DUP-2 · Small helpers copied around the web app
- **Where:**
  - minutes and seconds, six times: `AuthSteps.tsx:204`, `CounterTable.tsx:64`, `Jackpot.tsx:12`,
    `TableConsole.tsx:75`, `TableHeader.tsx:26`, `ui/table.tsx:73` (one rounds down, the others round up)
  - "nickname, or Seat N": eight or more copies in `tableModel.ts`, `hand.ts`, `handlog.ts` and `TableConsole.tsx`
  - card rank names: `lib/cards.ts:2` and `lib/kicker.ts:5`
- **Fix:** one helper each. Good first issues.
- **Effort S · Risk low**

### DUP-3 · The "sheet on phone, dialog on desktop" choice, about ten times
- **Where:** `AddChips.tsx:85`, `EditStack.tsx:96`, `EndSession.tsx:41`, `PaymentDialogs.tsx:112`, `:181`, `:229`,
  `SignInDialog.tsx:89`, `ChangePasswordDialog.tsx:143`, `KeepSession.tsx:35`, `AuthSteps.tsx:47`
- **What:** each repeats the branch, the footer button sizes and the submit and busy logic.
- **Fix:** one `ResponsiveDialog`.
- **Effort M · Risk medium** (visual)

### DUP-4 · The deal order is defined twice
- **Where:** `packages/engine/src/deal.ts:1` calls `dealLayout` "the single source of truth", but `hand.ts` deals by
  counting through the deck itself. Only the verifiers and tests use `dealLayout`. The street list is also copied
  (`deal.ts:15-19`, `variants.ts:25-29`).
- **Why it matters:** a new variant with other streets would deal one way and verify another. Tests cover today's four.
- **Fix:** now, correct the comment. Later, deal from `dealLayout` and pass it the variant's streets.
- **Effort S (comment), M (code) · Risk low (comment), high (code)**

### DUP-5 · Repeats inside the server
- **Where:** the same "away players time out" loop twice (`table.ts:1624-1632`, `:1636-1644`); the stack lookup of `liveStack` again
  at `:1049`; the time-bank defaults in both `registry.ts:14-15` and `table.ts:78-79`; `rabbitAvailable`
  (`table.ts:2390`) beside the engine's own `rabbitCards` (`hand.ts:800`); the settings rules in both `table.ts:2363`
  and `apps/web/src/game/settings.ts:33`
- **Fix:** reuse the existing helper in each case. Put the settings rules in `packages/protocol`.
- **Effort S · Risk medium**

## 3. Readability

### READ-1 · Very long functions
- **Where:** see "Most complex functions". `TableConsole.tsx` holds a dozen console states, most written twice, once
  for phone and once for desktop.
- **Fix:** one file per console state. Describe simple messages in `parseClientMessage` as data, not a `case` each.
- **Effort L · Risk medium**

### READ-2 · No formatter, and very long lines
- **Where:** about 595 lines over 160 characters. The longest: `TableConsole.tsx:139` (520), `table.ts:2060` (507),
  `ui/console.tsx:398` (486), `tableModel.ts:60` (442). There is no Prettier, Biome or `.editorconfig`.
- **Why it matters:** diffs of 400-character lines can't be reviewed, and contributors' editors will reformat files.
- **Fix:** add `.editorconfig` now. Adopt a formatter in one separate commit when no pull requests are open. It is a
  new dependency, so it needs an accepted decision.
- **Effort S (`.editorconfig`), M (formatter) · Risk low**

### READ-3 · Comments need a private glossary
- **Where:** 665 references in production code; `table.ts`, `app.ts`, `tableModel.ts` and `TableConsole.tsx` have many
- **What:** some codes have several meanings:
  - `P5` is the open sign-up phase (`app.ts:35`) and a screen (`table.ts:934`).
  - `D5` is the cross-origin decision (`app.ts:249`) and the 20-table limit (`app.ts:53`).
  - "Phase 2" is in the build plan (`rng.ts:4`) and in the shuffle (`fairness.ts:100`).
  - About 70 comments cite the owner, usually with a date, instead of giving a reason.
- **Fix:** now, a short glossary in `CONTRIBUTING.md`. Over time, replace codes with reasons; git keeps the history.
- **Effort S (glossary), L (comments) · Risk low**

### READ-4 · Comments attached to the wrong code
- **Where:** later insertions separated comments from what they describe:
  - `table.ts:121-126` (two for one field), `:130-138` (the chip-events comment now sits above the settlement list),
    `:142-144` (one line twice), `:1006-1007`, `:1081-1082`
  - `app.ts:110-111`, `config.ts:30`, `useTableSocket.ts:24-28`, `lib/api.ts:34-38`, `SignInDialog.tsx:18`,
    `panels.tsx:30`, `packages/engine/src/types.ts:105`, `packages/protocol/src/index.ts:225`
- **Why it matters:** editors show the wrong description on hover.
- **Fix:** move or delete them.
- **Effort S · Risk low**

### READ-5 · Comments that are no longer true
- **Where:**
  - `apps/server/src/rng.ts:4` and `packages/engine/src/rng.ts:3`: "Phase 2 will replace this" (it shipped beside it)
  - `registry.ts:2` and `ratelimit.ts:1`: "interim storage", "the rest of the skeleton"
  - `persist/store.ts:4` and `:240`: `MemoryStore` is "for tests" (it also runs `pnpm dev`, `main.ts:77`)
  - `TableConsole.tsx:1216`: sign-in is deferred (the link is there)
  - `tableModel.ts:439`: "until H4 and V4 are rebuilt" (they are, so the wrapper can go)
  - `TableScreen.tsx:20`: `ReactionTray as NewReactionTray` (there is no old one)
  - `apps/web/e2e/signup.spec.ts:4`: names a file that doesn't exist
- **Effort S · Risk low**

### READ-6 · Unexplained numbers
- **Where:** sheet positions from `top={120}` to `top={540}` in eleven dialogs and panels; `302 : 500` in
  `CounterTable.tsx:176`; `>= 1656` in `TableScreen.tsx:49`
- **Fix:** name them or put them in the layout tokens.
- **Effort S · Risk low**

## 4. AI-generated smell

Milder than expected. Comments are 11% of lines, and abstractions are few.

### AI-1 · Checks that can never fail
- **Where:** `fairDeck` handles a missing round (`table.ts:1464-1465`) right after `ensureNextFair()` creates it; plus
  the variant checks in DEAD-5
- **Why it matters:** a reader assumes the case happens. In shuffle code, a silent fallback would hide a real fault.
- **Fix:** throw instead.
- **Effort S · Risk medium**

### AI-2 · Production code that exists for tests or screenshots
- **Where:** `initialPreAction` and `initialRaise` (`TableConsole.tsx:41-44`), the menu's start-open prop
  (`TableHeader.tsx:121`), `contained` on every panel (`ui/panels.tsx:205`), `force` on buttons; and in `MemoryStore`,
  `failNext`, `refuse`, `writes`, `hosts`, `unverified` (`persist/store.ts:241-305`)
- **Why it matters:** `pnpm dev` runs a store with failure switches in it.
- **Fix:** put the switches in a test subclass. Let fixtures set up UI state from outside.
- **Effort M · Risk low**

### AI-3 · Errors disappear without a trace
- **Where:** `app.ts:461-462` and `:549-550` log "unexpected error" with nothing else. In the browser,
  `useTableSocket.ts:109` ignores any error while handling a message, so the table can stop updating silently.
- **Why it matters:** a production bug can't be diagnosed. Hiding the message is right, since it may contain cards.
  Hiding the error's type and location isn't needed.
- **Fix:** log the error's class and code location, never its message. In the browser, ask for a full view (`RESYNC`)
  after a failure.
- **Effort S · Risk medium**

### AI-4 · Missing error messages go unnoticed
- **Where:** `apps/web/src/lib/copy.ts:2`
- **What:** the table is typed by `string`, so 11 of the 42 error codes have no friendly message and nothing warns
  about it. The daily table limit is written out as "10" there too, apart from `HOST_TABLES_PER_DAY`.
- **Fix:** type it by `ErrorCode`, with an explicit "use the server's text" entry.
- **Effort S · Risk low**

## 5. Tests

Mostly very good: real server, real sockets, controlled clock, descriptive names, and one deliberate `skipIf`.

### TEST-1 · Property tests make every run slow
- **Where:** `packages/engine/test/properties.test.ts`, `properties-home.test.ts`, `properties-variants.test.ts`
- **What:** 93% of all test time. The tests that look for leaked cards take 292 s of it. The variants file runs six
  tests in sequence and sets the length of the whole run (193 s).
- **Why it matters:** `pnpm check` is asked for before every commit and takes 3 min 25 s. People will skip it.
- **Fix:** split into `pnpm test` (about 20 s) and `pnpm test:properties`, with CI running both. Use one file per
  variant so they run in parallel.
- **Effort S · Risk low**

### TEST-2 · Important browser logic has no unit tests
- **Where:** `lib/session.ts` (9%), `lib/api.ts` (6%), `account/auth.ts` (8%), `table/useTableSocket.ts` (0%),
  `game/seating.ts` (68%)
- **Why it matters:** these keep seats, reconnect and sign in. Browser tests cover the main paths, not the failures.
- **Fix:** start with `session.ts` and the message handling in `useTableSocket.ts`, pulled out as a plain function.
- **Effort M · Risk low**

### TEST-3 · 24 tests are skipped silently
- **Where:** `apps/server/test/persist-postgres.test.ts:37`
- **What:** without `TEST_DATABASE_URL`, the storage, lease and recovery tests don't run. The README says `pnpm check`
  runs "every test (what CI runs)". Neither it nor `CONTRIBUTING.md` explains the variable.
- **Fix:** document a one-line Docker command and correct the README.
- **Effort S · Risk low**

### TEST-4 · The same test setup in many files
- **Where:** 15 server test files start with the same 15–20 lines; `ledger`, `seats` and `manage` also copy a `table()`
  helper
- **Fix:** one `useServer()` helper in `apps/server/test/helpers.ts`.
- **Effort S · Risk low**

### TEST-5 · A few tests depend on internals or short waits
- **Where:** `seats.test.ts:219` edits a private field to turn a setting off (there is a real message for that);
  `deploy.test.ts:159-196` waits a fixed 30–60 ms
- **Fix:** use `UPDATE_SETTINGS` and `waitFor`.
- **Effort S · Risk low**

### TEST-6 · Coverage hides most of the code
- **Where:** `vitest.config.ts:15-21`
- **Fix:** report all packages, and keep the 95% requirement for the engine only.
- **Effort S · Risk low**

## 6. Dependencies and weight

All dependencies are used, pinned and justified. `pnpm audit` is clean. Supabase's client loads only when needed, and a
size budget guards the first load.

### DEP-1 · Production runs on a development dependency
- **Where:** `apps/server/package.json` lists `tsx` under `devDependencies`, but `render.yaml` starts the server with it
  and needs `--prod=false` to install it
- **Fix:** move it to `dependencies` and drop the flag.
- **Effort S · Risk medium** (changes the production build)

### DEP-2 · The repository is heavy
- **Where:** 392 PNG files. The design system and browser snapshots take 50.6 MiB, approved proposals 11.4 MiB of that,
  and one audit contact sheet 2.8 MiB. History is 137.6 MiB.
- **Why it matters:** cloning is the slowest setup step, and each visual change adds more.
- **Fix:** suggest `git clone --depth 1` in the README now. Later, move finished proposals out. Don't rewrite history.
- **Effort S (README), M (moves) · Risk low**

## 7. Contributor experience

The README works exactly as written: a table was running within a minute. A licence, security policy, issue and pull
request templates, CODEOWNERS and CI are in place. The gaps:

### CON-1 · `CONTRIBUTING.md` describes another project
- **Where:** lines 9–10 ("Phase 0 — Decisions … The repository is private", "in-memory storage for now") and 88–97
  (what to work on: review ADR 0001, draft Phase 1 fixtures)
- **Why it matters:** the first page a contributor opens is wrong about the project's state and offers only finished
  work.
- **Fix:** rewrite it: current state, where code lives, one worked first change, test commands, glossary.
- **Effort S · Risk low**

### CON-2 · No code of conduct
- **Fix:** add the Contributor Covenant. The owner chooses the contact address.
- **Effort S · Risk low**

### CON-3 · Labels the templates need don't exist
- **What:** templates apply `adr` and `open-question`. Only GitHub's default labels exist, so those issues arrive
  without one.
- **Fix:** create them, plus area labels (`engine`, `server`, `web`, `docs`).
- **Effort S · Risk low** (GitHub setting)

### CON-4 · Nothing to pick up
- **What:** `good first issue` exists, but there are no issues at all.
- **Fix:** open six to ten. Candidates: DUP-2 (three separate issues), STR-4, AI-4, TEST-4, TEST-5, READ-6, and unit
  tests for `session.ts`.
- **Effort S · Risk low**

### CON-5 · The process is heavier than a small fix deserves
- **What:** the docs listed as required reading run to about 3,200 lines. The pull request template has 17 checkboxes.
  Blank issues are off, and there is no feature request form.
- **Fix:** add a "small change" path with three checks. Apply the full checklist to engine, server and protocol work.
  Add a feature request template.
- **Effort S · Risk low**

### CON-6 · Top-level folders are not explained
- **What:** `ops/`, `supabase/`, `scripts/` and `tests/` have no description in the README. `ops/vegas-backup` is a
  copy of another repository's files. `CODEOWNERS:35,37` names two folders that don't exist. `.gitignore:2-3` says the
  language has not been chosen.
- **Fix:** a short layout list in the README, and tidy both files.
- **Effort S · Risk low**

### CON-7 · `.env.example` misleads
- **Where:** `SUPABASE_URL` is under "not read yet", but production requires it. The opening note omits it from the
  required list. `FAIRNESS` says to leave it off "until its screens ship"; they have.
- **Effort S · Risk low**

## 8. Docs that don't match the code

### DOC-1 · The API reference describes an API that doesn't exist
- **Where:** `docs/PRD.md:488-580`, which the README links as "data model, API"
- **What:** it is headed "Proposed". Most REST paths were never built (`/sessions/{id}/ledger`, `/hands/{id}/replay`,
  `/clubs`). Most message names differ (`JOIN_TABLE`, `TABLE_SNAPSHOT`, `TURN`; the code has `HELLO`, `SNAPSHOT`,
  `SNAPSHOT_DIFF`).
- **Fix:** now, a note at the top pointing to `packages/protocol/src/index.ts`. Then a short `docs/api.md` of what
  exists.
- **Effort S (note), M (page) · Risk low**

### DOC-2 · `STATUS.md` is a private handover note
- **Where:** `docs/STATUS.md`, the first link in the README's documentation table
- **What:** it opens with how the owner and Claude work together, and continues with merge rules, dashboard chores and
  198 lines of pull request history.
- **Fix:** a short public `ROADMAP.md`, linked from the README. Keep `STATUS.md` as an internal note.
- **Effort S · Risk low**

### DOC-3 · Rules about hand names contradict each other
- **Where:** `AGENT.md:27`, `docs/security.md:374`, `.github/pull_request_template.md:45`, `docs/design.md:27` and
  `docs/technical-decisions.md:32` forbid hand-strength labels during a hand. `docs/security.md:18` (INV-8, amended)
  allows your own, and it is on by default.
- **Why it matters:** this is a hard rule. A contributor would report the feature as a violation, or remove it.
- **Fix:** use the amended wording everywhere.
- **Effort S · Risk low**

### DOC-4 · Safeguards the docs claim but the code doesn't have
- **Where:** `docs/security.md:347` says an automated test fails the build if logs contain cards or tokens. Tests check
  that tokens stay out of logs (`accounts.test.ts:204`); no general check was found. `CONTRIBUTING.md:159` and
  `AGENT.md:89` require "an upcaster and a golden fixture", but there is no upcaster, and `tests/fixtures/`
  (`game-rules.md:575`) doesn't exist.
- **Why it matters:** once public, these read as promises.
- **Fix:** write the log test, which is cheap with the existing helpers. Mark upcasters as "when first needed".
- **Effort S · Risk low**

### DOC-5 · Docs still say the repository is private
- **Where:** `docs/deployment.md:249-259` (all of §7), `docs/security.md:344-345`, `CONTRIBUTING.md:9`
- **Why it matters:** the security note says encrypted backups are kept as files of "the private repository". While
  `backup.yml` is still here, they belong to a public one. They are encrypted, but the owner should know.
- **Fix:** correct the text, and give PR #35 and the `vegas-backup` setup priority.
- **Effort S · Risk low**

### DOC-6 · `architecture.md` describes a plan, not the system
- **Where:** lines 4 and 202–204 ("no language, framework, database or vendor is implied"), and the projection workers
  at `:24` and `:66`, which don't exist
- **What:** section 7 is detailed and current, which makes the rest more confusing.
- **Fix:** redraw section 1 from the code and mark planned parts as planned.
- **Effort S · Risk low**

### DOC-7 · Docs say guest seats use cookies
- **Where:** `docs/PRD.md:359`, `:398`, `:497`, `:606`; `docs/security.md:40`, `:134-137`, `:158`
- **What:** tokens are in the browser's `localStorage` and sent in a message. `security.md:140` records that decision,
  below text that still says otherwise.
- **Effort S · Risk low**

### DOC-8 · Two sets of phase numbers
- **Where:** `docs/mvp-plan.md` uses phases 0–9, `docs/STATUS.md` uses P1–P5, and they don't match (accounts are Phase 7
  in one and P3 in the other). `AGENT.md:69` says to finish each phase before the next; the project didn't.
- **Fix:** one roadmap (see DOC-2). Mark the plan as historical.
- **Effort S · Risk low**

### DOC-9 · Smaller mismatches
- **Where:**
  - `docs/adr/README.md:25-27`: a paragraph splits the table, so ADRs 0004 and 0005 show as plain text.
  - `docs/technical-decisions.md:96`: calls ADR 0001 "Proposed"; it is accepted.
  - `AGENT.md` conventions and `PRD.md:493` say every path starts with `/api/v1`; tables and invites use `/api/`.
  - `docs/capacity-render-free.md:3`: says 25 open tables are allowed; the limit is 20.
- **Effort S · Risk low**

---

## List A · Fix before the public launch

Low-risk changes, or things a first-time visitor sees. Suggested as four small pull requests.

**Status** (added 2026-12-18, after the fixes; the findings above are unchanged):

| ID | Status |
|---|---|
| CON-1, CON-5, CON-6, CON-7 | Fixed in PR #54 |
| CON-2 | Fixed in PR #54: Contributor Covenant 2.1, contact vegas.homegame@gmail.com |
| DOC-2 | Fixed in PR #54 by the owner's choice: `STATUS.md` stays, labelled as the maintainers' development log; the README has a public Status section |
| STR-6 (map), READ-3 (glossary), READ-2 (`.editorconfig`), DEP-2 (clone tip) | Fixed in PR #54 |
| DOC-1 (note), DOC-3, DOC-5, DOC-6, DOC-7, DOC-8, DOC-9, STR-3 (text) | Fixed in PR #55 |
| DOC-4 | Fixed in PR #55: the log check now exists (`apps/server/test/log-scrub.test.ts`); the upcaster rule says the first schema change adds one |
| DUP-4 (text) | Fixed in PR #57 |
| DEAD-1, DEAD-4 | Fixed in PR #56 |
| DEAD-2 | **Moved to list B:** each removal deletes that code's own tests (which needs the owner's approval), and because the code is fully covered, removing it lowers the coverage percentage |
| DEAD-6 | Fixed in PR #60 (approved by the owner: it changes a test) |
| READ-4, READ-5 | Fixed in PRs #56 (web) and #57 (server, engine, protocol); one comment in a test file is in PR #60 |
| BUG-1 | Fixed in PR #58, at the cause: every table timer is tracked, and a disposed table clears them all and sets no new ones (`apps/server/test/retire.test.ts`) |
| TEST-1 | Fixed in PR #59: `pnpm check:fast` (about 15 s); `pnpm check` and CI unchanged |
| TEST-3 | Fixed in PR #59: the README explains the 24 storage tests and gives the Docker commands |
| CON-3, CON-4 | Done 2026-12-18 with the owner's approval: six labels, and good first issues #62–#68 |

**A1 · Entry documents**
- CON-1 (`CONTRIBUTING.md`), CON-2 (code of conduct), CON-5 (small-change path), CON-6 (folder list), CON-7
  (`.env.example`)
- DOC-2 (public roadmap), STR-6 (code map), READ-3 (glossary), READ-2 (`.editorconfig` only), DEP-2 (clone tip)

**A2 · Docs that contradict the code**
- DOC-1 (note only), DOC-3, DOC-4, DOC-5, DOC-6, DOC-7, DOC-8, DOC-9
- STR-3 and DUP-4 (text only)

**A3 · Dead code and wrong comments**
- DEAD-1, DEAD-2, DEAD-4, DEAD-6 (the empty list only), READ-4, READ-5

**A4 · Tests and one bug**
- BUG-1 (with its test), TEST-1, TEST-3

**On GitHub (owner):** CON-3 (labels) and CON-4 (first issues).

Changes under `apps/server` or `packages` redeploy the game server when merged and cancel a hand in play. Put the server
parts of A3 and A4 in one merge, at a quiet time.

**Owner decisions needed:** the code of conduct contact, and what becomes of `STATUS.md`.

## List B · Restructure after the launch

In suggested order:

1. **DUP-1**, one set of payment rules. The duplication most likely to cause a real mistake.
2. **AI-3**, errors that leave a trace.
3. **STR-1**, split `Table`, one part per pull request: payments, shuffle rounds, settings text, client view.
4. **STR-2**, a route table for HTTP.
5. **READ-2**, a formatter, when no pull requests are open (needs an accepted decision).
6. **READ-1** and **DUP-3**, split `TableConsole.tsx` and share one responsive dialog.
7. **STR-5**, split the protocol file.
8. **TEST-2** and **TEST-6**, unit tests for browser logic and wider coverage reports.
9. **DEAD-5**, **DUP-5** and **AI-1**, engine and server simplifications.
10. **STR-3** and **DUP-4** (code): one deal order, and whether to share the fairness code.
11. **DEAD-3** and **BUG-2**, once the owner decides on the shortcut sheet and the deal animation.
12. **STR-6** and **DEP-2** (moves), **DEP-1**, **AI-2**, **DOC-1** (full API page), **READ-3** (comments, gradually).

Left as good first issues: STR-4, DUP-2, AI-4, TEST-4, TEST-5, READ-6.

Added 2026-12-18: **DEAD-2** (moved from list A, see its status), and a race in the existing
`apps/server/test/fairness-seeds.test.ts`. Its seed commitments get no reply, so the test can start a hand before the
server has a commitment. Fixed in PR #69 with the owner's approval, together with the unseeded property in
`evaluator.test.ts` that made engine coverage drift by one branch.
