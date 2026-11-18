# AGENT.md — Vegas

Guidance for AI coding agents working in this repository.

## Project

Vegas is "Stockfish, but for poker": an online poker platform for private games with friends, plus a post-game analysis engine and AI coach that learns each player's style over time.

Loop: **Play → Remember → Analyze → Explain → Improve**

## Status

- Planned, not started. Repository is private.
- Architecture: draft v0.1 (`vegas_architecture.excalidraw`).
- Tech stack: **TBD**. Do not pick languages, frameworks, databases or vendors without explicit approval from the owner. Propose options with trade-offs instead.
- Current phase: **Phase 0 — Decisions**. ADR 0001 (language) is `Proposed`, awaiting the owner.

## Key Documents

| File | Purpose |
|---|---|
| `docs/PRD.md` | Requirements, data models, API, roadmap, open questions (`OQ-*`) |
| `docs/game-rules.md` | Canonical NLHE rules for the engine |
| `docs/security.md` | Invariants, threat model, PR security checklist |
| `docs/technical-decisions.md` | Decision register; only `Locked`/`Accepted` decisions may be implemented |
| `docs/mvp-plan.md` | Phases, tasks, acceptance and exit criteria |
| `docs/adr/` | Architecture decision records |
| `docs/design.md` | UI/UX design brief |
| `docs/architecture.svg` | Rendered diagram; source is `vegas_architecture.excalidraw` |

## Core Design Rule

**The game engine owns live state. AI coaching is post-hand and advisory.**

- The coach and analysis engine never read, write or influence a live hand.
- No real-time assistance to any player during play.
- Analysis runs only after a hand closes.

## Architecture (v0.1)

### Live play → post-hand intelligence

1. **Client App**: lobby, private share links, poker table, live actions, profiles, hand replay, coach dashboard, theory library.
2. **API + Identity**: sign-in, sessions, access checks, HTTPS API + WebSocket entry, rate limits, invite-token checks, profile and report reads.
3. **Room + Poker Engine**: room lifecycle, seats, reconnects, authoritative rules and turn order, pot/stack/legal-action validation. Single source of truth for live play.
4. **Hand Event Pipeline**: append-only action/state history with position, context and outcome. Hand close triggers an async analysis job. Processing is idempotent and versioned.
5. **Poker Analysis Engine**: replay and decision feature extraction (pot odds, equity, ranges, position), comparison against strategy baselines. Solver integration is optional, later.
6. **Player Memory + Coach**: longitudinal style and tendencies, strengths, leaks, progress trends, evidence-grounded explanations, theory/terms/history, personalized next-step training.

### Persistence

| Store | Holds | Used by |
|---|---|---|
| Relational Domain Store | users, profiles, memberships, rooms, hand metadata, stats, permissions, report references | API + Identity |
| Live State + Cache | presence, room/session snapshots, reconnect state, pub/sub fan-out, expiring invite tokens | Room + Poker Engine |
| Durable Hand Event Log | ordered actions and state transitions, replayable decision context, audit trail, event schema versions | Hand Event Pipeline |
| Intelligence + Knowledge Store | feature snapshots, player trends, coach reports, improvement history, curated theory/terminology/history content (search index only if needed) | Analysis Engine, Coach |

### Cross-cutting

Authorization and room ownership, input validation and rate limits, telemetry/traces/audit logs, secrets and config, backups and retention, versioned events and jobs, recovery and reconnect handling.

## Invariants (never break)

1. Server is authoritative. Never trust client-submitted game state, card values or action legality.
2. Hidden information stays hidden. Never send a player's hole cards or deck state to other clients; never expose them in logs, APIs or analysis until the hand is over and reveal rules allow it.
3. Hand event log is append-only. No updates or deletes; corrections are new events.
4. Every event and job carries a schema version. Old events must remain replayable.
5. Analysis jobs are idempotent. Re-running a job for the same hand and version produces the same result.
6. Live play must never block on analysis, coaching or any AI call.
7. Room access requires a valid, unexpired invite token or membership.

## Coaching Standard

Explanations must be grounded in the hand's actual data, not generic advice.

Bad: "You made a bad move."
Good: "You did X because of Y. Given the range, position, pot odds and previous action, Z was better, and here's why."

- Cite concrete numbers (pot odds, equity, stack-to-pot ratio) when used.
- Reference the player's own historical tendencies when relevant.
- State uncertainty when equity or ranges are estimated.
- Frame advice as advisory, never as certain.

## Suggested Build Order

1. Poker rules engine (pure, deterministic, fully unit-tested; no I/O).
2. Hand event schema + append-only log.
3. Rooms, seats, invite links, WebSocket play.
4. Accounts, profiles, hand history and replay.
5. Post-hand analysis (pot odds, equity, position features).
6. Player memory and trend aggregation.
7. AI coach explanations.
8. Theory, terminology and poker history library.
9. Optional solver integration.

## Agent Working Rules

- Read `README.md`, the key documents above and the architecture diagram before large changes.
- Keep the rules engine pure and deterministic; inject randomness (shuffles) via a seedable source so hands are reproducible in tests.
- Write tests for every rule change: blinds, betting rounds, side pots, all-ins, split pots, hand ranking, showdown order.
- Do not add dependencies or infrastructure without approval while the stack is TBD.
- Update this file, the architecture diagram and `docs/architecture.svg` when architecture decisions are made.
- Keep commits small and scoped; describe the why in commit messages.
- Never commit secrets, tokens or real user data.

## Open Decisions

- Language, frameworks and hosting.
- Concrete databases for each store.
- Game variants beyond No-Limit Texas Hold'em.
- Equity/range calculation approach and solver choice.
- LLM provider for coach explanations.
- Data retention policy for hand histories.
