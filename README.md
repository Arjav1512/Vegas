# Vegas

**Private online poker for your home game.**

A host creates a table and shares a link. Friends join from their phones, tablets or laptops, with or without an account, and play on a warm, realistic casino table. Vegas keeps the ledger, works out who pays whom, and proves the deck was fair.

Play money only. Real money is permanently out of scope.

## Features (v1 plan)

- **Games:** No-Limit Hold'em, Pot-Limit Omaha (4 card), Pineapple Hold'em, Double Board Omaha, on 2–9 seat tables. The engine is variant-pluggable, so more games can be added without a rewrite.
- **Home-game rules:** run it twice, bomb pots (including double board), 7-2 bounty, rabbit hunting, show one or more cards after a hand.
- **Provably fair:** every hand is shuffled from a server seed committed in advance plus a seed from each player's device. Nobody, including the operator, controls the deck. Every hand can be verified when the session ends.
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

🚧 **Phase 0 — Decisions.** Documentation only; no application code yet. The repository is private.

The tech stack has not been chosen. The owner approves every language, framework, database and vendor through [`docs/technical-decisions.md`](docs/technical-decisions.md) and ADRs in [`docs/adr/`](docs/adr/). [ADR 0001](docs/adr/0001-language-for-engine-and-backend.md) proposes language options.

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
