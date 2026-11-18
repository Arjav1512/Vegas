# Contributing to Vegas

Vegas is "Stockfish, but for poker": private online poker with friends, plus a post-hand analysis engine and an AI coach that learns each player's style over time.

**Loop: Play → Remember → Analyze → Explain → Improve**

Thanks for helping build it. This guide explains how to contribute without breaking the rules the project depends on.

## Project Status

- **Phase 0 — Decisions.** There is no application code yet, and the repository is private.
- **Tech stack is TBD.** No language, framework, database, host, or vendor has been chosen. [ADR 0001](docs/adr/0001-language-for-engine-and-backend.md) proposes language options and is awaiting the owner.
- **There are no install, build, or test commands yet.** They will be added to this file in the same pull request that introduces the tooling, once `TD-001`, `TD-003`, and `TD-004` are `Accepted`.

Until Phase 0 is complete, contributions are documentation fixes, decision proposals, answers to open questions, and language-neutral test fixtures.

## Table of Contents

- [Read These First](#read-these-first)
- [Ground Rules](#ground-rules)
- [Invariants](#invariants)
- [Source Tags and Requirement IDs](#source-tags-and-requirement-ids)
- [What You Can Work On](#what-you-can-work-on)
- [Proposing a Technical Decision](#proposing-a-technical-decision)
- [Workflow](#workflow)
- [Commit Messages](#commit-messages)
- [Conventions](#conventions)
- [Rules Engine Guidelines](#rules-engine-guidelines)
- [Testing](#testing)
- [Pull Requests](#pull-requests)
- [Issues](#issues)
- [Security Issues](#security-issues)
- [AI Coding Agents](#ai-coding-agents)
- [License](#license)

## Read These First

| File | What it covers |
|---|---|
| `README.md` | Vision, status, roadmap |
| `AGENT.md` | Architecture v0.1, invariants, build order, working rules |
| `docs/PRD.md` | Full requirements with IDs, data models, API, roadmap, open questions |
| `docs/game-rules.md` | Canonical No-Limit Texas Hold'em rules for the engine |
| `docs/security.md` | Invariants, threat model, hidden-information rules, PR security checklist |
| `docs/technical-decisions.md` | Decision register, candidate options, ADR process |
| `docs/mvp-plan.md` | Phases, tasks, acceptance and exit criteria |
| `docs/design.md` | UI/UX design brief and open design questions |
| `docs/adr/` | Architecture decision records |
| `docs/architecture.svg` | Architecture diagram (source: `vegas_architecture.excalidraw`) |

If `docs/game-rules.md` and `docs/PRD.md` conflict, stop and ask the owner. Do not pick one.

## Ground Rules

1. **Propose, never choose.** The owner is the sole approver of stack, dependencies, and infrastructure. Do not add a language, framework, library, database, or vendor without a decision marked `Accepted`.
2. **The game engine owns live state. AI coaching is post-hand and advisory.** Analysis and coaching never read, write, or influence a live hand. No feature may give a player real-time assistance.
3. **Work phase by phase.** Do not start a phase until every exit criterion of the previous phase in `docs/mvp-plan.md` is checked.
4. **Do not resolve open questions.** Items tagged `OQ-n` belong to the owner. Implement behind a config flag or interface and list the question in your pull request.
5. **One task per pull request.** Keep changes small and scoped.
6. **Stop and ask** if a task seems to require weakening an invariant.

Scope reminders: v1 is No-Limit Texas Hold'em only and private rooms only. Real money is out of scope and would require legal review first (`OQ-1`).

## Invariants

These are hard gates. A change that weakens any of them will be rejected or escalated to the owner. Full details and verification methods are in `docs/security.md` §1.

| ID | Rule |
|---|---|
| INV-1 | The server is authoritative. Never trust client game state, cards, or action legality. |
| INV-2 | Hidden information stays hidden. No hole cards or deck state in other clients, logs, APIs, or analysis until the hand is over and reveal rules allow it. |
| INV-3 | The hand event log is append-only. Corrections are new events. |
| INV-4 | Every event and job carries a schema version. Old events stay replayable. |
| INV-5 | Analysis jobs are idempotent. |
| INV-6 | Live play never blocks on analysis, coaching, or any AI call. |
| INV-7 | Room access requires a valid, unexpired invite token or membership. |
| INV-8 | Analysis uses only the information the acting player had at decision time. |
| INV-9 | The coach never reveals opponent cards that were not shown at showdown. |
| INV-10 | The rules engine is pure and deterministic. |

## Source Tags and Requirement IDs

Statements in the docs carry a provenance tag. Respect it.

| Tag | Meaning | What to do |
|---|---|---|
| `[C]` | Confirmed | Implement as written |
| `[D]` | Derived from a confirmed item or standard NLHE rules | Implement; flag any conflict |
| `[A]` | Assumption, not yet approved | Implement behind config; list it in your pull request |
| `OQ-n` | Open question (`docs/PRD.md` §22) | Do not decide; keep it configurable |

Requirements use the format `<AREA>-<NNN>`, for example `ENG-017` or `SEC-005`. Areas: `INV`, `ENG`, `EVT`, `ROOM`, `AUTH`, `PROF`, `ANL`, `MEM`, `COACH`, `KB`, `UI`, `NFR`, `SEC`. Reference the relevant IDs in commits and pull requests.

## What You Can Work On

**Now (Phase 0 — Decisions):**

- Review the options in [ADR 0001](docs/adr/0001-language-for-engine-and-backend.md) or draft memos for other `Open` decisions in `docs/technical-decisions.md`.
- Fix errors, gaps, and contradictions in the docs.
- Raise or clarify open questions.
- Draft Phase 1 test fixtures as language-neutral data (JSON or YAML) from the test matrix in `docs/game-rules.md` §14. Each case lists config, seats and stacks, button, seed or fixed deck, actions, and the expected pots, winners, or errors.

**After Phase 0 exits (Phase 1 — Rules engine):**

Tasks 1.1 through 1.8 in `docs/mvp-plan.md`: cards and deck, hand evaluator, blinds and antes, betting and legal actions, streets and runout, pots and settlement, redaction (`viewFor`), and property tests.

Later phases follow the order in `docs/mvp-plan.md`. MVP is Phases 0–7.

## Proposing a Technical Decision

1. Open a **Decision proposal** issue, or copy `docs/adr/0000-template.md` to `docs/adr/NNNN-<slug>.md` with status `Proposed`.
2. Give at least two options with pros and cons, and set the decision's status to `Proposed` in the register in `docs/technical-decisions.md` §4.
3. The owner selects an option. The ADR's status becomes `Accepted` and its Decision section is filled in.
4. Update the decision register, `AGENT.md`, the architecture diagram and `docs/architecture.svg` (if architectural), and `docs/mvp-plan.md` (if scope changes).
5. To reverse a decision, write a new ADR and mark the old one `Superseded`.

Only `Locked` and `Accepted` decisions may be implemented. See `docs/adr/README.md` for the index.

## Workflow

1. Pick a task from the current phase in `docs/mvp-plan.md`, or open an issue describing what you want to change.
2. Create a branch from `main`:

   ```text
   <type>/<short-description>
   ```

   Types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `adr`.
   Examples: `docs/clarify-odd-chip-rule`, `adr/0002-repo-structure`, `feat/1.2-hand-evaluator`.

3. Plan first. List the files you will touch and the tests you will add.
4. Write failing tests, then the minimal code to pass them.
5. Run the full test suite.
6. Open a pull request against `main`. The pull request template fills in automatically.

## Commit Messages

- Keep commits small and scoped.
- Write a short imperative summary, then a body that explains **why**, not just what.
- Reference requirement, decision, or task IDs where they apply.

```text
Return uncalled bet before building side pots

Pots were built from raw contributions, so an unmatched river bet
inflated the last side pot. Returning it first matches
game-rules.md §9.2 and keeps chip conservation intact.

Refs: ENG-017, mvp-plan 1.6
```

## Conventions

These apply regardless of the stack that gets chosen.

| Topic | Convention |
|---|---|
| Chips | Integers only. No fractional chips anywhere. |
| Cards | Rank + suit: `Ah`, `Td`. Ranks `2–9 T J Q K A`, suits `c d h s`. |
| Bet amounts | Raise-to totals for the street, not increments. |
| IDs | Opaque and type-prefixed: `usr_`, `room_`, `hand_`, `inv_`, `rep_`, `evt_`. |
| Time | UTC, ISO-8601. |
| API | `/api/v1`, JSON, cursor pagination, error envelope `{error:{code,message,details}}`. |
| Versions | `schemaVersion`, `engineVersion`, `analysisVersion`, `coachVersion`, `promptVersion`, `jobVersion`. |

## Rules Engine Guidelines

The engine is the foundation of everything else, so the bar is high. `docs/game-rules.md` is the source of truth.

- **Pure module.** No network, storage, clock, logging, or global randomness.
- **Deterministic.** The same config, seats, button, RNG seed, and actions must produce identical states and events.
- **Injected randomness.** Tests use a seedable RNG. Production uses a CSPRNG. The test RNG must not be reachable in a production build.
- **Unbiased shuffle.** Fisher–Yates over the canonical deck order, with no modulo bias.
- **Immutable input.** Every transition returns a new state plus domain events.
- **`viewFor` is the only producer of client-facing state.** Never build a client payload any other way.
- **Illegal actions return a `RuleError`** and leave state unchanged.
- **Chip conservation** holds after every transition.

Never log or expose hole cards, burn cards, deck order, or seeds. Folded and mucked hands stay hidden forever.

## Testing

- Every rule change ships with tests. No exceptions.
- The engine must satisfy the mandatory test matrix in `docs/game-rules.md` §14, including blinds, action order, min and max bet bounds, incomplete raises, side pots, uncalled bets, split pots and odd chips, all nine hand categories, board plays, showdown order, and redaction.
- Property tests cover chip conservation and determinism across seeded random hands.
- Target at least 95% branch coverage for the rules engine.
- Use seeded randomness or fixed decks so every test is reproducible.
- Schema changes require a version bump, an upcaster, and a golden fixture.
- Fixtures are synthetic. Never commit real user data.

The full list of test layers and their gates is in `docs/PRD.md` §20.1.

## Pull Requests

The template in `.github/pull_request_template.md` loads automatically. Fill in the phase, task, requirement IDs, open questions touched, and assumptions implemented, then work through both checklists.

**Definition of Done**

- [ ] Tests cover new or changed behaviour, and the suite is green
- [ ] No invariant is weakened
- [ ] No unapproved dependency or infrastructure
- [ ] Schema changes are versioned, with an upcaster and fixture
- [ ] Docs are updated if an architecture decision changed (`AGENT.md`, diagram, PRD)
- [ ] No secrets, tokens, or real user data
- [ ] Commit messages explain why

**Security checklist** (`docs/security.md` §11)

- [ ] No client-trusted state, cards, or legality
- [ ] All client-facing game state goes through `viewFor`
- [ ] No hole cards, seeds, deck order, tokens, or secrets in logs, errors, or traces
- [ ] Every new endpoint or WebSocket message has schema validation, a rate limit, and an authorization test
- [ ] Analysis and report paths return 409 for live hands
- [ ] The engine is still pure (no I/O, no global RNG)
- [ ] The event log is still append-only

Documentation-only pull requests can mark items that don't apply as N/A.

## Issues

Blank issues are disabled. Choose the template that fits:

| Template | Use it for |
|---|---|
| Bug report | Behaviour that differs from the specs |
| Rules or docs discrepancy | Contradictions, gaps, or errors in the docs |
| Decision proposal | Options for a `TD-*` decision |
| Open question | Raising or answering an `OQ-*` item |

For game-logic bugs, include the table config, seats and stacks, button, RNG seed or fixed deck, and the full action sequence in card notation. Use only synthetic hands. Never paste real players' hole cards, seeds, or tokens.

## Security Issues

Do **not** open an issue for anything that could leak hidden information, predict the shuffle, bypass room access, or expose tokens or secrets. Follow [`SECURITY.md`](SECURITY.md) instead.

## AI Coding Agents

Agents follow the same rules as human contributors, plus the working rules in `AGENT.md` and `docs/PRD.md` §26. In short: read the docs before large changes, plan first, write tests first, add no dependencies, change no invariants, and never resolve an `OQ-n` yourself.

## License

By contributing, you agree that your contributions are licensed under the project's MIT License. See [`LICENSE`](LICENSE).
