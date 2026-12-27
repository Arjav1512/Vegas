# Vegas

**Private online poker for your home game.** Create a table, send the link, deal. Friends join from any phone or
laptop, no download.

**Live pilot:** https://vegas-web-pi.vercel.app · **Play money only:** chips can't be bought, sold or exchanged for
anything, and there are no prizes.

<p>
  <img src="docs/images/table-desktop.png" alt="A showdown at a nine-seat table on a laptop" width="68%">
  <img src="docs/images/table-phone.png" alt="The same game on a phone, with the pre-action buttons" width="24%">
</p>

## What it does

- **Four games:** No-Limit Hold'em, Pot-Limit Omaha (4 card), Pineapple Hold'em, Double Board Omaha; 2–9 seats.
- **House rules:** run it twice, bomb pots (double board too), 7-2 bounty, rabbit hunting, show your cards, bad beat
  jackpot, high hand.
- **Host controls:** approve seats and rebuys, pause, change blinds, adjust stacks, co-hosts, hand the table over.
- **Ledger and settle-up:** every session's results, who pays whom (in chips), payments and reversals, and each
  account's lifetime ledger.
- **Guests and accounts:** friends join with just a nickname; accounts keep their ledger across sessions. Anyone can
  create an account with an email address and a 6-digit code; verified accounts host, within limits.
- **A fair table:** no HUDs, odds or opponent stats during a hand.

**About fairness:** before each deal the server commits to that hand's deck, and when a player's browser can, it mixes
in a secret of its own; after the game, players can replay the hands they were dealt into and check them against those
commitments, with a standalone script. It's a transparency feature for a friendly game — read it as "you can check the
deal was fixed in advance", not "the operator can't influence it", and not as protection against whoever runs the
server. How it works: [`docs/verifiable-shuffle.md`](docs/verifiable-shuffle.md).

## Tech stack

TypeScript end to end in a pnpm monorepo: a pure rules engine (`packages/engine`), a shared protocol
(`packages/protocol`), a Node.js game server on plain `node:http` and `ws` (`apps/server`), and a React + Vite web
app (`apps/web`). Supabase Postgres and Auth, Render for the server, Vercel for the web app, all on free tiers.
Tests: Vitest with fast-check property tests, Playwright in Chrome and WebKit.

```mermaid
flowchart LR
  Browser["Web app<br/>(React, Vercel)"] -- "WebSocket: intents" --> Server["Game server<br/>(Node.js, Render)"]
  Server -- "views (your cards only)" --> Browser
  Server --> Engine["Rules engine<br/>(pure, deterministic)"]
  Server -- "append-only events, ledger" --> DB[("Postgres<br/>(Supabase)")]
  Browser -- "sign-in" --> Auth["Supabase Auth"]
  Server -- "checks tokens (JWKS)" --> Auth
```

The server is authoritative: clients send intents and render only what the server sends them. Hidden cards never
leave the server except to their owner (`docs/security.md`).

## Quick start

Node.js 22.12+ and pnpm 11 (`corepack enable`):

```bash
git clone --depth 1 https://github.com/Arjav1512/Vegas.git && cd Vegas   # --depth 1 skips about 130 MiB of history
pnpm install
pnpm dev            # game server on :8787, web app on http://localhost:5173
```

Create a table, open the invite link in another tab or private window for each player (each tab is a player), sit,
and press **Start game**. Phones on the same Wi-Fi can join: the terminal prints the LAN address to use.

| Command | What it does |
|---|---|
| `pnpm dev` | Server and web app, reloading on save |
| `pnpm check:fast` | Lint, typecheck and the tests without the long property tests: about 15 seconds |
| `pnpm check` | Lint, typecheck and every test, the property tests included: about 3½ minutes |
| `pnpm e2e` | Browser tests (Playwright, with the installed Chrome) |

Locally, storage is in memory and accounts are off unless you set `DATABASE_URL` and `SUPABASE_URL`
(`.env.example`, `docs/deployment.md`).

CI runs `pnpm check` on every pull request, with the 24 storage tests against a throwaway Postgres. Without one they
are skipped (Vitest lists them as skipped). To run them too, with Docker:

```bash
docker run --rm -d --name vegas-test-pg -e POSTGRES_PASSWORD=test -e POSTGRES_DB=vegas_test -p 127.0.0.1:5432:5432 postgres:17-alpine
TEST_DATABASE_URL=postgres://postgres:test@127.0.0.1:5432/vegas_test pnpm test
docker stop vegas-test-pg
```

If port 5432 is taken, use another in both lines (`-p 127.0.0.1:55432:5432` and `@127.0.0.1:55432`). Never point
`TEST_DATABASE_URL` at a real database: the tests drop and rebuild the `vegas` schema.

## Repository layout

| Folder | What is in it |
|---|---|
| `packages/engine` | The rules engine: pure and deterministic, no I/O |
| `packages/protocol` | Messages, table settings and validators shared by the server and the web app |
| `apps/server` | The game server (HTTP API and WebSocket), with Postgres storage in `src/persist` |
| `apps/web` | The React web app, its unit tests (`test/`) and browser tests (`e2e/`) |
| `tests/` | Repository checks: lint rules, design tokens, assets, bundle budget, wording |
| `scripts/` | Token generation, colour check, bundle scan and budget, the standalone shuffle verifier |
| `supabase/` | Database migrations and the sign-in email templates |
| `ops/vegas-backup` | Files for the separate private repository that will run the database backups |
| `docs/` | Requirements, rules, security, the design system, decisions and audits |

A longer map of the code is in [`CONTRIBUTING.md`](CONTRIBUTING.md#where-the-code-lives).

## Documentation

| | |
|---|---|
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | How to make a change, a map of the code, a glossary of the codes in comments |
| [`docs/PRD.md`](docs/PRD.md) | Requirements, flows, data model, API |
| [`docs/game-rules.md`](docs/game-rules.md) | Every variant and house rule, with the test matrix |
| [`docs/design-system/`](docs/design-system/) | The Counter design system: tokens, components, screens |
| [`docs/security.md`](docs/security.md) | Invariants, threat model, identity, hidden information |
| [`docs/audits/`](docs/audits/) | The security and QA audits, with the status of every finding |
| [`docs/architecture.md`](docs/architecture.md), [`docs/adr/`](docs/adr/) | Components, data flow and decisions |
| [`docs/STATUS.md`](docs/STATUS.md) | The maintainers' development log: every merged pull request and the owner's chores |

[`AGENT.md`](AGENT.md) and [`CLAUDE.md`](CLAUDE.md) are instructions for AI coding agents working in this repository
(principles, invariants, working rules); people may find them useful too.

## Status

- **Live pilot** for one friend group since 9 December 2026.
- **Works today:** all four games and the house rules, host controls, guests and accounts with open sign-up, the
  session and lifetime ledgers with settle-up, and the verifiable shuffle.
- **Next:** the next batch of feedback from the pilot, then the next phase of [`docs/mvp-plan.md`](docs/mvp-plan.md)
  that the owner picks. Database backups move to a private repository in January 2027.
- **Limits of the free hosting:** the game server sleeps after 15 idle minutes and takes about a minute to wake; a
  deploy cancels the hand in play; at most 20 tables are open at once.

## Contributing and security

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first. Everyone taking part follows the
[Code of Conduct](CODE_OF_CONDUCT.md). Report security or fairness problems privately, as
[`SECURITY.md`](SECURITY.md) explains; never in a public issue.

## Licence

[MIT](LICENSE) © Arjav Jain
