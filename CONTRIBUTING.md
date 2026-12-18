# Contributing to Vegas

Vegas is private online poker for home games: guest or account play, four variants, home-game rules, a verifiable
shuffle, an honest ledger and a warm casino table. Play money only.

Thanks for helping. This guide covers where things are, how to make a change, and the few rules the project depends
on. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Where the project is

- **A live pilot** for one friend group since December 2026: all four games, the house rules, persistence in Postgres,
  accounts, the lifetime ledger, the verifiable shuffle and open sign-up. The README's "Status" section says what is
  next.
- **The stack is decided** (TypeScript, pnpm monorepo, Node.js with `ws`, React with Vite, Vitest with fast-check,
  Playwright, Supabase, Render, Vercel): [`docs/adr/`](docs/adr/). Adding a dependency, database or service needs the
  owner's approval first.
- [`docs/STATUS.md`](docs/STATUS.md) is the maintainers' development log, not a guide for contributors.

## Setup and commands

Node.js `>= 22.12` (see `.nvmrc`) and pnpm 11 (`corepack enable`).

```bash
git clone --depth 1 https://github.com/Arjav1512/Vegas.git && cd Vegas   # --depth 1 skips about 130 MiB of history
pnpm install          # exact pinned versions from pnpm-lock.yaml
pnpm dev              # game server on :8787, web app on http://localhost:5173
pnpm lint             # ESLint (engine purity, test-support guards), token and colour checks
pnpm typecheck        # tsc in every package
pnpm test             # every Vitest suite (about 3½ minutes: the property tests take most of it)
pnpm test:fast        # the same without the property tests (seconds)
pnpm test:coverage    # engine coverage (95% minimum)
pnpm check:fast       # lint + typecheck + test:fast: run before every commit
pnpm check            # lint + typecheck + test: before pushing engine changes (CI runs it on every pull request)
pnpm e2e              # browser tests (Playwright, with the installed Chrome)
```

Locally, storage is in memory and accounts are off. `.env.example` lists every variable.

CI (`.github/workflows/ci.yml`) runs lint, typecheck and the tests (with a throwaway Postgres), the browser tests in
Chrome, a WebKit smoke test and the visual snapshots on every pull request.

## Where the code lives

| Folder | What is in it |
|---|---|
| `packages/engine/src` | The rules engine: pure, deterministic, no I/O. `hand.ts` is the hand state machine, `variants.ts` the four games as data, `view.ts` the only producer of what a player may see (`viewFor`), `evaluator.ts` hand ranking, `pots.ts` side pots. |
| `packages/engine/test-support` | The seeded test RNG and fixed decks. Never imported by production code (lint enforces it). |
| `packages/protocol/src` | What the browser and the server say to each other: message types, table settings and their limits, validators (`index.ts`), snapshot diffs (`diff.ts`), name rules (`names.ts`). |
| `apps/server/src` | The game server. `main.ts` starts it, `app.ts` holds the HTTP routes and the WebSocket, `registry.ts` the open tables, `table.ts` one table (seats, hands, timers, host controls). `fairness.ts` the verifiable shuffle, `ledger.ts` and `settlement.ts` the ledger, `auth.ts` sign-in tokens. |
| `apps/server/src/persist` | Postgres storage: the store, the write queue (`outbox.ts`), encryption of private card data (`crypto.ts`), and the write lease that keeps one writer during a deploy (`lease.ts`, `writer.ts`). |
| `apps/web/src/pages` | Pages outside the table: landing, create table, join, session ended, privacy, terms. |
| `apps/web/src/table` | The table screen: `TableScreen.tsx`, the WebSocket client (`useTableSocket.ts`), panels and the settings window. `table/counter/` is the table layout from the Counter design system (its codename). |
| `apps/web/src/ui` | Shared components: cards, controls, panels, the console. |
| `apps/web/src/game` | Plain functions that turn the server's view into what the screen shows (`tableModel.ts`), plus helpers for the hand log, the ledger and settings. |
| `apps/web/src/ledger`, `apps/web/src/account` | The lifetime ledger and payments; sign-in and accounts. |
| `apps/web/src/lib` | Utilities: API calls, the seat memory, preferences, sound, motion, the browser's shuffle verifier. |
| `apps/web/src/dev` | Development only: the component gallery and the screens the visual snapshots load (`/dev/screen/<name>`). |
| `apps/web/e2e` | Playwright tests, with the visual snapshot baselines. |
| `tests/` | Repository checks: lint rules, design tokens, assets, bundle budget, wording. |
| `scripts/` | Token generation, colour check, bundle scan and budget, the standalone shuffle verifier, capacity tests. |
| `supabase/` | Database migrations (applied when merged to `main`) and the sign-in email templates. |
| `ops/vegas-backup` | Files for a separate private repository that will run the database backups. |
| `docs/` | Requirements, rules, security, design system, decisions, audits. |

The ledger appears in several places: `game/ledger.ts` (session ledger helpers), `table/LedgerPanel.tsx` (the panel
at the table), `ledger/` (lifetime ledger and payments) and `pages/SessionEnded.tsx` (the results page).

## Ground rules

1. **Server authoritative.** Clients send intents and show only what the server sends them.
2. **Pure engine.** No network, storage, clock, logging or global randomness in `packages/engine`. Integer chips,
   raise-to amounts.
3. **Variants are data.** Never assume two hole cards or one board.
4. **`viewFor` is the only producer of client-visible hand state.** Hole cards, discards, burns, deck order and seeds
   never reach another player, a log or an API.
5. **A fair table.** No HUD, equity, odds, opponent stats or machine-readable hand log during a hand, and no hand-strength
   label for anyone else's hand. The one exception is the name of *your own* made hand ("Pair of jacks"), shown when
   the host setting "Show my hand strength" is on (amended INV-8 in `docs/security.md`).
6. **Play money only.** No currency, payments or prizes.
7. **Don't decide open questions.** `OQ-n` items belong to the owner; keep them configurable and list them in the pull
   request.
8. **Stop and ask** if a change would weaken an invariant (`INV-1` … `INV-13`, `docs/security.md` §1).

## Making a change

**Small changes** (docs, a typo, a test, a web fix that doesn't touch cards, seeds, tokens or chips): branch, change,
run `pnpm check:fast`, open a pull request and fill in the short form at the top of the template.

**Engine, server, protocol or fairness changes:** read the relevant docs first (`docs/game-rules.md` for rules,
`docs/security.md` for anything near hidden information), write a failing test, then the code. Fill in the whole
template.

**UI changes:** the design system in `docs/design-system/` is the source of truth. Use tokens only; if something isn't
specified, mark the call site `// SPEC-GAP: <what is missing>`. A change to how a screen looks needs the owner's
approval of the new snapshots.

Branch names: `<type>/<short-description>`, with type one of `feat`, `fix`, `docs`, `test`, `refactor`, `chore`,
`adr`.

Commits: a short summary, then a body that explains **why**.

```text
Split pots into run and board portions before awarding

DBO and run-it-twice both divide a pot; doing it in one generic step
keeps odd-chip order consistent (run 1, then board 1) as required by
game-rules.md §12.2, instead of special-casing each feature.
```

## Testing

- Rule changes come with tests from `docs/game-rules.md` §19, using seeded RNGs or fixed decks.
- The engine keeps at least 95% branch coverage.
- Property tests check chip conservation, determinism, replay and that no hidden card leaks.
- The 24 storage tests need a throwaway Postgres in `TEST_DATABASE_URL` and are skipped without one; CI always runs
  them. The README's "Quick start" has the Docker command.
- The property tests (`packages/engine/test/properties*.test.ts`) run hundreds of thousands of seeded hands and take
  about three minutes. `pnpm test:fast` leaves them out; `pnpm test` and CI run them.
- Visual snapshots compare only on Linux, in CI. To regenerate them on a branch: `gh workflow run CI --ref <branch>`,
  then download the `visual-baselines` artifact.
- Stored events carry `schemaVersion` (all are version 1 today). A change to an event's shape bumps it, and old events
  must still replay: the first such change adds an upcaster and a fixture of the old shape.
- Fixtures are synthetic: never real players' cards, seeds or tokens.

## Conventions

| Topic | Convention |
|---|---|
| Chips | Integers only |
| Cards | `Ah`, `Td`; ranks `2–9 T J Q K A`, suits `c d h s` |
| Bet amounts | Raise-to totals |
| IDs | Opaque, type-prefixed (`usr_`, `gst_`, `tbl_`, `ses_`, `hand_`, `stl_`, `pay_`) |
| Time | UTC, ISO-8601 |
| Errors | JSON `{error:{code,message,details}}` |
| Versions | Events carry `schemaVersion`; hands pin `engineVersion` and `fairnessVersion` |

## Glossary of codes

Comments and docs use short codes. What they mean:

| Code | Meaning | Where to look |
|---|---|---|
| `INV-n` | One of the 13 hard invariants | `docs/security.md` §1 |
| `RQ-n` | A question the owner has answered: treat it as a requirement | `docs/PRD.md` §16 |
| `OQ-n` | An open question: don't decide it | `docs/PRD.md` §17 |
| `[C]`, `[D]`, `[A]` | Confirmed by the owner, derived from standard rules, an assumption | `AGENT.md` |
| `ENG-005`, `SEAT-004`, `LEDG-005`, … | Requirement IDs (`<AREA>-<NNN>`) | `docs/PRD.md` §8 |
| `TD-n`, ADR `NNNN` | Technical decisions | `docs/technical-decisions.md`, `docs/adr/` |
| `SEC-n`, `QA-n` | Findings of the security and QA audits of 2026-12-09 | `docs/audits/` |
| `P1` … `P5` | Delivery phases: persistence, deployment, accounts, lifetime ledger, open sign-up | `docs/STATUS.md` |
| `S6`, `H3`, `P5`, `E1`, `A1`, `L1`, `V1`, `VS…` | Screen and frame names in the design system (S table, H after the hand, P panels, E entry, A accounts, L ledger, V variants, VS verify shuffle). `P5` is both a phase and the Players panel. | `docs/design-system/screens/` |
| `D1` … `D9` | Numbered decisions in one of the owner's review packs. Numbers restart with each pack, so the same `D5` can mean different things (the cross-origin choice in `docs/deployment.md`, the 20-table cap in `docs/capacity-render-free.md`). | the doc that cites it |
| "Phase n" | A phase of `docs/mvp-plan.md` (0–9), or a step of the shuffle protocol in `docs/verifiable-shuffle.md` | the doc that cites it |
| "owner, 2026-12-09" | A decision by the project owner on that date | `docs/STATUS.md`, git history |

## Pull requests and issues

- Open pull requests against `main` and fill in the template.
- Issue templates: **Bug report**, **Feature request**, **Rules or docs discrepancy**, **Decision proposal**, **Open
  question**. Blank issues are off.
- For game-logic bugs include the variant, table settings, house rules on, seats and stacks, button, and the full
  action sequence in card notation. Synthetic hands only.
- To propose a technical decision, open a **Decision proposal** issue or copy `docs/adr/0000-template.md`, with at
  least two options. The owner decides.

## Security and fairness problems

Don't open an issue for anything that could leak hidden information, bias or predict the shuffle, defeat
verification, bypass table access, or expose tokens or secrets. Follow [`SECURITY.md`](SECURITY.md).

## AI coding agents

Agents follow the same rules plus [`AGENT.md`](AGENT.md): read the relevant docs, write tests first, add no
dependencies, change no invariants, never decide an `OQ-n`.

## Licence

By contributing, you agree that your contributions are licensed under the project's MIT License
([`LICENSE`](LICENSE)).
