# mvp-plan.md — Vegas

> Execution plan for building Vegas with Claude Code. Follows the build order in `AGENT.md` and phases in `PRD.md` §21.
> Read with: `AGENT.md`, `PRD.md`, `game-rules.md`, `security.md`, `technical-decisions.md`.

## 1. MVP Definition `[A]` (owner to confirm)

**MVP = Phases 0–7.** A friend group can create a private room, play NLHE, replay hands, and receive grounded post-hand analysis + coach reports (LLM or template mode) with tracked leaks.

| In MVP | Post-MVP |
|---|---|
| Rules engine, event log, rooms, invites, WS play, reconnect | Theory/terminology/history library (Phase 8) |
| Accounts, profiles, hand history, replay, basic stats | Solver integration (Phase 9) |
| Post-hand analysis (pot odds, equity, SPR, position) | Variants beyond NLHE (`OQ-3`) |
| Player memory, leaks, strengths, trends | Public lobbies (`OQ-2`), native apps (`OQ-12`) |
| Coach reports + next-step training (template fallback) | Real money — out of scope (`OQ-1`) |

## 2. Milestones

| Milestone | Phases | Outcome | Users |
|---|---|---|---|
| M0 Decisions | 0 | Language + repo + test tooling approved, repo skeleton, CI (stores deferred) | Owner |
| M1 Engine | 1 | Pure NLHE engine, full test matrix green | — |
| M2 Event Log | 2 | Append-only log, replay identity | — |
| M3 Playable | 3 | Rooms, invites, WS play, reconnect, minimal table UI | Internal alpha |
| M4 Accounts | 4 | Auth, profiles, history, replay, basic stats | Friends beta |
| M5 Analysis | 5 | Post-hand features + classification | Friends beta |
| M6 Memory | 6 | Trends, leaks, strengths, dashboard data | Friends beta |
| M7 Coach | 7 | Grounded coach reports + training = **MVP** | Friends beta |

Rule: do not start a phase until the previous phase's exit criteria are all checked.

---

## 3. Phase Breakdown

### Phase 0 — Decisions (blocking)
Scope: only what Phase 1 needs. The rules engine is pure (no I/O), so store, auth and hosting decisions wait for the phase that first needs them (`Blocking` column in `technical-decisions.md` §4).
- [x] Repo cleanup: LICENSE, `.gitignore`, `CLAUDE.md` imports, `SECURITY.md`, PR/issue templates, CODEOWNERS, `docs/adr/`, rendered diagram
- [ ] Owner answers `OQ-1`, `OQ-3`, `OQ-4`, `OQ-6`, `OQ-13`, `OQ-21` (language and repo tooling)
- [x] Options memo for language: ADR 0001 (`Proposed`)
- [ ] Owner decides ADR 0001 (TD-001/TD-002); ADRs written for TD-003 (repo structure) and TD-004 (test tooling)
- [ ] TD-020 (game rules: `OQ-4`, `OQ-6`, `OQ-13`) and TD-022 (play money: `OQ-1`) recorded
- [ ] Repo skeleton, formatter, linter, test runner, CI with engine-purity check (owner-approved tools only)
- [ ] GitHub settings: branch protection on `main` (PR + green CI, no force push), labels (`adr`, `open-question`, `phase-n`, `invariant`, `security`), milestones M0–M7, secret scanning
- [ ] Recommended: Phase 1 fixtures drafted as language-neutral data from `game-rules.md` §14
- **Exit:** every TD marked `Blocking: Phase 0` or `Phase 1` is `Accepted`.
- **Deferred out of Phase 0:** `OQ-22` stores (TD-005…TD-009, decided before Phases 2–5), `OQ-9` sign-in (TD-012, before Phase 4), hosting (TD-013, before Phase 3).

### Phase 1 — Rules engine
| Task | Output | Acceptance |
|---|---|---|
| 1.1 Card + deck + injected RNG | Card type, encoding, Fisher–Yates | Seeded shuffle reproducible |
| 1.2 Hand evaluator | 7-card evaluator | All 9 categories, kickers, wheel |
| 1.3 Hand state + blinds/antes | `newHand` | Blind tests incl. heads-up, short stacks |
| 1.4 Betting + legal actions | `legalActions`, `apply` | Min/max, incomplete raise, reopen rules |
| 1.5 Streets + runout | Street transitions | Action order tests |
| 1.6 Pots + settlement | Side pots, uncalled, splits, odd chip | `game-rules.md` §10 examples |
| 1.7 Redaction | `viewFor` | No leakage snapshot tests |
| 1.8 Property tests | Conservation, determinism | 100k hands clean |
- **Exit:** `game-rules.md` §14 all green; zero I/O imports in engine module.

### Phase 2 — Hand event schema + log
| Task | Acceptance |
|---|---|
| 2.1 Event envelope + 11 types at `schemaVersion=1` | Schema/contract tests |
| 2.2 Append-only writer, `(handId, seq)` unique, gapless | Duplicate + gap rejected; no UPDATE/DELETE path |
| 2.3 Replay function | Replay = stored final state on all fixtures |
| 2.4 Upcaster framework | Dummy v0→v1 fixture replays identically |
| 2.5 Restricted fields | Hole cards/seed encrypted or restricted (`security.md`) |
- **Exit:** EVT-001…010 pass.

### Phase 3 — Rooms, invites, WebSocket play
| Task | Acceptance |
|---|---|
| 3.1 Room lifecycle `OPEN/ACTIVE/PAUSED/CLOSED` | State-machine tests |
| 3.2 Seating, ready, start, auto-next-hand (5 s) | Integration tests |
| 3.3 Invites: create/preview/accept/revoke, TTL | Expired/forged/revoked rejected |
| 3.4 WS protocol (PRD §11.3), `intentId` de-dup, `seq` | Contract tests; duplicate intent applied once |
| 3.5 Server-side timers, TIMEOUT, sit-out after 2 | Timer tests |
| 3.6 Reconnect `RESUME {lastSeq}` + snapshot | Forced-disconnect tests |
| 3.7 Live state snapshots + crash recovery | Kill server mid-hand → resumes ≤ 10 s |
| 3.8 Minimal table UI | Renders only server `legalActions` |
- **Exit:** 6 users × 100 hands with forced disconnects, zero invariant violations, NFR-001 met in staging.

### Phase 4 — Accounts, profiles, history, replay
| Task | Acceptance |
|---|---|
| 4.1 Auth per `OQ-9`, revocable sessions | Sign-out invalidates server-side |
| 4.2 Rate limits per user + IP | `RATE_LIMITED` tests |
| 4.3 Profile CRUD | Validation tests |
| 4.4 Hand list (paginated, filters) | Cursor pagination tests |
| 4.5 Replay viewer from event log, viewer perspective | No unrevealed opponent cards |
| 4.6 Basic stats: VPIP, PFR, BB/100 | Fixture-computed values match |
| 4.7 Authz matrix | Member/owner/participant tests green |
- **Exit:** AUTH + PROF pass; load test NFR-007.

### Phase 5 — Post-hand analysis
| Task | Acceptance |
|---|---|
| 5.1 Job queue + reconciler + DLQ (max 5 retries) | Enqueue failure never blocks hand |
| 5.2 Decision-time information set builder | Masking test (INV-8) |
| 5.3 Features: pot odds, SPR, MDF, position, effective stack | ≥ 20 hand-computed fixtures |
| 5.4 Equity estimator (Monte Carlo + exact river) with CI | AA vs KK ≈ 0.82 ±1%; seeded |
| 5.5 Baseline v1 per `OQ-5` + classification + confidence | `UNCLEAR` for unsupported spots |
| 5.6 `/hands/{id}/analysis` (409 if live) | Endpoint tests |
- **Exit:** PRD §12.4 green; chaos test proves INV-6; p95 ≤ 60 s.

### Phase 6 — Player memory + trends
| Task | Acceptance |
|---|---|
| 6.1 Metrics (PRD §14.2) + windows | Fixture values match |
| 6.2 Sample thresholds (PRD §14.3) | Below-threshold hidden/badged |
| 6.3 Leak/strength detection + progress trends | Rule tests |
| 6.4 Rebuild from scratch | Rebuild == incremental |
| 6.5 Dashboard data endpoints | `/me/stats`, `/me/trends` |
- **Exit:** MEM-010…016 pass.

### Phase 7 — AI coach
| Task | Acceptance |
|---|---|
| 7.1 Coach input set (PRD §13.2) only | No raw events, no opponent private data |
| 7.2 Template-mode renderer | Valid report with LLM disabled |
| 7.3 LLM adapter per `OQ-15` (optional) | Behind interface; cached per version key |
| 7.4 Grounding validator (numbers + hidden cards) | Rejects ungrounded output |
| 7.5 Retry once → template fallback | E22 test |
| 7.6 Next-step training from top 3 leaks | Drill schema tests |
| 7.7 `REPORT_READY` only after `COMPLETED` | 409 on live hand |
- **Exit:** PRD §13.6 green; 0 ungrounded numbers across 200 fixtures. **MVP done.**

---

## 4. Proposed Repo Layout `[A]` (language-neutral; confirm in TD-003)

```text
/docs
  PRD.md  game-rules.md  mvp-plan.md  security.md  technical-decisions.md
  /adr            # one file per accepted decision
/engine           # pure rules engine (no I/O)
/events           # event schemas, upcasters, replay
/room             # room service, WS, timers, reconnect
/api              # HTTPS API + identity
/analysis         # analysis jobs, features, equity, baseline
/memory           # stats, trends, leaks
/coach            # coach, validator, templates
/client           # UI
/tests/fixtures   # golden hands per schema version
```

---

## 5. Working With Claude Code

### 5.1 CLAUDE.md imports
```text
@AGENT.md
@docs/PRD.md
@docs/game-rules.md
@docs/mvp-plan.md
@docs/security.md
@docs/technical-decisions.md
```

### 5.2 Task prompt template
```text
Phase: <n>  Task: <id> <name>
Requirements: <REQ IDs, e.g. ENG-012, ENG-013>
Read: game-rules.md §<x>, PRD §<y>
Do:
1. Plan first. List files to touch and tests to add.
2. Write failing tests first.
3. Implement minimal code to pass.
4. Run full test suite.
Constraints: no new dependencies; no invariant changes; open questions stay configurable.
Done when: acceptance in mvp-plan.md task <id> passes.
```

### 5.3 Agent rules (summary)
1. One task per session/PR. Small commits, message explains *why*.
2. Never pick stack, dependency or vendor without an `Accepted` TD.
3. Never resolve an `OQ-*`; implement behind config/interface and list it in the PR.
4. Stop and ask if a task would weaken any invariant (`security.md` §1).
5. Schema change → version bump + upcaster + fixture.
6. Update docs when a decision changes them.

### 5.4 Definition of Done (every PR)
- [ ] Tests for new/changed behaviour; suite green
- [ ] No invariant weakened
- [ ] No unapproved dependency/infra
- [ ] Schema changes versioned with upcaster + fixture
- [ ] Docs updated if architecture/decision changed
- [ ] No secrets, tokens or real user data
- [ ] `security.md` §11 checklist passed

---

## 6. Risks

| Risk | Mitigation |
|---|---|
| Engine rule bugs (side pots, reopen) | Test matrix + property tests before Phase 3 |
| Hidden-info leak | `viewFor` single path + snapshot + log-scrub tests |
| Analysis blocks play | One-way queue, chaos tests |
| Coach hallucinated numbers | Grounding validator + template fallback |
| Weak baseline → bad advice | Confidence labels, `UNCLEAR`, advisory language |
| Scope creep | Post-MVP list above; OQs owner-gated |
