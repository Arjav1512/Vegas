# Vegas

**Stockfish, but for poker.**

Vegas is an online poker platform for private games with friends, plus a post-hand analysis engine and an AI coach that learns how each player plays over time.

**Play → Remember → Analyze → Explain → Improve**

## The Idea

Create a private room, share the link, and play No-Limit Texas Hold'em with friends.

The interesting part comes after the game. Vegas remembers how each player plays, analyzes their decisions, habits, strengths, and mistakes, and then acts like a personal poker coach that explains what could have been done differently.

## The Goal

Not just:

> "You made a bad move."

But:

> "You made this decision because of X. Given the range, position, pot odds, and previous action, this was the better play — and here's why."

The system should gradually understand **how you play**, not just analyze individual hands.

## Planned Features

- Online poker with friends
- Private rooms with shareable links
- User accounts and profiles
- Player history and statistics
- Memory of individual playing styles
- Post-game hand analysis
- AI poker coach
- Poker theory and strategy
- Poker terminology and concepts
- Poker history and legendary players
- Long-term improvement tracking

## Architecture

![Vegas proposed system architecture v0.1](docs/architecture.svg)

**Core design rule: the game engine owns live state. AI coaching is post-hand and advisory.** Analysis and coaching never read, write, or influence a live hand, and no player gets real-time assistance.

This is draft v0.1. The editable source is [`vegas_architecture.excalidraw`](vegas_architecture.excalidraw); re-export `docs/architecture.svg` whenever it changes.

## Status

🚧 **Phase 0 — Decisions.** No application code yet. The repository is private.

The tech stack has not been chosen. Every language, framework, database, and vendor decision goes through [`docs/technical-decisions.md`](docs/technical-decisions.md) and is recorded as an ADR in [`docs/adr/`](docs/adr/). [ADR 0001](docs/adr/0001-language-for-engine-and-backend.md) proposes options for the language and is awaiting the owner's decision.

## Roadmap

| Phase | Outcome |
|---|---|
| 0 | Decisions: language, repo structure, test tooling, core game rules |
| 1 | Pure, deterministic No-Limit Hold'em rules engine with a full test matrix |
| 2 | Hand event schema and append-only event log |
| 3 | Rooms, invite links, WebSocket play, reconnects, minimal table UI |
| 4 | Accounts, profiles, hand history, replay, basic stats |
| 5 | Post-hand analysis: pot odds, equity, SPR, position |
| 6 | Player memory: trends, leaks, strengths |
| 7 | AI coach reports and next-step training — **MVP** |
| 8 | Theory, terminology, and poker history library |
| 9 | Optional solver integration |

Details, tasks, and exit criteria are in [`docs/mvp-plan.md`](docs/mvp-plan.md).

## Documentation

| Document | What it covers |
|---|---|
| [`AGENT.md`](AGENT.md) | Architecture summary, invariants, and working rules (for people and AI agents) |
| [`docs/PRD.md`](docs/PRD.md) | Full product requirements, data models, API, roadmap, open questions |
| [`docs/game-rules.md`](docs/game-rules.md) | Canonical No-Limit Texas Hold'em rules for the engine |
| [`docs/security.md`](docs/security.md) | Invariants, threat model, hidden-information and fairness rules |
| [`docs/technical-decisions.md`](docs/technical-decisions.md) | Decision register and candidate options |
| [`docs/mvp-plan.md`](docs/mvp-plan.md) | Phases, tasks, acceptance criteria |
| [`docs/design.md`](docs/design.md) | UI/UX design brief |
| [`docs/adr/`](docs/adr/) | Architecture decision records |

## Contributing

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening an issue or pull request. To report a security problem, follow [`SECURITY.md`](SECURITY.md) and do not open a public issue.

## Scope Notes

Vegas is planned as play-money only. Real-money play is out of scope, pending the owner's confirmation (`OQ-1`), and would require legal review before any work began.

## License

[MIT](LICENSE)
