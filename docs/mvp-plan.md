# mvp-plan.md — Vegas

> **Historical plan (2026-12-02).** Phases 0–6 (the MVP) are built, accounts (Phase 7) came early, and parts of Phase 9
> (high hand, session jackpot, presets, themes) too. Since the pilot went live (2026-12-09) work has been organised as
> delivery phases P1–P5 in `docs/STATUS.md` (persistence, deployment, accounts, lifetime ledger, open sign-up), which
> don't map one to one onto the phases below. The remaining phases (8 history and stats, 9 clubs and leaderboards) are
> still the candidates for what comes next; the owner picks.

> Execution plan. Read with `AGENT.md`, `PRD.md`, `game-rules.md`, `security.md`, `design.md`, `architecture.md`, `technical-decisions.md`.
> Goal of the order `[C]`: get NLHE playable with friends as early as possible, then add variants, home-game rules, accounts and records.

## 1. MVP Definition `[C]`

**MVP = Phases 0–6.** A friend group can open a link, play NLHE, PLO4, Pineapple and DBO with home-game rules on a polished table, settle up with the session ledger, and verify every hand. All MVP play is guest-style; accounts, history and clubs follow.

| In MVP (Phases 0–6) | After MVP (Phases 7–9) |
|---|---|
| Engine + four variants + home-game rules | Accounts, allowlist sign-up, lifetime ledger, guest → account |
| Event log, provably fair, verify page | Hand history, replayer, share links, export, personal stats |
| Tables, invites, guests, reconnect, host controls, buy-in approval | Clubs, leaderboards, jackpot, high hand, presets |
| Session ledger + settlement, chat | Green, blue and minimal dark themes |
| Full table UI in classic red, PWA, accessibility | |

## 1a. Walking Skeleton (2026-12-02) `[C]`

To get NLHE playable with friends as early as possible, a **walking skeleton** pulls a thin slice of Phases 1 and 3 forward. It is not a phase exit: every exit criterion in §3 still applies when those phases are done properly.

| Pulled forward | From | Delivered in the skeleton | Still owed by the phase |
|---|---|---|---|
| Engine core + NLHE | Phase 1 | Variant framework, NLHE rules, `viewFor`, `game-rules.md` §19.1–19.6 tests, 100k-hand property tests, coverage gate | A discard step in the engine, and 4-card hands played end to end (today the deal layout covers 3 and 4 hole cards and a two-board NLHE hand plays to a split; the engine itself refuses PLO4, PIN and DBO until Phase 5) |
| Tables, invites, guests | Phase 3 (3.1–3.3) | Create table, 128-bit hashed expiring invites, guest join with nickname (no age gate, RQ-61) | Host-approved seat reclaim on a new device; HTTP-only cookie instead of the per-tab `sessionStorage` token (`security.md` §4.3 deviation) |
| WebSocket play | Phase 3 (3.4) | `intentId` de-dup, `seq`, aliases, per-recipient `viewFor` snapshots | Delta frames (PRD §11.3) instead of full snapshots |
| Timers | Phase 3 (3.7) | Server-side action timer, check/fold on timeout, sit-out after 2 timeouts | Time bank |
| Seating | Phase 3 (3.6) | Sit with buy-in, post-to-play big blind, sit out/in, leave, buy in again when busted | Host approval of buy-ins, wait-for-BB option (rebuy limits dropped: RQ-44) |
| Reconnect | Phase 3 (3.11 partly) | Seat kept while disconnected; refresh restores the view | Recovery after a server restart (needs durable stores, TD-005–007) |
| Minimal UI | Phase 3 (3.12) | Table screen in landscape and portrait with the classic red look | Full Phase 4 design, themes, PWA, accessibility audit |
| Not in the skeleton | Phase 3 | — | Host controls (pause, blinds, stack adjustments, co-hosts, removal), session ledger and settlement, chat, session end and reveal |

## 1b. Table Experience (2026-12-02) `[C]`

Owner-requested work on `feat/table-experience` pulls more forward, after testing the skeleton:

| Pulled forward | From | Content |
|---|---|---|
| Create-table validation, no max buy-in (RQ-44) | Phase 3 | Inline validation; unlimited rebuys between hands |
| Table feel | Phase 4 (4.2–4.4, 4.9 partly) | Large readable layout, original card back, chip movement, deal/flip/fold/winner animations, Web Audio sounds, emoji reactions, personal settings (`design.md` §4, §10) |
| Home-game rules | Phase 6 (all) and Phase 9 (high hand, session-only jackpot) | Engine first with test-matrix entries, then table settings and rule UI (RQ-45–RQ-49) |
| Minimal session end, co-hosts, time bank, notices feed | Phase 3 (3.1, 3.7, 3.8 partly) | RQ-46, RQ-47, RQ-48 |
| Playwright end-to-end tests | Phase 4 (4.4 partly) | 2- and 3-context browser tests in CI (TD-020) |
| Session ledger with settlement | Phase 3 (3.9) | Live ledger from the event log, CSV, settlement after End session |
| PLO4, Pineapple, Double Board Omaha | Phase 5 (all) | Engine first with test-matrix and property tests, then the UI |
| Table colours, deck themes, visual polish (2026-12-03) | Phase 4 (4.1) and Phase 9 (9.7) | Per-viewer felts Classic Red (default), Green, Blue, Black and Minimal dark; red, blue, green and black card backs with "Match deck to table" (default on); a per-theme token system; "Table & deck" picker with a live preview and a quick button on the table; all free. Playwright screenshots of every felt × deck combination, plus contrast checks |

Order on the branch (revised by the owner 2026-12-03): (c) seating and action area → **1** decision controls redesign and layout fixes → **2** ledger → **3** game rules and the settings window (the former (f) and (g)) → **4** variants PLO4, Pineapple, Double Board Omaha (Phase 5 pulled forward). Recorded sounds (d) wait for the owner's approval of the sound picks; themes follow them. Playwright is set up in step 1 (TD-020) and every step adds end-to-end tests.

Full phase exit criteria still apply later.

## 1c. Game Features (2026-12-04) `[C]`

Owner-requested work on `feat/game-features` (branched from `feat/table-experience`). A full visual redesign (the "Counter" design system) comes later, so features are built with clean, usable UI in the current style, and game and UI logic stay out of the components (server messages, state and pure helpers in their own modules, thin components). Table colours, deck themes and visual polish move to the redesign; recorded sounds wait for the owner's approval of the picks.

| Step | Content | Status |
|---|---|---|
| 1 | Ledger: live for everyone from the Menu, zero-sum total row, money timeline, CSV; final ledger and settlement after End session; derived from the event log (rebuild == incremental) | Done |
| 2 | Menu and table management: Players tab (stacks, status, edit stack with audit, make co-host, remove), live log (host setting, banner), player chat (rate limited, mute, guest toggle), reliable reactions (server grace of 300 ms for network jitter against the client's 2 s cooldown) | Done |
| 3 | Game rules in the engine and the settings window (Players / Game / Preferences, "Update on next hand", presets in the host's browser) | Done (engine 0.2.0; `game-rules.md` §19.10–19.11 and modifier property tests) |
| 4 | PLO4, Pineapple, Double Board Omaha in the engine and the UI | Done (engine 0.3.0; `game-rules.md` §19.7–19.9 and 100,000-hand property tests per variant) |
| 5 | Age checkbox: already removed everywhere (RQ-61); nothing left to remove | Done |

## 2. Milestones

| Milestone | Phase | Outcome | Users |
|---|---|---|---|
| M0 Decisions | 0 | Language, repo and test tooling accepted; skeleton and CI | Owner |
| M1 Engine | 1 | Variant framework + NLHE, test matrix green | — |
| M2 Log + Fairness | 2 | Event log, replay identity, fairness module, verifier core | — |
| M3 Playable | 3 | Live NLHE with friends on a minimal UI | Internal alpha |
| M4 Friends beta | 4 | Full classic-red table, PWA, verify page (NLHE only) | Friends beta |
| M5 Variants | 5 | PLO4, Pineapple, DBO live | Friends beta |
| M6 Home rules | 6 | RIT, bomb pots, 7-2, rabbit hunt, show cards = **MVP** | Friends beta |
| M7 Accounts | 7 | Allowlist sign-up, lifetime ledger, guest → account | Friends |
| M8 Records | 8 | History, replayer, share, export, stats | Friends |
| M9 Clubs | 9 | Clubs, leaderboards, jackpot, high hand, presets, themes | Friends |

Rule: do not start a phase until the previous phase's exit criteria are all checked.

---

## 3. Phases

### Phase 0 — Decisions (blocking)
Scope: only what Phase 1 needs.
- [x] Old plan archived at tag `archive/old-plan-v0.1`; new docs written (this branch)
- [x] Owner decides ADR 0001 (TD-001 / TD-002): TypeScript end-to-end
- [x] ADRs written and accepted for TD-003 (ADR 0002) and TD-004 (ADR 0003)
- [x] Repo skeleton, linter, test runner, engine purity check and test-RNG-unreachable check
- [x] CI on every push and PR: `pnpm lint`, `pnpm typecheck`, `pnpm test` (GitHub Actions, actions pinned to commit SHAs, Node from `.nvmrc`, frozen lockfile)
- [ ] GitHub settings: branch protection on `main` (PR + green CI, no force push), labels (`adr`, `open-question`, `phase-n`, `invariant`, `security`, `fairness`), milestones M0–M9, secret scanning
- [ ] Recommended: Phase 1 fixtures drafted as language-neutral data from `game-rules.md` §19.1–19.6
- **Exit:** every TD with `Blocking: Phase 0` or `Phase 1` is `Accepted`.

### Phase 1 — Engine core + NLHE
| Task | Output | Acceptance |
|---|---|---|
| 1.1 Cards, deck, `Rng` interface, test RNG, unbiased `uniformInt`, Fisher–Yates | Deck module | §19.1 deck tests |
| 1.2 Variant framework: `VariantSpec`, `HandModifiers`, deal order for N hole cards and B boards, deck capacity | Framework | §19.1 framework tests, with PLO4/PIN/DBO specs defined as data (not yet enabled) |
| 1.3 Evaluator `ANY_FIVE` + hand names; interface ready for `EXACTLY_TWO_PLUS_THREE` | Evaluator | §19.5 (Hold'em items) |
| 1.4 `newHand`, forced bets, extra BB posts, button, heads-up | Hand setup | §19.2 |
| 1.5 No-limit betting, `legalActions`, `apply`, `pendingInputs`, timeout | Betting | §19.3 |
| 1.6 Streets, runout, showdown order, muck | Flow | §19.4 |
| 1.7 Pots: side pots, uncalled, portions (runs × boards) generic, odd chips, conservation | Settlement | §19.4 + portion unit tests with synthetic runs/boards |
| 1.8 `viewFor` | Redaction | §19.6 |
| 1.9 Properties: conservation, determinism, replay (100k NLHE hands) | Property suite | §19.12 for NLHE |
- **Exit:** `game-rules.md` §19.1–19.6 and §19.12 (NLHE) green; ≥ 95% branch coverage; zero I/O imports in the engine; the framework provably handles 4 hole cards, a discard step and 2 boards in unit tests even though only NLHE is enabled.

### Phase 2 — Event log, replay, fairness
Requires TD-007, TD-013, TD-014 `Accepted`.
| Task | Acceptance |
|---|---|
| 2.1 Event envelope; table-session and hand event types at `schemaVersion = 1` | Schema / contract tests |
| 2.2 Append-only writer; `(streamId, seq)` unique and gapless | Duplicate and gap rejected; no UPDATE/DELETE path |
| 2.3 Replay function (events → engine → final state) | Replay equals stored state on all fixtures |
| 2.4 Upcaster framework | Dummy v0 → v1 fixture replays identically |
| 2.5 Restricted fields (`SEAT_PRIVATE`, `SYSTEM_RESTRICTED`) encrypted per TD-014 | Restricted fields unreadable without the service identity |
| 2.6 Fairness module: commitments, key derivation, keyed generator, reveal bundle | Published test vectors pass |
| 2.7 Verifier core (pure): bundle + locally stored commitments + seen cards → per-hand result | Verified / mismatch / server-only / seed-missing fixtures |
| 2.8 Projection framework + session ledger + settlement projection | Ledger zero-sum property; settlement minimality exhaustive for n ≤ 8 |
- **Exit:** replay identity on all fixtures; fairness vectors and verifier fixtures green; ledger rebuild == incremental.

### Phase 3 — Live NLHE (internal alpha)
Requires TD-005, TD-006, TD-008, TD-009, TD-010, TD-011, TD-015, TD-019 `Accepted`; `OQ-2`, `OQ-3`, `OQ-4` answered or defaults confirmed.
| Task | Acceptance |
|---|---|
| 3.1 Tables and sessions: lifecycle, settings next hand, session end (host, 30 min idle) | State-machine tests |
| 3.2 Invites: create, preview, join, revoke, TTL | Expired, forged, revoked rejected |
| 3.3 Guest identity: nickname, guest token, reconnect, host-approved reclaim | Guest token tests; reclaim revokes old token |
| 3.4 WebSocket protocol (`PRD.md` §11.3): `intentId` de-dup, `seq`, aliases, per-recipient `viewFor` | Contract tests; redaction snapshots per recipient |
| 3.5 Fairness protocol live: commit, commit close, reveal, pipelining, missing seeds | Protocol tests; ≤ 300 ms at hand start (NFR-003) |
| 3.6 Seating: buy-in, approval, rebuy rules, wait-for-BB / post, sit out/in, leave = cash out | Integration tests |
| 3.7 Timers: action timer, time bank, timeout, auto sit-out after 2 | Timer tests with a fake clock |
| 3.8 Host controls: approvals, pause, blinds, adjust stack (audited), remove, co-hosts, transfer, mute | Authorization matrix tests |
| 3.9 Session ledger + settlement live; session summary and reveal at end | Ledger matches fixtures; reveal only after end, participants only |
| 3.10 Chat (live state only, deleted at end) | Chat tests; no hand data in chat |
| 3.11 Recovery: snapshots + log replay on restart | Kill server mid-hand → resumes ≤ 10 s |
| 3.12 Minimal table UI, both layouts (`design.md` §14) | Renders only server legal actions |
| 3.13 Anti-HUD checks: no history endpoints for live sessions, alias-only frames | Contract tests |
- **Exit:** 6 users × 100 hands with forced disconnects and a server restart, zero invariant violations; NFR-001 met in staging; log-scrub test green.

### Phase 4 — Full table UI (friends beta, NLHE)
Requires TD-017 `Accepted`; `OQ-8` answered or default confirmed.
| Task | Acceptance |
|---|---|
| 4.1 Theme token system and classic red theme (`design.md` §8) | Swapping token sets changes no layout (snapshot test) |
| 4.2 Table anatomy: felt, rail, wordmark, background, seats, cards, chips, pot, board, dealer button, hero glow, timer bar | Design review against `design.md` §4 |
| 4.3 Action bar with clamped presets, raise controls, confirmations, advance actions | Unit tests for clamping; usability check on phones |
| 4.4 All NLHE table states (`design.md` §6) in both layouts | Visual regression snapshots |
| 4.5 Chat panel (desktop) and sheet with unread dot (mobile) | UI tests |
| 4.6 PWA: manifest, icons, splash, app-shell caching | Installable on iOS and Android browsers and desktop |
| 4.7 Accessibility: four-colour deck, text alternatives, keyboard, screen-reader announcements, reduced motion | Audit passes WCAG 2.1 AA (`design.md` §11) |
| 4.8 Verify page and fairness explainer, disclosure banners | Verifier runs in the browser on real sessions; mismatch fixture shows clearly |
| 4.9 Sounds (original set) and motion | Reduced motion removes animation |
- **Exit:** friends beta runs ≥ 3 real sessions; 100% of hands verify; accessibility audit green; NFR-011 met.

### Phase 5 — PLO4, Pineapple, DBO
| Task | Acceptance |
|---|---|
| 5.1 Pot-limit betting structure | `game-rules.md` §19.7 |
| 5.2 Omaha evaluator (`EXACTLY_TWO_PLUS_THREE`) | §19.5 Omaha items |
| 5.3 PLO4 enabled end-to-end (engine → protocol → UI 4-card fans) | Integration tests |
| 5.4 Pineapple discard step (engine, protocol `DISCARD`, timeout, UI) | §19.8 |
| 5.5 DBO: two boards end-to-end, split per board, UI stacked boards | §19.9 |
| 5.6 Variant selection in table settings; variant shown in table info | UI tests |
| 5.7 Property suites per variant | §19.12 per variant |
- **Exit:** §19.5, §19.7–19.9 and §19.12 green for every variant; each variant played ≥ 200 hands in beta with zero invariant violations.

### Phase 6 — Home-game rules (= MVP)
| Task | Acceptance |
|---|---|
| 6.1 Run it twice (decision state, second run, portions, UI vote and rows) | §19.10 RIT items |
| 6.2 Bomb pots (manual and every N hands, double board in any variant, UI banner) | §19.10 bomb items |
| 6.3 7-2 bounty (qualification, post-hand show, payments, UI) | §19.10 7-2 items |
| 6.4 Rabbit hunt (post-hand, capacity check, UI) | §19.10 rabbit items |
| 6.5 Show cards (any subset, post-hand window) | §19.10 show items |
| 6.6 Post-hand window and `HAND_CLOSED` | Projections read `HAND_CLOSED` only |
| 6.7 Host settings for home-game rules; rules shown in table info | UI tests |
| 6.8 Property suites with modifiers | §19.12 modifier combinations |
- **Exit:** §19.10 and §19.12 green; beta sessions use each rule; ledger stays zero-sum with bounties. **MVP done.**

### Phase 7 — Accounts, lifetime ledger, guest → account
Requires TD-012 `Accepted`; `OQ-1`, `OQ-5`, `OQ-7` answered.
| Task | Acceptance |
|---|---|
| 7.1 Sign-in per TD-012; revocable sessions | Sign-out invalidates server-side |
| 7.2 `SignupPolicy` with allowlist; admin management | Non-allowlisted rejected; switching to `OPEN` is config only (test) |
| 7.3 Profile and preferences (avatar, theme, deck) | Validation tests |
| 7.4 Guest → account mid-session (`GUEST_LINKED_ACCOUNT`) | Session records move; earlier sessions never linked |
| 7.5 Lifetime ledger projection and screen | Fixture values match; rebuild == incremental |
| 7.6 Tables that require sign-in | `GUESTS_NOT_ALLOWED` tests |
| 7.7 Account deletion per `OQ-5` | Deletion tests |
- **Exit:** authorization matrix green for account roles; allowlist enforced; lifetime ledger correct across ≥ 10 fixture sessions.

### Phase 8 — History, replayer, share, export, stats
Requires TD-016, TD-018 `Accepted`.
| Task | Acceptance |
|---|---|
| 8.1 Hand history index and list (accounts) | Cursor pagination; `409 SESSION_LIVE` for live sessions |
| 8.2 Replayer (shared table rendering, perspective redaction) | No unrevealed opponent cards in any frame |
| 8.3 Share links (create, anonymize, revoke, public page) | Shown cards only; revoked links 404 |
| 8.4 Export: PokerStars text (NLHE, PLO4), Vegas JSON (all), best-effort text (PIN, DBO) | Golden-file tests; PokerStars files parse in common trackers `[A]` |
| 8.5 Stats projection: VPIP, PFR, 3-bet %, BB/100, session graph | Fixture values match |
| 8.6 All-in EV (TD-016) | Seeded, deterministic; known spots match reference values |
| 8.7 Stats page (self only) | Authorization tests: never visible to others |
- **Exit:** HIST and STAT requirements pass; stats only include ended sessions.

### Phase 9 — Clubs, leaderboards, jackpot, high hand, presets, themes
`OQ-6` answered.
| Task | Acceptance |
|---|---|
| 9.1 Clubs: create, roles, invites, defaults, logo in felt | Authorization tests |
| 9.2 Club session history | Projection tests |
| 9.3 Seasons and leaderboards (guests excluded) | Fixture values match |
| 9.4 Jackpot: drop, qualification, payout, carryover, ad-hoc pro-rata return | §19.11; ledger reconciles with jackpot line |
| 9.5 High hand of the night | §19.11 |
| 9.6 Table presets | CRUD tests |
| 9.7 Green, blue and minimal dark themes | Visual regression across §7 matrix; contrast checks |
- **Exit:** CLUB and JACK requirements pass; all four themes pass the accessibility checklist.

---

## 4. Repo Layout `[C]` (ADR 0002)

```text
/docs                 PRD, rules, security, design, architecture, decisions, plan, adr/
/packages/engine      pure rules engine (no I/O, no RNG implementation)
/packages/protocol    REST + WebSocket message types and validators
/apps/server          API + Identity, Table Service (later: projection workers)
/apps/web             React + Vite client (table, later: verify page, PWA)
/tests                repo-level tooling tests (lint guards)
```

Planned additions when their phase starts: `/packages/fairness` (Phase 2), `/assets` with provenance (Phase 4), `/tests/fixtures` golden hands and fairness vectors.

---

## 5. Working With Claude Code

### 5.1 Task prompt template
```text
Phase: <n>  Task: <id> <name>
Requirements: <IDs, e.g. ENG-002, FAIR-001>
Read: game-rules.md §<x>, security.md §<y>, PRD §<z>
Do:
1. Plan first. List files to touch and tests to add.
2. Write failing tests first.
3. Implement minimal code to pass.
4. Run the full test suite.
Constraints: no new dependencies; no invariant changes; open questions stay configurable.
Done when: acceptance in mvp-plan.md task <id> passes.
```

### 5.2 Agent rules (summary)
1. One task per session/PR. Small commits; messages explain *why*.
2. Never pick a stack, dependency or vendor without an `Accepted` TD.
3. Never resolve an `OQ-*`; implement behind config and list it in the PR.
4. Stop and ask if a task would weaken any invariant (`security.md` §1).
5. Schema change → version bump + upcaster + fixture.
6. Update docs when a decision changes them.

### 5.3 Definition of Done (every PR)
- [ ] Tests for new or changed behaviour; suite green
- [ ] No invariant weakened
- [ ] No unapproved dependency or infrastructure
- [ ] Schema changes versioned with upcaster + fixture
- [ ] Docs updated if architecture or a decision changed
- [ ] No secrets, tokens or real user data
- [ ] `security.md` §11 checklist passed

---

## 6. Risks

| Risk | Mitigation |
|---|---|
| Engine rule bugs (side pots, pot-limit, portions) | Test matrix + property tests per variant before going live |
| Variant framework too NLHE-shaped | Phase 1 exit requires unit tests for 4 hole cards, discards and 2 boards |
| Hidden-information leak | `viewFor` single path, per-recipient snapshots, log-scrub tests |
| Fairness protocol latency | Pipelined commits; reveal inside the countdown; NFR-003 measured in Phase 3 |
| Verifier mismatch from version drift | One shared implementation (ADR 0001); `engineVersion` and `fairnessVersion` pinned per hand |
| HUD scraping | Anti-HUD measures (`security.md` §7); accept that prevention is partial |
| Guest-hosted tables abused during MVP | `OQ-2` platform switch; rate limits |
| Realistic visuals too heavy for low-end phones | NFR-011 budget; TD-008 options; reduced-detail fallback |
| Scope creep | Non-goals in `PRD.md` §4.2; open questions owner-gated |
