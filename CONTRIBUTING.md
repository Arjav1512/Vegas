# Contributing to Vegas

Vegas is private online poker for home games: guest or account play, four variants, home-game rules, a provably fair shuffle, an honest ledger and a warm casino table. Play money only.

Thanks for helping build it. This guide explains how to contribute without breaking the rules the project depends on.

## Project Status

- **Phase 0 — Decisions**, with a walking skeleton in progress. The repository is private.
- **Stack accepted:** TypeScript end-to-end, pnpm monorepo, Node.js + `ws`, React + Vite, Vitest + fast-check, in-memory storage for now ([ADR 0001](docs/adr/0001-language-for-engine-and-backend.md), [0002](docs/adr/0002-monorepo-runtimes-and-interim-storage.md), [0003](docs/adr/0003-test-tooling-and-purity-guards.md)). Anything else needs the owner's approval.

## Setup and Commands

Requirements: Node.js `>= 22.12` (see `.nvmrc`) and pnpm 11 (`corepack enable` or `npm i -g pnpm@11.18.0`).

```bash
pnpm install          # installs exact pinned versions from pnpm-lock.yaml
pnpm dev              # starts apps/server (:8787) and apps/web (:5173)
pnpm lint             # ESLint, including the engine purity and test-support guards
pnpm typecheck        # tsc in every package
pnpm test             # Vitest (unit, property, integration, lint-guard tests)
pnpm test:coverage    # engine coverage report
pnpm check            # lint + typecheck + test; run before every commit
```

CI (`.github/workflows/ci.yml`) runs `pnpm lint`, `pnpm typecheck` and `pnpm test` on every push and pull request, installing with `--frozen-lockfile`. Actions are pinned to full commit SHAs; update a pin only to a release at least 7 days old.

Adding a dependency: get the owner's approval first, add it with an exact version (`.npmrc` sets `save-exact`), and respect the 7-day release-age rule in `pnpm-workspace.yaml` (ADR 0002).

## Read These First

| File | What it covers |
|---|---|
| `AGENT.md` | Principles, invariants summary, build order, working rules |
| `docs/PRD.md` | Requirements with IDs, flows, data model, API, edge cases, open and resolved questions |
| `docs/game-rules.md` | Rules for every variant and home-game rule; mandatory test matrix (§19) |
| `docs/security.md` | Invariants, identity, provably fair protocol, anti-HUD, PR security checklist |
| `docs/design.md` | Table design, layouts, states, themes, accessibility |
| `docs/architecture.md` | Components and data flow |
| `docs/technical-decisions.md` | Decision register, candidate options, ADR process |
| `docs/mvp-plan.md` | Phases, tasks, acceptance and exit criteria |

If two documents conflict, stop and ask the owner. Do not pick one.

## Ground Rules

1. **Propose, never choose.** No language, framework, library, database or vendor without a decision marked `Accepted`.
2. **Server authoritative, pure engine, `viewFor` only.** See `AGENT.md`.
3. **Fair table.** Never add anything that gives a player information during a hand beyond what a real table shows: no HUD, equity, odds, strength labels, opponent stats, or machine-readable hand log.
4. **Work phase by phase.** Do not start a phase until the previous phase's exit criteria in `docs/mvp-plan.md` are checked.
5. **Do not resolve open questions.** `OQ-n` items belong to the owner. Implement behind config and list the question in your pull request.
6. **One task per pull request.** Keep changes small.
7. **Stop and ask** if a task seems to require weakening an invariant.
8. **Play money only.** Never add currency, payments or prizes.

## Invariants

Hard gates; full text and verification in `docs/security.md` §1.

| ID | Rule |
|---|---|
| INV-1 | Server authoritative |
| INV-2 | Hidden information stays hidden (session-end reveal to participants is the only exception) |
| INV-3 | `viewFor` is the only producer of client-visible hand state |
| INV-4 | Append-only event log; history, ledger and stats derived from it |
| INV-5 | Versioned events; old events replayable |
| INV-6 | Pure, deterministic engine |
| INV-7 | Table access needs a valid invite or existing seat or membership |
| INV-8 | No in-hand assistance |
| INV-9 | No machine-readable hand log during play |
| INV-10 | No single party controls the deck |
| INV-11 | Integer chips, conserved |
| INV-12 | Play money only |
| INV-13 | Live play never blocks on non-live work |

## Source Tags and IDs

| Tag | Meaning | What to do |
|---|---|---|
| `[C]` | Confirmed by the owner | Implement as written |
| `[D]` | Derived from standard rules | Implement; flag any conflict |
| `[A]` | Assumption | Implement behind config; list it in your PR |
| `OQ-n` | Open question (`docs/PRD.md` §17) | Do not decide; keep it configurable |
| `RQ-n` | Resolved question (`docs/PRD.md` §16) | Treat as `[C]` |

Requirement IDs: `<AREA>-<NNN>`, areas `TBL`, `INV`, `SEAT`, `HOST`, `ID`, `ENG`, `HOME`, `FAIR`, `EVT`, `LEDG`, `CLUB`, `JACK`, `HIST`, `STAT`, `CHAT`, `UI`, `NFR`. Reference them in commits and PRs.

## What You Can Work On

**Now (Phase 0):**
- Review [ADR 0001](docs/adr/0001-language-for-engine-and-backend.md) or draft options for other `Open` decisions.
- Fix errors, gaps and contradictions in the docs.
- Raise or clarify open questions.
- Draft Phase 1 test fixtures as language-neutral data (JSON or YAML) from `docs/game-rules.md` §19.1–19.6: config, variant, modifiers, seats and stacks, button, seed or fixed deck, inputs, expected events, pots and errors.
- Draft fairness test vectors once `TD-013` is accepted.

**Later:** tasks in `docs/mvp-plan.md`, in phase order.

## Proposing a Technical Decision

1. Open a **Decision proposal** issue, or copy `docs/adr/0000-template.md` to `docs/adr/NNNN-<slug>.md` with status `Proposed`.
2. Give at least two options with pros and cons; set the decision to `Proposed` in `docs/technical-decisions.md` §4.
3. The owner selects; the ADR becomes `Accepted`.
4. Update the register, `AGENT.md`, `docs/architecture.md` (if architectural) and `docs/mvp-plan.md` (if scope changes).
5. To reverse a decision, write a new ADR and mark the old one `Superseded`.

## Workflow

1. Pick a task from the current phase in `docs/mvp-plan.md`, or open an issue.
2. Branch from `main`: `<type>/<short-description>`. Types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `adr`. Examples: `docs/clarify-dbo-odd-chip`, `adr/0002-repo-structure`, `feat/1.5-no-limit-betting`.
3. Plan first: files to touch, tests to add.
4. Write failing tests, then the minimal code.
5. Run the full suite.
6. Open a pull request against `main`; the template fills in automatically.

## Commit Messages

Short imperative summary, then a body that explains **why**. Reference IDs.

```text
Split pots into run and board portions before awarding

DBO and run-it-twice both divide a pot; doing it in one generic step
keeps odd-chip order consistent (run 1, then board 1) as required by
game-rules.md §12.2, instead of special-casing each feature.

Refs: ENG-002, HOME-001, mvp-plan 1.7
```

## Conventions

| Topic | Convention |
|---|---|
| Chips | Integers only |
| Cards | `Ah`, `Td`; ranks `2–9 T J Q K A`, suits `c d h s` |
| Bet amounts | Raise-to totals |
| IDs | Opaque, type-prefixed (`usr_`, `gst_`, `tbl_`, `ses_`, `hand_`, `sp_`, `evt_`) |
| Time | UTC, ISO-8601 |
| API | `/api/v1`, JSON, cursor pagination, `{error:{code,message,details}}` |
| Versions | `schemaVersion`, `engineVersion`, `fairnessVersion`, `projectionVersion`, `statsVersion` |

## Engine and Fairness Guidelines

- Pure modules: no network, storage, clock, logging or global randomness.
- Deterministic: same config, modifiers, seats, button, RNG and inputs → identical states and events.
- Variant-pluggable: read hole-card count from the variant and board count from the hand state; loop over runs and boards.
- Unbiased Fisher–Yates over the canonical deck; `uniformInt` by rejection sampling.
- Immutable input; every transition returns a new state plus events.
- Illegal inputs return a `RuleError` and leave state unchanged.
- Chip conservation holds after every transition.
- The fairness protocol order (server commit → client commits → close → reveals) must never change without an ADR.

## Testing

- Every rule change ships with tests from `docs/game-rules.md` §19.
- Property tests: conservation, determinism and replay over ≥ 100,000 seeded hands per variant and modifier combination.
- ≥ 95% branch coverage for the engine.
- Seeded randomness or fixed decks only.
- Schema changes need a version bump, an upcaster and a golden fixture.
- Fixtures are synthetic.

Test layers and gates: `docs/PRD.md` §14.

## Pull Requests

Fill in the template: phase, task, requirement IDs, open questions touched, assumptions implemented. Work through both checklists. Documentation-only PRs can mark items that don't apply as N/A.

## Issues

Blank issues are disabled. Templates: **Bug report**, **Rules or docs discrepancy**, **Decision proposal**, **Open question**.

For game-logic bugs include variant, table config, home-game rules on, seats and stacks, button, seed or fixed deck, and the full input sequence in card notation. Synthetic hands only; never paste real players' cards, seeds or tokens.

## Security and Fairness Issues

Do **not** open an issue for anything that could leak hidden information, bias or predict the shuffle, defeat verification, bypass table access, or expose tokens or secrets. Follow [`SECURITY.md`](SECURITY.md).

## AI Coding Agents

Agents follow the same rules plus `AGENT.md`: read the relevant docs, plan first, write tests first, add no dependencies, change no invariants, never resolve an `OQ-n`.

## License

By contributing, you agree that your contributions are licensed under the project's MIT License. See [`LICENSE`](LICENSE).
