# Vegas

**Private online poker for your home game.**

A host creates a table and shares a link. Friends join from their phones, tablets or laptops, with or without an account, and play on a warm, realistic casino table. Vegas keeps the ledger, works out who pays whom, and proves the deck was fair.

Play money only. Real money is permanently out of scope.

## Features (v1 plan)

- **Games:** No-Limit Hold'em, Pot-Limit Omaha (4 card), Pineapple Hold'em, Double Board Omaha, on 2–9 seat tables. The engine is variant-pluggable, so more games can be added without a rewrite.
- **Home-game rules:** run it twice, bomb pots (including double board), 7-2 bounty, rabbit hunting, show one or more cards after a hand.
- **Fair shuffle:** every deck is shuffled on the server with a cryptographically secure random generator. Provable fairness (seeds committed in advance, every hand checkable after the session) is planned for Phase 2.
- **Guests or accounts:** join with just a nickname, or sign in to keep your ledger, hands, stats and clubs across sessions. Both can sit at the same table.
- **Host controls:** approve buy-ins and rebuys, rebuy limits, pause, change blinds for the next hand, audited stack adjustments, remove players, co-hosts, presets.
- **Ledger:** buy-ins, rebuys, cash-outs and a settlement view with the fewest transfers to square up (settled outside the app).
- **Clubs:** session history, season leaderboards, a bad beat jackpot and high hand of the night.
- **History:** visual replayer, shareable hand links, export in PokerStars text format.
- **Private stats:** VPIP, PFR, 3-bet %, BB/100, session graph and all-in EV, visible only to you, after the session.
- **Fair table:** no HUDs, equity, odds, hand-strength labels or opponent stats during a hand.
- **Themes and accessibility:** per-player themes, four-colour deck, screen-reader support, reduced motion. Installable as a PWA.

Not planned: real money, public lobbies, bots, native apps, AI coaching or analysis.

## Status

🚧 **Phase 0 — Decisions, plus a walking skeleton.** You can play No-Limit Hold'em with friends on your local network today (see below). Everything else in the feature list is still planned. The repository is private.

Stack (accepted 2026-12-02): TypeScript end-to-end in a pnpm monorepo, Node.js with a plain WebSocket server, React + Vite, Vitest + fast-check, in-memory storage for now ([ADR 0001](docs/adr/0001-language-for-engine-and-backend.md), [0002](docs/adr/0002-monorepo-runtimes-and-interim-storage.md), [0003](docs/adr/0003-test-tooling-and-purity-guards.md)).

## Run Locally

### 1. Install the tools (once)

- **Node.js 22.12 or newer.** With nvm: `nvm install` (reads `.nvmrc`). Check with `node --version`.
- **pnpm 11.** `corepack enable && corepack prepare pnpm@11.18.0 --activate`, or `npm install -g pnpm@11.18.0`. Check with `pnpm --version`.

### 2. Install and start

```bash
git clone https://github.com/Arjav1512/Vegas.git
cd Vegas
pnpm install        # exact versions from pnpm-lock.yaml
pnpm dev            # starts the game server (:8787) and the web app (:5173)
```

Open **http://localhost:5173**.

### 3. Play

1. Enter a table name and your nickname, and press **Create table**.
2. Copy the invite link shown under the table (or **Menu → Copy invite link**).
3. Open the link in another browser tab, window or private window for each extra player. **Each tab is a separate player**: the seat is remembered per tab, and refreshing a tab keeps your seat.
4. Everyone clicks **Sit here** on an empty seat and chooses a buy-in.
5. The host presses **Start game**. Hands then deal automatically 5 seconds after each other.

### 4. Play from phones on the same Wi-Fi

`pnpm dev` listens on your local network as well as `localhost`. The terminal prints the address to use, for example:

```text
[vegas] from a phone on your Wi-Fi: http://192.168.1.23:5173
```

Vite also lists the same address as `Network:`. Then:

1. Create the table from that LAN address, not from `localhost`, so the invite link points at an address phones can reach.
2. Send the invite link to the phones (any messaging app).
3. On macOS, allow incoming connections for `node` if the firewall asks.

Anyone on the same network can open the app; access to a table still needs its invite link. Use this on a home or trusted network only.

### Useful commands

| Command | What it does |
|---|---|
| `pnpm dev` | Server + web app with reload on save |
| `pnpm check` | Lint, typecheck and all tests (what CI runs) |
| `pnpm test` | All tests (engine property tests take about a minute) |
| `pnpm test:coverage` | Engine coverage report (≥ 95% branches enforced) |

Ports: the server uses `PORT` (default 8787); the web app uses 5173. If you change the server port, start the web app with `VEGAS_SERVER=http://127.0.0.1:<port>`.

### Current limits

- **Storage:** with `DATABASE_URL` set, tables, events and ledgers are kept in Postgres and survive a restart (`docs/persistence-audit.md`). Without it, as in a plain `pnpm dev`, everything is in memory and a restart ends every table.
- **Games:** No-Limit Hold'em, Pot-Limit Omaha (4 card), Pineapple Hold'em and Double Board Omaha, with the home-game rules above.
- **Accounts:** email and password through Supabase Auth, by invitation (sign-up is closed); only signed-in players host. Guests join from a link. Locally, without `SUPABASE_URL`, accounts are off and anyone hosts.
- **Ledger:** the session ledger and settle-up, payments and reversals after the session, and each account's lifetime ledger.
- **Not built yet:** shuffle verification (the deck comes from the server's CSPRNG today), hand history and replayer, private stats, clubs and leaderboards.

An earlier plan for an AI-coach product is archived at git tag `archive/old-plan-v0.1`.

## Roadmap

| Phase | Outcome |
|---|---|
| 0 | Decisions: language, repo, test tooling |
| 1 | Rules engine core with the variant framework + No-Limit Hold'em |
| 2 | Event log, replay, provably fair shuffle and verifier |
| 3 | Live NLHE: tables, invites, guests, WebSocket, timers, reconnect, host controls, ledger, chat, minimal UI — **internal alpha** |
| 4 | Full table UI, classic red theme, PWA, accessibility, verify page — **friends beta** |
| 5 | Pot-Limit Omaha, Pineapple, Double Board Omaha |
| 6 | Home-game rules — **MVP** |
| 7 | Accounts, lifetime ledger, guest → account |
| 8 | History, replayer, share links, export, personal stats |
| 9 | Clubs, leaderboards, jackpot, high hand, presets, more themes |

Details and exit criteria: [`docs/mvp-plan.md`](docs/mvp-plan.md).

## Documentation

| Document | What it covers |
|---|---|
| [`AGENT.md`](AGENT.md) | Principles, invariants and working rules for people and AI agents |
| [`docs/PRD.md`](docs/PRD.md) | Requirements, flows, data model, API, edge cases, open questions |
| [`docs/game-rules.md`](docs/game-rules.md) | Engine rules for all variants and home-game rules, with test matrix |
| [`docs/security.md`](docs/security.md) | Invariants, threat model, identity, provably fair protocol, anti-HUD |
| [`docs/design.md`](docs/design.md) | Table design, layouts, states, themes and tokens, accessibility |
| [`docs/architecture.md`](docs/architecture.md) | Components and data flow (Mermaid diagrams) |
| [`docs/technical-decisions.md`](docs/technical-decisions.md) | Decision register and candidate options |
| [`docs/mvp-plan.md`](docs/mvp-plan.md) | Phases, tasks, acceptance and exit criteria |
| [`docs/adr/`](docs/adr/) | Architecture decision records |

## Contributing

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening an issue or pull request. To report a security or fairness problem, follow [`SECURITY.md`](SECURITY.md) and do not open a public issue.

## License

[MIT](LICENSE)
