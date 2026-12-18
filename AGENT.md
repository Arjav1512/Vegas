# AGENT.md — Vegas

Guidance for AI coding agents (and people) working in this repository.

## Project

Vegas is private online poker for a friend group's home games: a host creates a table, shares a link, and friends join from any device, as guests or with accounts. Play money only. Web app, installable as a PWA. 2–9 seats.

v1: No-Limit Hold'em, Pot-Limit Omaha (4 card), Pineapple Hold'em, Double Board Omaha; home-game rules (run it twice, bomb pots, 7-2, rabbit hunt, show cards); provably fair shuffle with a verify page; host controls; session and lifetime ledger with settlement; clubs, leaderboards, jackpot; hand history, replayer, export; private personal stats; themes; accessibility.

Out of scope: real money, public lobbies, bots, native apps, AI coaching or analysis.

## Status

- **Live pilot** (2026-12-09): all four variants and the home-game rules play; persistence (P1), deployment (P2), accounts (P3) and the lifetime ledger (P4) are done and deployed. `docs/STATUS.md` is the source of truth for what is done, in progress and next.
- **Tech stack (Accepted 2026-12-02):** TypeScript end-to-end (ADR 0001); pnpm workspaces monorepo with `packages/engine`, `packages/protocol`, `apps/server`, `apps/web`; Node.js `>= 22.12` with `node:http` + `ws`; React + Vite; Vitest + fast-check; ESLint purity guards; in-memory storage behind interfaces until a durable store is chosen (ADRs 0002, 0003). GSAP 3.15.1 for selective table motion in `apps/web` only, each animation approved by the owner (ADR 0004, 2026-12-06). Hosting, database and sign-in (ADR 0005, 2026-12-06): Vercel (web) + Render (game server, Singapore) + Supabase Postgres and Auth (Singapore); migrations in `supabase/migrations/` apply on push to `main`, so database changes merge only after the owner's review.
- The owner is the sole approver of anything else. Never add a dependency, database or vendor without an `Accepted` TD. Dependency policy: exact pins, releases ≥ 7 days old, security overrides only with an advisory (ADR 0002).
- Old AI-coach plan: git tag `archive/old-plan-v0.1`. Nothing from it applies unless re-adopted in these docs.

## Non-negotiable Principles

1. **Server authoritative.** Clients send intents and render only server-provided state and legal actions.
2. **Pure engine.** No I/O, injected seedable RNG, integer chips, raise-to amounts, deterministic.
3. **Variant-pluggable engine.** Hole cards, discards, boards, board structure and betting structure are data (`docs/game-rules.md` §2). Never hard-code NLHE assumptions such as "2 hole cards" or "1 board".
4. **`viewFor` is the only producer of client-visible hand state.** Hole cards, discards, burns, deck order and seeds never leak to other clients, logs or APIs.
5. **Append-only, versioned event log.** History, replays, the ledger and stats are projections of it.
6. **Fair table.** No HUD, equity, odds or opponent stats during a hand, and no hand-strength label for anyone else's hand: a player may see the name of their own made hand when the host setting allows it (amended INV-8, `docs/security.md` §1). No machine-readable hand log during play.
7. **No single party controls the deck.** Server commit → client seed commits → reveals → keyed shuffle. Seeds are revealed at session end to participants only.
8. **Play money only.** No currency anywhere.

Hard gates: `INV-1`…`INV-13` in `docs/security.md` §1. If a task would weaken one, stop and ask the owner.

## Commands

```bash
pnpm install        # Node >= 22.12, pnpm 11
pnpm dev            # server (:8787) + web (:5173), LAN-reachable
pnpm check          # lint + typecheck + tests (run before every commit; about 3½ min)
pnpm check:fast     # the same without the property tests (about 15 s), while iterating
pnpm test:coverage  # engine coverage
```

CI runs lint, typecheck and tests on every push and PR. To run the app and test from a phone, follow README "Run Locally".

## Where Things Live

| Need | Read |
|---|---|
| **Any UI work: the Counter design system (source of truth for every screen, component, token and asset)** | `docs/design-system/` (start with its `README.md`) |
| Requirements, flows, data model, API, edge cases, open questions | `docs/PRD.md` |
| Rules for every variant and home-game rule, test matrix | `docs/game-rules.md` |
| Invariants, identity (guest vs account), fairness protocol, anti-HUD | `docs/security.md` |
| Table design, layouts, states, themes, accessibility | `docs/design.md` |
| Components and data flow | `docs/architecture.md` |
| Stack decisions and options | `docs/technical-decisions.md`, `docs/adr/` |
| Phases, tasks, exit criteria | `docs/mvp-plan.md` |

Read the documents relevant to your task before making changes. If two documents conflict, stop and ask the owner.

## Tags

`[C]` confirmed by the owner · `[D]` derived from standard rules · `[A]` assumption: implement behind config and list in the PR · `OQ-n` open question: never decide it yourself · `RQ-n` resolved question (`docs/PRD.md` §16).

## Conventions

Integer chips · cards `Ah`, `Td` · raise-to amounts · opaque type-prefixed IDs (`usr_`, `gst_`, `tbl_`, `ses_`, `hand_`, `sp_`, `evt_`) · UTC ISO-8601 · JSON under `/api/` (the ledger under `/api/v1/`) with `{error:{code,message,details}}` · every event has `schemaVersion`; every hand pins `engineVersion` and `fairnessVersion`.

## Build Order

Phases 0–6 of `docs/mvp-plan.md` (the MVP) are built, and accounts (Phase 7) came early as P3. Since the pilot went live, work has been organised as delivery phases P1–P5 in `docs/STATUS.md`: persistence, deployment, accounts, the lifetime ledger, open sign-up. The owner picks the next phase; still to come from the plan: 8 History, replayer and stats; 9 Clubs and leaderboards (Phase 9's high hand, session jackpot, presets and themes are built).

## UI Rules (Counter design system)

- `docs/design-system/` is the source of truth for the UI. Follow its `README.md` developer rules exactly.
- **Tokens only.** Colours, sizes, radii, shadows, durations and easings come from `docs/design-system/tokens.json`
  through the generated `apps/web/src/styles/tokens.css` / `tokens.ts` (`pnpm tokens` regenerates them). `pnpm lint`
  fails on raw colour values and on stale token files.
- **Never invent styles.** If a state, size or variant is not specified, use the closest specified component unchanged
  and mark the call site `// SPEC-GAP: <what is missing>`; list every SPEC-GAP in the PR.
- Items in `docs/design-system/NEW-FUNCTIONALITY.md` marked deferred or "ships later" are shown in the disabled or hidden
  state their screens specify, never with fake functionality.
- Third-party assets (fonts, emoji) are recorded in `docs/asset-licenses.md`.

## Working Rules

- One task per session/PR. Plan first, write failing tests, then the minimal code.
- Every rule change ships with tests from `docs/game-rules.md` §19. Use seeded RNGs or fixed decks.
- Keep the engine and fairness module pure. The engine holds no RNG implementation: the CSPRNG lives in `apps/server`, the seeded test RNG in `packages/engine/test-support` (never exported, never imported by production code; lint and tests enforce this).
- No dependency or infrastructure without an `Accepted` TD.
- Schema change → version bump; the first change to a stored event's shape also adds an upcaster and a fixture (none exists yet: every event is version 1).
- Never log or expose hole cards, discards, seeds, deck order, tokens or secrets.
- Fixtures are synthetic; never commit real user data or secrets.
- Update the docs (and `docs/architecture.md`) when a decision changes them.
- Small commits; messages explain *why*.
