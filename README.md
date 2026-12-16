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
- **Guests and accounts:** friends join with just a nickname; accounts keep their ledger across sessions. Only
  signed-in players host. Sign-up is **coming soon**; during the pilot, accounts are created by the owner.
- **A fair table:** no HUDs, odds or opponent stats during a hand.

**About fairness:** the server and, when they can, the players' browsers each add a secret seed to every shuffle, and
the deck is locked before the deal. After the session, players can check every hand they were dealt into. This can't
stop whoever runs the server from seeing cards. How it works: [`docs/verifiable-shuffle.md`](docs/verifiable-shuffle.md).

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
git clone https://github.com/Arjav1512/Vegas.git && cd Vegas
pnpm install
pnpm dev            # game server on :8787, web app on http://localhost:5173
```

Create a table, open the invite link in another tab or private window for each player (each tab is a player), sit,
and press **Start game**. Phones on the same Wi-Fi can join: the terminal prints the LAN address to use.

| Command | What it does |
|---|---|
| `pnpm dev` | Server and web app, reloading on save |
| `pnpm check` | Lint, typecheck and every test (what CI runs) |
| `pnpm e2e` | Browser tests (Playwright, with the installed Chrome) |

Locally, storage is in memory and accounts are off unless you set `DATABASE_URL` and `SUPABASE_URL`
(`.env.example`, `docs/deployment.md`).

## Documentation

| | |
|---|---|
| [`docs/STATUS.md`](docs/STATUS.md) | What's done, in progress and next |
| [`docs/PRD.md`](docs/PRD.md) | Requirements, flows, data model, API |
| [`docs/game-rules.md`](docs/game-rules.md) | Every variant and house rule, with the test matrix |
| [`docs/design-system/`](docs/design-system/) | The Counter design system: tokens, components, screens |
| [`docs/security.md`](docs/security.md) | Invariants, threat model, identity, hidden information |
| [`docs/audits/`](docs/audits/) | The security and QA audits, with the status of every finding |
| [`docs/architecture.md`](docs/architecture.md), [`docs/adr/`](docs/adr/) | Components, data flow and decisions |

[`AGENT.md`](AGENT.md) and [`CLAUDE.md`](CLAUDE.md) are instructions for AI coding agents working in this repository
(principles, invariants, working rules); people may find them useful too.

## Status

A live pilot for one friend group since December 2026: all four games, house rules, persistence, accounts and the
lifetime ledger and the verifiable shuffle. Next: open sign-up. Details in [`docs/STATUS.md`](docs/STATUS.md).

## Contributing and security

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first. Report security or fairness problems privately, as
[`SECURITY.md`](SECURITY.md) explains; never in a public issue.

## Licence

[MIT](LICENSE) © Arjav Jain
