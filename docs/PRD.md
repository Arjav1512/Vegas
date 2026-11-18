# PRD — Vegas

> **"Stockfish, but for poker."** Private online poker with friends, plus a post-hand analysis engine and an AI coach that learns each player's style over time.
>
> **Loop:** Play → Remember → Analyze → Explain → Improve

---

## 0. Document Control

| Field | Value |
|---|---|
| Document | `PRD.md` |
| Product | Vegas |
| PRD version | 0.1 (draft) |
| Architecture reference | `vegas_architecture.excalidraw` — Architecture v0.1 |
| Companion files | `README.md`, `AGENT.md`, `docs/game-rules.md`, `docs/security.md`, `docs/technical-decisions.md`, `docs/mvp-plan.md`, `docs/design.md` |
| Project status | Planned, not started. Private repository. |
| Tech stack | **TBD** — no language, framework, database, host or vendor is selected by this PRD |
| Owner | Repository owner (sole approver of stack, dependencies, infra) |

### 0.1 Source Tags

Every requirement and statement carries a provenance tag. Agents MUST NOT treat `[A]` items as approved decisions.

| Tag | Meaning | Rule for agents |
|---|---|---|
| `[C]` | **Confirmed** — stated in `README.md`, `AGENT.md` or the architecture diagram | Implement as written |
| `[D]` | **Derived** — direct logical consequence of a `[C]` item or of standard No-Limit Hold'em rules | Implement; flag if it conflicts with anything |
| `[A]` | **Assumption** — proposed by this PRD to remove ambiguity; not yet approved | Implement only if marked P0 for the current phase AND owner has not overridden; record in §23 |
| `[OQ-n]` | **Open question** — unresolved; see §22 | Do not decide. Propose options with trade-offs. |

### 0.2 Requirement Language

- **MUST / MUST NOT** — mandatory; a violation fails acceptance.
- **SHOULD / SHOULD NOT** — expected unless a documented reason exists.
- **MAY** — optional.

### 0.3 Requirement IDs

Format: `<AREA>-<NNN>`. Areas:

| Prefix | Area |
|---|---|
| `INV` | System invariants |
| `ENG` | Poker rules engine |
| `EVT` | Hand event pipeline + log |
| `ROOM` | Rooms, seats, invites, live play |
| `AUTH` | Identity, accounts, sessions |
| `PROF` | Profiles, hand history, replay, stats |
| `ANL` | Poker analysis engine |
| `MEM` | Player memory + trends |
| `COACH` | AI coach explanations |
| `KB` | Theory / terminology / history library |
| `UI` | Client application |
| `NFR` | Non-functional |
| `SEC` | Security, privacy, fairness |

---

## 1. Product Overview

### 1.1 Problem Statement

Friends who play poker together online have no tool that (a) hosts private games easily and (b) tells each player, after the fact and in concrete terms, *why* a decision was good or bad and *how their own habits* are costing them. Existing feedback is either absent or generic ("you made a bad move"). `[C]`

### 1.2 Vision `[C]`

Build a complete poker intelligence platform that combines **playing, analysis, coaching, theory and history** in one place. Long-term goal: **the Stockfish of Poker.**

The system must gradually understand **how a player plays**, not only analyze individual hands. `[C]`

### 1.3 The Coaching Bar `[C]`

| Not acceptable | Required |
|---|---|
| "You made a bad move." | "You made this decision because of X. Given the range, position, pot odds and previous action, Z was the better play — and here's why." |

### 1.4 Core Design Rule `[C]`

> **The game engine owns live state. AI coaching is post-hand and advisory.**

- The coach and analysis engine never read, write or influence a live hand.
- No real-time assistance to any player during play.
- Analysis runs only after a hand closes.

---

## 2. Objectives & Success Metrics

### 2.1 Objectives

| ID | Objective | Source |
|---|---|---|
| OBJ-1 | Friends can create a private room, share a link and play No-Limit Texas Hold'em together | `[C]` |
| OBJ-2 | Every completed hand is durably recorded and replayable | `[C]` |
| OBJ-3 | Every completed hand is analyzed after close with concrete numbers (pot odds, equity, position, SPR) | `[C]` |
| OBJ-4 | Each player receives evidence-grounded coaching that references their own tendencies | `[C]` |
| OBJ-5 | Each player can track improvement over time (strengths, leaks, trends) | `[C]` |
| OBJ-6 | Players can learn theory, terminology and poker history inside the product | `[C]` |

### 2.2 Success Metrics `[A]`

All targets below are proposals; owner to confirm (`OQ-14`).

| Metric | Type | Definition | Target (proposed) |
|---|---|---|---|
| Rules correctness | Quality | % of engine test-suite scenarios passing (incl. side pots, all-ins, split pots) | 100% before Phase 3 |
| Hand integrity | Quality | Hands whose event log replays to the identical final state | 100% |
| Analysis latency | Leading | p95 time from hand close → analysis available | ≤ 60 s |
| Coach coverage | Leading | % of closed hands with at least one coach explanation available to each participant who requested it | ≥ 95% |
| Grounding accuracy | Quality | % of numbers in coach output that match analysis features (automated check) | 100% (mismatch = output rejected) |
| Room activation | Leading | % of created rooms that complete ≥ 1 hand | ≥ 60% |
| Coach engagement | Leading | % of active players who open ≥ 1 coach report per session | ≥ 40% |
| Retention | Lagging | Players who play in ≥ 2 distinct weeks within first 30 days | ≥ 30% |
| Improvement signal | Lagging | Players with ≥ 500 hands showing reduced frequency of their top flagged leak over the next 500 hands | Tracked; no target in v1 |

---

## 3. Target Users

### 3.1 Personas `[A]`

README states "play with friends" and "personal poker coach"; personas below are derived assumptions.

| Persona | Description | Primary needs |
|---|---|---|
| **Host** | Creates a room for a friend group | Fast room creation, share link, control seats/blinds, kick/close room |
| **Casual friend** | Joins via link, mostly wants to play | Zero-friction join, clear table UI, reconnect that just works |
| **Improver** | Wants to get better | Hand replay, concrete post-hand analysis, leak tracking, theory library |
| **Learner** | New to poker | Terminology, rules explanations, gentle coach explanations |

### 3.2 User Stories

**Host**
- US-H1: As a host, I want to create a private room and get a shareable link so that friends can join without searching for me. `[C]`
- US-H2: As a host, I want to configure blinds and starting stacks so that the game matches our usual stakes. `[A]`
- US-H3: As a host, I want invite links to expire so that old links can't be used by strangers. `[C]`
- US-H4: As a host, I want to remove a player from my room so that I can manage who plays. `[A]`

**Player**
- US-P1: As a player, I want to join a room from a link and take a seat so that I can start playing quickly. `[C]`
- US-P2: As a player, I want to reconnect to my seat after a network drop so that I don't lose my stack or hand. `[C]`
- US-P3: As a player, I want only legal actions offered to me so that I can't make invalid moves. `[C]`

**Improver / Learner**
- US-I1: As a player, I want to replay any hand I played so that I can review it. `[C]`
- US-I2: As a player, I want a post-hand explanation citing pot odds, equity, position and prior action so that I understand why another line was better. `[C]`
- US-I3: As a player, I want to see my recurring leaks and strengths over time so that I know what to work on. `[C]`
- US-I4: As a player, I want personalized next-step training so that I improve on my specific weaknesses. `[C]`
- US-L1: As a learner, I want to look up poker terms and theory so that I understand the coach's explanations. `[C]`
- US-L2: As a learner, I want to read about poker history and legendary players. `[C]`

**Negative / edge stories**
- US-N1: As a player, I must never see another player's hole cards unless reveal rules allow it. `[C]`
- US-N2: As a player, I must not receive any coaching or analysis while a hand I'm in is still live. `[C]`

---

## 4. Scope

### 4.1 In Scope (overall product) `[C]`

Online poker with friends · private rooms with shareable links · user accounts and profiles · player history and statistics · remembering individual playing styles · post-game hand analysis · AI poker coach · poker theory and strategy · poker terminology and concepts · poker history and legendary players · long-term improvement tracking.

### 4.2 Non-Goals

| Non-goal | Rationale | Source |
|---|---|---|
| Real-time assistance (HUDs, live advice, live equity) during a hand | Violates core design rule; fairness | `[C]` |
| AI influencing or reading live hand state | Violates core design rule | `[C]` |
| Game variants other than No-Limit Texas Hold'em in v1 | Variants are an open decision; NLHE is the only named baseline | `[C]` + `OQ-3` |
| Solver integration in v1 | Diagram: "optional, later"; build order step 9 | `[C]` |
| Real-money wagering, deposits, payouts, cash-out | Not mentioned; carries major legal/licensing burden | `[A]` + `OQ-1` |
| Public matchmaking / stranger lobbies | Product is framed around private games with friends | `[A]` + `OQ-2` |
| Bots / AI opponents seated at tables | Not mentioned | `[A]` |
| Native mobile apps | Client form factor not specified | `[A]` + `OQ-12` |

---

## 5. System Invariants (Never Break)

These are global acceptance gates. Any PR that violates one MUST be rejected.

| ID | Invariant | Source | Verification |
|---|---|---|---|
| INV-1 | Server is authoritative. Never trust client-submitted game state, card values or action legality. | `[C]` | Fuzz tests submitting illegal/forged actions; all rejected |
| INV-2 | Hidden information stays hidden. Never send a player's hole cards or deck state to other clients; never expose them in logs, APIs or analysis until the hand is over and reveal rules allow it. | `[C]` | Per-recipient payload snapshot tests; log scrubbing tests |
| INV-3 | Hand event log is append-only. No updates or deletes; corrections are new events. | `[C]` | Store-level permission + test that UPDATE/DELETE paths do not exist |
| INV-4 | Every event and job carries a schema version. Old events remain replayable. | `[C]` | Replay test over fixtures of every historical schema version |
| INV-5 | Analysis jobs are idempotent. Re-running a job for the same hand and version produces the same result. | `[C]` | Run job twice; byte-identical feature output |
| INV-6 | Live play never blocks on analysis, coaching or any AI call. | `[C]` | Chaos test: analysis/coach down → hands still deal and close |
| INV-7 | Room access requires a valid, unexpired invite token or membership. | `[C]` | Expired/forged/revoked token tests |
| INV-8 | Analysis of a decision uses only information available to the acting player at decision time, plus the hand's final public outcome for context. Hindsight (opponent's unrevealed cards, future board cards) MUST NOT drive the verdict. | `[D]` from INV-2 + coaching standard | Feature-extraction tests with masked inputs |
| INV-9 | A player's coach output MUST NOT reveal an opponent's hole cards that were never shown at showdown (mucked/folded). | `[D]` from INV-2 | Coach output scanner test |
| INV-10 | The rules engine is pure and deterministic: same initial state + same seed + same actions → same result. No I/O. | `[C]` | Property tests |

---

## 6. Feature Inventory & Priority

Priority: **P0** = required for the phase it belongs to; **P1** = fast follow; **P2** = future, design for it.

| # | Feature | Priority | Phase (§21) | Source |
|---|---|---|---|---|
| F1 | NLHE rules engine (pure, deterministic) | P0 | 1 | `[C]` |
| F2 | Hand event schema + append-only log | P0 | 2 | `[C]` |
| F3 | Private rooms, seats, invite links | P0 | 3 | `[C]` |
| F4 | Real-time play over WebSocket | P0 | 3 | `[C]` |
| F5 | Reconnect handling | P0 | 3 | `[C]` |
| F6 | Accounts, sign-in, sessions | P0 | 4 | `[C]` |
| F7 | Profiles | P0 | 4 | `[C]` |
| F8 | Hand history + replay | P0 | 4 | `[C]` |
| F9 | Player statistics | P1 | 4/6 | `[C]` |
| F10 | Post-hand analysis (pot odds, equity, position, SPR) | P0 | 5 | `[C]` |
| F11 | Strategy-baseline comparison | P1 | 5 | `[C]` (`OQ-5` for baseline source) |
| F12 | Player memory + trend aggregation | P0 | 6 | `[C]` |
| F13 | AI coach explanations | P0 | 7 | `[C]` |
| F14 | Personalized next-step training | P1 | 7 | `[C]` |
| F15 | Theory / terminology / history library | P1 | 8 | `[C]` |
| F16 | Solver integration | P2 | 9 | `[C]` |
| F17 | Additional variants (PLO etc.) | P2 | — | `OQ-3` |

---

## 7. Functional Requirements

### 7.1 Poker Rules Engine (`ENG`)

Pure library. No network, storage, clock or global randomness. Owns rules, turn order, pot/stack accounting and legal-action computation. `[C]`

#### 7.1.1 Game Configuration

| Parameter | Type | Constraint | Default | Source |
|---|---|---|---|---|
| `variant` | enum | `NLHE` only in v1 | `NLHE` | `[C]` / `OQ-3` |
| `maxSeats` | int | 2–9 | 6 | `[A]` (range `[A]`, `OQ-4`) |
| `smallBlind` | int (chips) | ≥ 1 | 1 | `[A]` |
| `bigBlind` | int (chips) | ≥ `smallBlind` | 2 | `[A]` |
| `ante` | int (chips) | ≥ 0 | 0 | `[A]` |
| `startingStack` | int (chips) | ≥ `bigBlind` | 200 (100 BB) | `[A]` |
| `actionTimeoutSec` | int | 10–120 | 30 | `[A]` |

Chips are integers. No fractional chips anywhere in the system. `[A]`

#### 7.1.2 Requirements

| ID | Requirement | Source |
|---|---|---|
| ENG-001 | Engine MUST expose a pure transition function `apply(state, action) → Result<newState, RuleError>`; it MUST NOT mutate input. | `[C]` purity |
| ENG-002 | Shuffle MUST be performed from an injected randomness source. Tests use a seedable source so hands are reproducible. | `[C]` |
| ENG-003 | Production shuffle MUST use a cryptographically secure RNG and an unbiased algorithm (Fisher–Yates). The seed/deck order MUST NOT be derivable by clients. | `[A]` fairness |
| ENG-004 | Engine MUST compute `legalActions(state, seat)` returning the exact action set and bet-size bounds (`min`, `max`). | `[C]` |
| ENG-005 | Any action not in `legalActions` MUST be rejected with a typed `RuleError`; state unchanged. | `[C]` INV-1 |
| ENG-006 | Button MUST move one occupied seat clockwise each hand (dead-button rules: see `OQ-13`; v1 uses simple moving button `[A]`). | `[D]` |
| ENG-007 | Blinds: SB is the seat left of button, BB left of SB. **Heads-up exception:** button posts SB and acts first preflop, last postflop. | `[D]` NLHE |
| ENG-008 | Player with stack < blind posts all remaining chips as an all-in blind. | `[D]` |
| ENG-009 | Betting rounds: preflop, flop (3 cards), turn (1), river (1). Burn cards MAY be modelled; if modelled they are hidden info. | `[D]` |
| ENG-010 | Preflop first to act is left of BB (heads-up: button/SB). Postflop first to act is first active seat left of button. | `[D]` |
| ENG-011 | Actions: `FOLD`, `CHECK`, `CALL`, `BET`, `RAISE`, `ALL_IN`. `CHECK` legal only when amount-to-call = 0. | `[D]` |
| ENG-012 | Min bet = big blind. Min raise = previous full raise increment (raise-to ≥ current bet + last full raise size). Max = player's stack (no-limit). | `[D]` |
| ENG-013 | An all-in that is **less than a full raise** MUST NOT reopen betting to players who have already acted and are only facing that incomplete raise; they may only call or fold. | `[D]` |
| ENG-014 | A betting round ends when all non-folded, non-all-in players have acted and matched the highest bet, or only one non-folded player remains. | `[D]` |
| ENG-015 | If all but one player fold, that player wins the pot immediately; no cards are revealed. | `[D]` |
| ENG-016 | If ≤ 1 player can still act (others all-in), remaining board cards are dealt with no further betting. | `[D]` |
| ENG-017 | Side pots MUST be built from all-in contribution levels; each pot lists eligible seats. Folded players' chips remain in pots but they are ineligible. | `[D]` |
| ENG-018 | Uncalled portion of a bet MUST be returned to the bettor before showdown. | `[D]` |
| ENG-019 | Hand ranking: best 5 of 7 cards. Order: straight flush > four of a kind > full house > flush > straight > three of a kind > two pair > one pair > high card. Ace plays high or low (A-2-3-4-5 wheel). Suits never break ties. | `[D]` |
| ENG-020 | Ties split the pot equally; odd chip(s) go to the first eligible winner left of the button. | `[D]` (`OQ-13` to confirm) |
| ENG-021 | Each pot (main and side) is awarded independently, from the last side pot to the main pot. | `[D]` |
| ENG-022 | Showdown order: last aggressor on the river shows first; if no river bet, first active seat left of button shows first. | `[C]` "showdown order" tested; order rule `[D]` |
| ENG-023 | Non-winning hands at showdown MAY be mucked if the player chooses (reveal rules). Default behavior `OQ-6`. | `[A]` |
| ENG-024 | Total chips across stacks + pots MUST be conserved after every transition. | `[D]` |
| ENG-025 | Engine MUST emit a domain event for every state transition (consumed by §7.2). | `[C]` |
| ENG-026 | A player whose action timer expires MUST be auto-checked if check is legal, otherwise auto-folded. Timing is enforced by the Room layer, not the engine; engine receives a `TIMEOUT` action. | `[A]` |
| ENG-027 | Players with zero chips at hand start MUST NOT be dealt in. Re-buy policy: `OQ-7`. | `[A]` |

#### 7.1.3 Engine Interface (language-neutral)

```text
// Pure functions. No I/O.
newHand(tableConfig, seats[], buttonSeat, rng) -> HandState
legalActions(state: HandState, seat: SeatNo) -> LegalActionSet
apply(state: HandState, action: PlayerAction) -> Ok(HandState, DomainEvent[]) | Err(RuleError)
isComplete(state: HandState) -> bool
settle(state: HandState) -> Settlement      // pots, winners, amounts, revealed hands
viewFor(state: HandState, viewer: SeatNo | SPECTATOR) -> RedactedHandView   // INV-2
```

`viewFor` is the **only** function allowed to produce client-facing state. It MUST redact all hole cards except the viewer's own and any legally revealed at showdown, and MUST never include deck order. `[D]`

#### 7.1.4 Mandatory Test Matrix `[C]`

- [ ] Blinds posting (normal, heads-up, short-stacked blind)
- [ ] All four betting rounds, action order pre/postflop, heads-up order
- [ ] Min-bet / min-raise / max (all-in) bounds
- [ ] Incomplete all-in raise does not reopen action
- [ ] Single and multiple side pots (3+ all-ins at different levels)
- [ ] Uncalled bet returned
- [ ] Split pots incl. odd chip
- [ ] All 9 hand categories (royal flush = highest straight flush) + kicker comparisons + wheel straight
- [ ] Board plays (all players tie on board)
- [ ] Showdown order (river aggressor vs no river bet)
- [ ] Everyone folds to BB; walk
- [ ] Chip conservation property test over ≥ 100,000 random seeded hands
- [ ] Determinism: same seed + actions → identical event stream

---

### 7.2 Hand Event Pipeline & Log (`EVT`)

| ID | Requirement | Source |
|---|---|---|
| EVT-001 | Every engine transition MUST be persisted as an ordered event in the Durable Hand Event Log. | `[C]` |
| EVT-002 | Log is append-only (INV-3). Corrections are new events of type `CORRECTION` referencing the original `eventId`. | `[C]` |
| EVT-003 | Every event MUST carry `schemaVersion` (INV-4). | `[C]` |
| EVT-004 | Events MUST be strictly ordered per hand by `seq` (gapless, starting at 1). Duplicate `(handId, seq)` MUST be rejected. | `[A]` |
| EVT-005 | Events MUST capture position, context and outcome: seat positions, stacks, pot sizes, board, action, amount-to-call at decision time. | `[C]` |
| EVT-006 | Hole cards and deck seed MUST be stored in the log (needed for replay/analysis) but encrypted or access-restricted; they MUST NOT be returned by any API except per reveal rules (INV-2). | `[D]` |
| EVT-007 | On `HAND_COMPLETED`, the pipeline MUST enqueue exactly one `AnalyzeHand` job per `(handId, analysisVersion)` asynchronously. | `[C]` |
| EVT-008 | Enqueue failure MUST NOT fail or delay the hand (INV-6). A reconciler MUST periodically find completed hands lacking a job and enqueue them. | `[D]` + `[A]` |
| EVT-009 | Replay: folding all events of a hand through the engine MUST reproduce the stored final state exactly. | `[C]` |
| EVT-010 | Upcasters MUST exist to read every past `schemaVersion` into the current in-memory model. | `[C]` INV-4 |

#### 7.2.1 Event Types `[A]`

| Type | Emitted when |
|---|---|
| `HAND_STARTED` | Hand created: config, seats, stacks, button, deck commitment |
| `BLIND_POSTED` | SB/BB/ante posted |
| `HOLE_CARDS_DEALT` | Per seat (restricted) |
| `ACTION_TAKEN` | Fold/check/call/bet/raise/all-in/timeout |
| `STREET_DEALT` | Flop/turn/river cards |
| `UNCALLED_RETURNED` | Uncalled bet returned |
| `SHOWDOWN_REVEAL` | Player shows hand |
| `SHOWDOWN_MUCK` | Player mucks |
| `POT_AWARDED` | Per pot: winners + amounts |
| `HAND_COMPLETED` | Final stacks; triggers analysis |
| `CORRECTION` | Compensating event (admin/system only) |

---

### 7.3 Rooms, Seats, Invites & Live Play (`ROOM`)

| ID | Requirement | Source |
|---|---|---|
| ROOM-001 | An authenticated user MUST be able to create a private room; creator becomes `owner`. | `[C]` |
| ROOM-002 | Owner MUST be able to generate a shareable invite link containing an opaque, unguessable token (≥ 128 bits entropy). | `[C]` link; entropy `[A]` |
| ROOM-003 | Invite tokens MUST expire. Default TTL 24 h; owner MAY revoke at any time. | `[C]` expiry; TTL `[A]` |
| ROOM-004 | Joining requires a valid unexpired token OR existing membership (INV-7). Successful token join creates a membership. | `[C]` |
| ROOM-005 | Guest (unauthenticated) join: `OQ-8`. v1 default: sign-in required before joining. | `[A]` |
| ROOM-006 | Members MAY sit at an empty seat; a user MUST occupy at most one seat per room. | `[A]` |
| ROOM-007 | A hand starts only when ≥ 2 seated players with chips are `ready`; owner starts the first hand, subsequent hands auto-start after a configurable delay (default 5 s). | `[A]` |
| ROOM-008 | Room lifecycle states: `OPEN → ACTIVE → PAUSED → CLOSED`. Closed rooms accept no new hands; history remains. | `[C]` lifecycle; states `[A]` |
| ROOM-009 | Room/Engine service is the single source of truth for live play. Clients send **intents**; server validates and broadcasts results. | `[C]` |
| ROOM-010 | Each client MUST receive only `viewFor(state, theirSeat)` (INV-2). Spectators get spectator view. | `[C]` |
| ROOM-011 | Every client message MUST include a client-generated `intentId`; server MUST de-duplicate by `intentId` (idempotent actions on retry). | `[A]` |
| ROOM-012 | Action timer enforced server-side (ENG-026). | `[A]` |
| ROOM-013 | **Reconnect:** a disconnected player keeps their seat. Their timer keeps running; on expiry, ENG-026 applies. After N consecutive timed-out hands (default 2) they are set to `sitting_out`. | `[C]` reconnect; policy `[A]` |
| ROOM-014 | On reconnect, server MUST send a full snapshot (`viewFor`) plus `lastSeq`; client then applies deltas. | `[C]` |
| ROOM-015 | Owner MAY pause (between hands only), close, change blinds (effective next hand) and remove a player (effective after current hand; chips handling `OQ-7`). | `[A]` |
| ROOM-016 | Server restart MUST NOT lose an in-progress hand: hand state is recoverable from Live State snapshot + event log. | `[C]` recovery |
| ROOM-017 | Presence (online/away/disconnected) is published to all room members. | `[C]` |

#### 7.3.1 Room State Machine

```mermaid
stateDiagram-v2
    [*] --> OPEN: create
    OPEN --> ACTIVE: first hand starts
    ACTIVE --> PAUSED: owner pause (between hands)
    PAUSED --> ACTIVE: owner resume
    ACTIVE --> OPEN: < 2 eligible players
    OPEN --> CLOSED: owner close / idle timeout
    PAUSED --> CLOSED: owner close / idle timeout
    ACTIVE --> CLOSED: owner close (after current hand)
    CLOSED --> [*]
```

#### 7.3.2 Hand State Machine

```mermaid
stateDiagram-v2
    [*] --> DEALING
    DEALING --> PREFLOP
    PREFLOP --> FLOP: round complete, ≥2 live
    FLOP --> TURN
    TURN --> RIVER
    RIVER --> SHOWDOWN
    PREFLOP --> SETTLED: all but one fold
    FLOP --> SETTLED: all but one fold
    TURN --> SETTLED: all but one fold
    RIVER --> SETTLED: all but one fold
    PREFLOP --> RUNOUT: ≤1 can act
    FLOP --> RUNOUT
    TURN --> RUNOUT
    RUNOUT --> SHOWDOWN
    SHOWDOWN --> SETTLED
    SETTLED --> COMPLETED: persist + emit HAND_COMPLETED
    COMPLETED --> [*]
```

---

### 7.4 Identity & Accounts (`AUTH`)

| ID | Requirement | Source |
|---|---|---|
| AUTH-001 | Users MUST sign in to create rooms, hold membership and receive coaching. | `[C]` accounts |
| AUTH-002 | Sign-in method(s): `OQ-9`. PRD does not choose a provider. | `OQ-9` |
| AUTH-003 | Sessions MUST be revocable; sign-out MUST invalidate the session server-side. | `[A]` |
| AUTH-004 | WebSocket connections MUST authenticate on connect and re-check membership on room join. | `[C]` access checks |
| AUTH-005 | Every API and WS entry point MUST be rate-limited per user and per IP. | `[C]` |
| AUTH-006 | Users MUST be able to delete their account; hand-history treatment on deletion: `OQ-10`. | `[A]` |

### 7.5 Profiles, History, Replay, Stats (`PROF`)

| ID | Requirement | Source |
|---|---|---|
| PROF-001 | Each user has a profile: display name, avatar, join date, hands played. | `[C]` profiles; fields `[A]` |
| PROF-002 | Users can list hands they participated in, filterable by room and date, paginated. | `[C]` |
| PROF-003 | Hand replay MUST step forward/back through every event, rendered from the viewer's perspective (own hole cards + shown cards only). | `[C]` replay; perspective `[D]` |
| PROF-004 | Replay MUST be generated from the event log, not a separate copy. | `[D]` |
| PROF-005 | Stats visibility: own stats always visible to self; visibility to other room members `OQ-11` (default: private `[A]`). | `[A]` |
| PROF-006 | Core stats (see §14.2) recomputed incrementally after each analyzed hand. | `[C]` |

### 7.6 Poker Analysis Engine (`ANL`) — summary

Full spec in §12.

| ID | Requirement | Source |
|---|---|---|
| ANL-001 | Runs only on `COMPLETED` hands (core rule). | `[C]` |
| ANL-002 | Replays the hand and extracts per-decision features: pot odds, equity, ranges, position, SPR, prior action. | `[C]` |
| ANL-003 | Compares each decision to a strategy baseline and emits a classification with confidence. | `[C]` baseline; `OQ-5` source |
| ANL-004 | Idempotent and versioned (INV-5). | `[C]` |
| ANL-005 | Solver integration is optional and later. | `[C]` |

### 7.7 Player Memory (`MEM`) — summary

Full spec in §14.

| ID | Requirement | Source |
|---|---|---|
| MEM-001 | Maintain longitudinal style profile and tendencies per player. | `[C]` |
| MEM-002 | Identify strengths, leaks and progress trends with sample-size thresholds. | `[C]` |

### 7.8 AI Coach (`COACH`) — summary

Full spec in §13.

| ID | Requirement | Source |
|---|---|---|
| COACH-001 | Explanations grounded in the hand's actual data and analysis features. | `[C]` |
| COACH-002 | Cite concrete numbers; reference player's historical tendencies when relevant; state uncertainty; frame as advisory. | `[C]` |
| COACH-003 | Provide personalized next-step training. | `[C]` |
| COACH-004 | LLM provider: `OQ-15`. Coach MUST function (template mode) with no LLM available. | `[C]` TBD; fallback `[A]` |

### 7.9 Knowledge Library (`KB`)

| ID | Requirement | Source |
|---|---|---|
| KB-001 | Curated content: theory/strategy, terminology/concepts, poker history and legendary players. | `[C]` |
| KB-002 | Content stored in the Intelligence + Knowledge Store; search index added only if needed. | `[C]` |
| KB-003 | Each entry has `slug`, `type` (`theory`/`term`/`history`/`player`), `title`, `body` (Markdown), `tags`, `relatedSlugs`, `sources[]`, `reviewedAt`. | `[A]` |
| KB-004 | Coach output MAY link terms to KB entries by slug (e.g. "pot odds" → `/learn/pot-odds`). | `[A]` |
| KB-005 | Content authoring source (human-written vs AI-drafted + human-reviewed): `OQ-16`. Historical claims MUST cite a source. | `[A]` |

---

## 8. User Flows

### 8.1 Create Room → Invite → Play

```mermaid
sequenceDiagram
    actor Host
    actor Friend
    participant C as Client
    participant API as API + Identity
    participant R as Room + Engine
    participant L as Live State
    participant DB as Relational Store

    Host->>C: Create room (blinds, stack, seats)
    C->>API: POST /rooms
    API->>DB: insert room, membership(owner)
    API->>R: initialize room
    R->>L: room snapshot
    API-->>C: roomId
    Host->>C: Create invite
    C->>API: POST /rooms/{id}/invites
    API->>L: store token (TTL)
    API-->>C: https://<host>/join/{token}
    Host-->>Friend: share link (out of band)
    Friend->>C: open link, sign in
    C->>API: POST /invites/{token}/accept
    API->>L: validate token (exists, unexpired, not revoked)
    API->>DB: insert membership
    API-->>C: roomId
    C->>R: WS connect + JOIN_ROOM
    R-->>C: ROOM_SNAPSHOT (redacted)
    Friend->>C: Sit at seat 3
    C->>R: SIT {seat:3, intentId}
    R-->>C: SEAT_UPDATE (broadcast)
```

### 8.2 Live Hand → Close → Analysis → Coach

```mermaid
sequenceDiagram
    participant C as Client(s)
    participant R as Room + Engine
    participant P as Hand Event Pipeline
    participant Q as Job Queue
    participant A as Analysis Engine
    participant M as Memory + Coach
    participant I as Intelligence Store

    R->>P: HAND_STARTED ... events
    C->>R: ACTION intent
    R->>R: engine.apply (validate)
    R->>P: ACTION_TAKEN
    R-->>C: per-seat redacted update
    Note over R,P: ... hand completes ...
    R->>P: HAND_COMPLETED
    P-->>Q: enqueue AnalyzeHand(handId, v) [async, non-blocking]
    R-->>C: HAND_RESULT; next hand starts (no wait)
    Q->>A: AnalyzeHand
    A->>P: read events (replay)
    A->>I: upsert features (keyed handId+version)
    A-->>Q: enqueue UpdateMemory + GenerateCoachReport per participant
    Q->>M: UpdateMemory / GenerateCoachReport
    M->>I: trends, report
    M-->>C: REPORT_READY notification (only after hand closed)
```

### 8.3 Reconnect

1. Client detects socket drop → exponential backoff reconnect (1 s, 2 s, 4 s … cap 30 s). `[A]`
2. On reconnect: `RESUME {roomId, lastSeq}`.
3. Server validates session + membership → sends `ROOM_SNAPSHOT` (current `viewFor`) and `seq`.
4. If player's turn and timer still running → client shows remaining time from server clock.
5. If seat was auto-folded/sat-out meanwhile → snapshot reflects it; client shows notice.

### 8.4 Review & Improve

1. Player opens **Hand History** → selects hand → **Replay**.
2. Replay shows each decision point; decisions with coach notes are marked.
3. Player opens **Coach Report** for the hand: per-decision explanation, numbers, alternatives, confidence.
4. Player opens **Coach Dashboard**: style profile, top leaks, strengths, trend charts, next-step training.
5. Terms in explanations link to the **Theory Library**.

---

## 9. Technical Architecture

> Stack is **TBD**. Components below are logical. Agents MUST propose concrete technologies as options with trade-offs and wait for owner approval (`AGENT.md`).

### 9.1 Component Diagram `[C]`

```mermaid
flowchart LR
    subgraph LIVE["Live play → post-hand intelligence"]
        CA[Client App] --> API[API + Identity]
        API --> RE[Room + Poker Engine]
        RE --> HEP[Hand Event Pipeline]
        HEP --> AE[Poker Analysis Engine]
        AE --> MC[Player Memory + Coach]
    end

    subgraph STORE["Persistence, player memory & learning"]
        RDS[(Relational Domain Store)]
        LSC[(Live State + Cache)]
        HEL[(Durable Hand Event Log)]
        IKS[(Intelligence + Knowledge Store)]
    end

    API -.-> RDS
    RE -.-> LSC
    HEP -.-> HEL
    AE -.-> IKS
    MC -.-> IKS
```

Solid arrows = primary product/processing flow. Dashed = persisted data dependency. `[C]`

### 9.2 Component Responsibilities `[C]`

| Component | Owns | MUST NOT |
|---|---|---|
| Client App | Lobby, share links, table, live actions, profiles, replay, coach dashboard, theory library | Hold authoritative state; compute legality for anything but UI hints |
| API + Identity | Sign-in, sessions, access checks, HTTPS API + WS entry, rate limits, invite-token checks, profile/report reads | Mutate live hand state directly |
| Room + Poker Engine | Room lifecycle, seats, reconnects, rules, turn order, pot/stack/legal-action validation | Call analysis, coach or any AI service |
| Hand Event Pipeline | Append-only history, position/context/outcome, hand-close → async job, idempotent versioned processing | Block the engine on downstream work |
| Poker Analysis Engine | Replay, feature extraction, baseline comparison, (later) solver | Access live hands; produce natural-language prose |
| Player Memory + Coach | Longitudinal tendencies, leaks, trends, explanations, theory linkage, training | Access live hands; invent numbers not in features |

### 9.3 Stores `[C]`

| Store | Holds | Primary writer | Readers | Required properties |
|---|---|---|---|---|
| Relational Domain Store | users, profiles, memberships, rooms, hand metadata, stats, permissions, report references | API + Identity | API | ACID, foreign keys, backups |
| Live State + Cache | presence, room/session snapshots, reconnect state, pub/sub fan-out, expiring invite tokens | Room + Engine | Room, API (token checks) | Low latency, TTL support, pub/sub; loss tolerable only if recoverable from event log |
| Durable Hand Event Log | ordered actions + state transitions, replayable decision context, audit trail, schema versions | Hand Event Pipeline | Pipeline, Analysis, Replay | Append-only, ordered per hand, durable before ack, encrypted restricted fields |
| Intelligence + Knowledge Store | feature snapshots, player trends, coach reports, improvement history, curated theory/terms/history (search index only if needed) | Analysis, Coach | Coach, API | Upsert by `(key, version)`, queryable by player + time |

### 9.4 Boundary Rules

| ID | Rule | Source |
|---|---|---|
| ARCH-001 | Room + Engine has **no** dependency (code, network, queue) on Analysis, Memory or Coach. | `[C]` |
| ARCH-002 | Communication from live to intelligence side is one-way via the event log + job queue. | `[C]` |
| ARCH-003 | The rules engine is a standalone module importable by Room service, Analysis (replay) and tests. | `[D]` |
| ARCH-004 | All jobs carry `jobType`, `jobVersion`, `idempotencyKey = hash(jobType, handId|playerId, version)`. | `[C]` versioned jobs |
| ARCH-005 | Job failures retry with exponential backoff (max 5 attempts `[A]`) then dead-letter with alert. | `[A]` |

### 9.5 Analysis Job State Machine `[A]`

```mermaid
stateDiagram-v2
    [*] --> QUEUED
    QUEUED --> RUNNING
    RUNNING --> SUCCEEDED
    RUNNING --> FAILED_RETRYABLE
    FAILED_RETRYABLE --> QUEUED: backoff, attempts < 5
    FAILED_RETRYABLE --> DEAD_LETTER: attempts = 5
    SUCCEEDED --> [*]
```

### 9.6 Cross-Cutting Controls `[C]`

Authorization + room ownership · input validation + rate limits · telemetry, traces + audit logs · secrets/config · backups + retention · versioned events/jobs · recovery + reconnect handling.

---

## 10. Data Models

Language- and database-neutral. Types: `id` = opaque unique identifier, `ts` = UTC timestamp, `int` = 64-bit integer, `enum` = closed set. All entities include `createdAt: ts`, `updatedAt: ts` unless append-only. Field lists are `[A]` unless tagged.

### 10.1 Relational Domain Store

**User**
| Field | Type | Notes |
|---|---|---|
| `id` | id | PK |
| `email` | string | unique; nullable depending on auth method (`OQ-9`) |
| `displayName` | string | 2–24 chars, unique not required |
| `avatarUrl` | string? | |
| `status` | enum `ACTIVE`,`DELETED` | |

**Profile**
| Field | Type | Notes |
|---|---|---|
| `userId` | id | PK/FK User |
| `bio` | string? | ≤ 280 chars |
| `handsPlayed` | int | denormalized |
| `statsVisibility` | enum `PRIVATE`,`ROOM_MEMBERS` | default `PRIVATE` (`OQ-11`) |

**Room**
| Field | Type | Notes |
|---|---|---|
| `id` | id | PK |
| `ownerId` | id | FK User |
| `name` | string | 1–40 chars |
| `status` | enum `OPEN`,`ACTIVE`,`PAUSED`,`CLOSED` | |
| `config` | TableConfig | §7.1.1; versioned |
| `closedAt` | ts? | |

**Membership**
| Field | Type | Notes |
|---|---|---|
| `roomId` | id | PK part |
| `userId` | id | PK part |
| `role` | enum `OWNER`,`PLAYER` | |
| `joinedVia` | id? | inviteId |
| `removedAt` | ts? | |

**Invite** (canonical record; live token copy in cache)
| Field | Type | Notes |
|---|---|---|
| `id` | id | |
| `roomId` | id | |
| `tokenHash` | string | store hash only, never plaintext |
| `createdBy` | id | |
| `expiresAt` | ts | |
| `revokedAt` | ts? | |
| `maxUses` | int? | `OQ-8` |
| `useCount` | int | |

**HandMeta**
| Field | Type | Notes |
|---|---|---|
| `id` | id | = `handId` in event log |
| `roomId` | id | |
| `handNumber` | int | per room, monotonic |
| `startedAt` / `completedAt` | ts | |
| `participantIds` | id[] | |
| `finalPot` | int | |
| `analysisStatus` | enum `PENDING`,`DONE`,`FAILED` | |
| `eventSchemaVersion` | int | |

**PlayerStats** (aggregate, rebuildable)
| Field | Type |
|---|---|
| `userId` | id |
| `window` | enum `ALL`,`LAST_100`,`LAST_1000`,`LAST_30D` |
| `metrics` | map<string, {value: float, n: int}> |
| `computedFromVersion` | int |

**ReportRef**
| Field | Type |
|---|---|
| `id` | id |
| `userId` | id |
| `handId` | id? |
| `type` | enum `HAND`,`SESSION`,`PERIODIC` |
| `storeKey` | string |

### 10.2 Durable Hand Event Log

**Event envelope** `[C]` fields: ordered, versioned, replayable context. Exact shape `[A]`:

```json
{
  "eventId": "evt_01J...",
  "handId": "hand_01J...",
  "roomId": "room_01J...",
  "seq": 7,
  "type": "ACTION_TAKEN",
  "schemaVersion": 1,
  "occurredAt": "2026-10-15T10:21:33.512Z",
  "visibility": "PUBLIC",
  "payload": {
    "seat": 3,
    "playerId": "usr_01J...",
    "street": "FLOP",
    "action": "RAISE",
    "amount": 60,
    "raiseTo": 60,
    "context": {
      "potBefore": 45,
      "amountToCall": 20,
      "stackBefore": 180,
      "board": ["Kh", "7d", "2c"],
      "positions": { "3": "BTN", "5": "BB" },
      "activeSeats": [3, 5]
    }
  }
}
```

`visibility` ∈ `PUBLIC` | `SEAT_PRIVATE` (e.g. `HOLE_CARDS_DEALT`, readable only by that seat during the hand) | `SYSTEM_RESTRICTED` (deck commitment/seed; never exposed). `[A]`

**Card encoding** `[A]`: two characters — rank `2-9,T,J,Q,K,A` + suit `c,d,h,s`. Example `Ah`, `Td`.

**HAND_STARTED payload** `[A]`
```json
{
  "config": { "variant": "NLHE", "smallBlind": 1, "bigBlind": 2, "ante": 0, "maxSeats": 6 },
  "buttonSeat": 1,
  "seats": [
    { "seat": 1, "playerId": "usr_a", "stack": 200 },
    { "seat": 3, "playerId": "usr_b", "stack": 340 }
  ],
  "deckCommitment": "sha256:…",
  "engineVersion": "1.0.0"
}
```

### 10.3 Intelligence + Knowledge Store

**DecisionFeatures** (one per player decision) `[A]`
```json
{
  "handId": "hand_01J...",
  "decisionIndex": 4,
  "playerId": "usr_b",
  "analysisVersion": 1,
  "street": "TURN",
  "position": "BB",
  "positionRelative": "OOP",
  "playersInHand": 2,
  "actionTaken": { "type": "CALL", "amount": 80 },
  "potBefore": 120,
  "amountToCall": 80,
  "potOdds": 0.4,
  "requiredEquity": 0.4,
  "effectiveStack": 260,
  "spr": 2.17,
  "heroEquityVsRange": { "estimate": 0.31, "ciLow": 0.29, "ciHigh": 0.33, "method": "MONTE_CARLO", "samples": 20000, "seed": 918273 },
  "villainRangeAssumption": { "label": "BTN_open_cbet_double_barrel_v1", "combos": 142, "source": "BASELINE_TABLE" },
  "priorAction": ["BTN raise 6", "BB call", "flop: BB check, BTN bet 14, BB call", "turn: BB check, BTN bet 80"],
  "baseline": { "recommended": "FOLD", "alternatives": ["CALL"], "evDeltaBB": -1.8, "confidence": "MEDIUM" },
  "classification": "MISTAKE",
  "tags": ["CALL_WITHOUT_ODDS", "OOP_TURN_DEFENSE"]
}
```

**PlayerTrend** `[A]`
```json
{
  "playerId": "usr_b",
  "metric": "FOLD_TO_TURN_BARREL",
  "window": "LAST_1000",
  "value": 0.28,
  "n": 64,
  "baselineRange": [0.40, 0.55],
  "direction": "BELOW",
  "confidence": "MEDIUM",
  "computedAt": "2026-10-15T10:30:00Z",
  "analysisVersion": 1
}
```

**CoachReport** — see §13.4.

**KnowledgeEntry** — see KB-003.

### 10.4 Versioning Fields (mandatory)

| Artifact | Version field |
|---|---|
| Event | `schemaVersion` |
| Engine build | `engineVersion` (recorded in `HAND_STARTED`) |
| Analysis output | `analysisVersion` |
| Coach output | `coachVersion` + `promptVersion` + `model` (if LLM) |
| Jobs | `jobVersion` |

---

## 11. API Specification (Proposed) `[A]`

Transport: HTTPS JSON API + WebSocket `[C]`. Paths, payloads and codes below are proposals for consistency; exact framework is TBD. All endpoints require an authenticated session unless marked `public`.

### 11.1 Conventions

- Base path: `/api/v1`
- IDs: opaque strings with type prefix (`usr_`, `room_`, `hand_`, `inv_`, `rep_`).
- Timestamps: ISO-8601 UTC.
- Pagination: `?cursor=<opaque>&limit=<1..100>` → `{ "items": [...], "nextCursor": "..." | null }`.
- Idempotency: mutating requests accept `Idempotency-Key` header.
- Error envelope:

```json
{ "error": { "code": "INVITE_EXPIRED", "message": "Invite link has expired.", "details": {} } }
```

### 11.2 REST Endpoints

| Method | Path | Purpose | Auth | Success | Key errors |
|---|---|---|---|---|---|
| GET | `/me` | Current user + profile | user | 200 | 401 |
| PATCH | `/me/profile` | Update display name, avatar, bio, stats visibility | user | 200 | 400 `VALIDATION` |
| DELETE | `/me` | Delete account (`OQ-10`) | user | 202 | — |
| POST | `/rooms` | Create room `{name, config}` | user | 201 `{roomId}` | 400 `INVALID_CONFIG` |
| GET | `/rooms` | Rooms I'm a member of | user | 200 | — |
| GET | `/rooms/{roomId}` | Room metadata + seats (public view) | member | 200 | 403 `NOT_MEMBER`, 404 |
| PATCH | `/rooms/{roomId}` | Update name/config (next hand) / status pause/resume/close | owner | 200 | 403 `NOT_OWNER`, 409 `HAND_IN_PROGRESS` |
| POST | `/rooms/{roomId}/invites` | Create invite `{ttlSeconds?, maxUses?}` | owner | 201 `{inviteId, url, expiresAt}` | 403 |
| GET | `/rooms/{roomId}/invites` | List active invites | owner | 200 | 403 |
| DELETE | `/rooms/{roomId}/invites/{inviteId}` | Revoke | owner | 204 | 403, 404 |
| GET | `/invites/{token}` | Preview room name + host before joining | public | 200 | 404 `INVITE_INVALID`, 410 `INVITE_EXPIRED` |
| POST | `/invites/{token}/accept` | Become member | user | 200 `{roomId}` | 404, 410, 409 `ROOM_CLOSED` |
| DELETE | `/rooms/{roomId}/members/{userId}` | Remove member | owner | 204 | 403 |
| GET | `/hands?roomId=&from=&to=` | My hand history | user | 200 page | — |
| GET | `/hands/{handId}/replay` | Redacted event stream for viewer | participant | 200 | 403 `NOT_PARTICIPANT`, 409 `HAND_NOT_COMPLETE` |
| GET | `/hands/{handId}/analysis` | My decision features for the hand | participant | 200 / 202 pending | 403, 409 |
| GET | `/hands/{handId}/report` | My coach report | participant | 200 / 202 pending | 403, 409 |
| GET | `/me/stats?window=` | My stats | user | 200 | — |
| GET | `/me/trends` | Strengths, leaks, trends | user | 200 | — |
| GET | `/me/training` | Next-step training items | user | 200 | — |
| GET | `/users/{userId}/stats` | Another user's stats (if visibility allows) | member of shared room | 200 | 403 `STATS_PRIVATE` |
| GET | `/learn?type=&q=` | List/search KB entries | user | 200 | — |
| GET | `/learn/{slug}` | KB entry | user | 200 | 404 |

**Hard rule:** `/hands/{handId}/analysis` and `/report` MUST return `409 HAND_NOT_COMPLETE` for any hand not in `COMPLETED` state (core rule, INV-2). `[D]`

### 11.3 WebSocket Protocol

Endpoint: `/ws` (authenticated on upgrade). Frames are JSON:

```json
{ "type": "ACTION", "roomId": "room_…", "intentId": "c-7f3a…", "payload": { … } }
```

**Client → Server**

| Type | Payload | Notes |
|---|---|---|
| `JOIN_ROOM` | `{roomId}` | Membership check (INV-7) |
| `RESUME` | `{roomId, lastSeq}` | Reconnect |
| `SIT` | `{seat, buyIn?}` | Buy-in policy `OQ-7` |
| `STAND` | `{}` | Effective after current hand |
| `SIT_OUT` / `SIT_IN` | `{}` | |
| `READY` | `{}` | |
| `ACTION` | `{handId, action: FOLD\|CHECK\|CALL\|BET\|RAISE\|ALL_IN, amount?}` | `amount` = raise-to total for BET/RAISE |
| `SHOW_OR_MUCK` | `{handId, choice: SHOW\|MUCK}` | Per reveal rules `OQ-6` |
| `START_HAND` | `{}` | Owner, first hand only |
| `PING` | `{t}` | Heartbeat every 15 s `[A]` |

**Server → Client**

| Type | Payload | Notes |
|---|---|---|
| `ROOM_SNAPSHOT` | full `viewFor` + `seq` | On join/resume |
| `SEAT_UPDATE` | seats, stacks, presence | |
| `HAND_STARTED` | button, blinds, own hole cards only | |
| `TURN` | `{seat, legalActions, minRaiseTo, maxRaiseTo, deadline}` | `legalActions` only sent to acting seat |
| `ACTION_APPLIED` | `{seat, action, amount, pot, stacks, seq}` | Broadcast |
| `STREET` | `{street, board, seq}` | |
| `SHOWDOWN` | revealed hands only | |
| `HAND_RESULT` | pots, winners, amounts, final stacks | |
| `ACK` | `{intentId}` | Intent accepted |
| `REJECT` | `{intentId, code}` | e.g. `NOT_YOUR_TURN`, `ILLEGAL_ACTION`, `BAD_AMOUNT`, `STALE_HAND` |
| `REPORT_READY` | `{handId}` | Sent only after hand `COMPLETED` |
| `PONG` | `{t, serverTime}` | Clock sync |
| `ERROR` | `{code, message}` | |

**Ordering:** every state-bearing server frame carries `seq`. A client that detects a gap MUST send `RESUME`. `[A]`

### 11.4 Error Codes `[A]`

`UNAUTHENTICATED`, `NOT_MEMBER`, `NOT_OWNER`, `NOT_PARTICIPANT`, `INVITE_INVALID`, `INVITE_EXPIRED`, `INVITE_REVOKED`, `ROOM_CLOSED`, `ROOM_FULL`, `SEAT_TAKEN`, `ALREADY_SEATED`, `NOT_YOUR_TURN`, `ILLEGAL_ACTION`, `BAD_AMOUNT`, `STALE_HAND`, `HAND_IN_PROGRESS`, `HAND_NOT_COMPLETE`, `STATS_PRIVATE`, `RATE_LIMITED`, `VALIDATION`, `INTERNAL`.

---

## 12. Poker Analysis Engine Specification

### 12.1 Pipeline

```text
AnalyzeHand(handId, analysisVersion):
  1. Load events for handId (upcast to current schema).
  2. Replay through rules engine; assert final state == stored final state, else FAIL (integrity alert).
  3. For each player decision (ACTION_TAKEN with a choice, excluding forced blinds):
       a. Build the decision-time information set for that player (own cards, board so far, public action history).
       b. Compute features (§12.2) using ONLY that information set (INV-8).
       c. Compare to baseline (§12.3) → classification + confidence.
  4. Upsert DecisionFeatures keyed (handId, decisionIndex, playerId, analysisVersion).
  5. Enqueue UpdateMemory(playerId) and GenerateCoachReport(handId, playerId) for each participant.
```

Deterministic: Monte Carlo seeds derived from `hash(handId, decisionIndex, analysisVersion)` (INV-5). `[A]`

### 12.2 Features `[C]` (formulas `[D]`)

| Feature | Definition |
|---|---|
| `potBefore` | Total chips in all pots + current-street bets before the player acts |
| `amountToCall` | Highest current bet − player's current-street contribution (capped at stack) |
| `potOdds` / `requiredEquity` | `amountToCall / (potBefore + amountToCall)` |
| `effectiveStack` | min(player stack, largest opposing active stack) before the action |
| `spr` | `effectiveStack / potBefore` at the decision |
| `position` | Seat label (`BTN`,`SB`,`BB`,`UTG`,`HJ`,`CO`, …) by table size |
| `positionRelative` | `IP` if player acts last on this street among remaining players, else `OOP` |
| `playersInHand` | Non-folded players at the decision |
| `heroEquityVsRange` | Equity of player's hand vs assumed opponent range(s), all-in to river, with confidence interval |
| `villainRangeAssumption` | Range used, how derived (baseline table / opponent-model), combo count |
| `priorAction` | Ordered public actions leading to the decision |
| `betSizeRatio` | Bet or raise size ÷ `potBefore` |
| `mdf` (facing bet) | `1 − bet / potBefore`, where `potBefore` already includes the bet (= pot before bet ÷ (pot before bet + bet)) `[D]` |
| `impliedOddsNote` | Optional qualitative flag; never presented as a precise number `[A]` |

### 12.3 Baseline Comparison

| ID | Requirement | Source |
|---|---|---|
| ANL-010 | Baseline source is **open** (`OQ-5`): options include hand-authored preflop charts + heuristic postflop rules, precomputed solver outputs, or a trained model. | `OQ-5` |
| ANL-011 | Output classification enum: `GOOD`, `ACCEPTABLE`, `INACCURACY`, `MISTAKE`, `BLUNDER`, `UNCLEAR`. Thresholds in EV big-blinds are `[A]`: `INACCURACY` 0.5–2 BB, `MISTAKE` 2–5 BB, `BLUNDER` > 5 BB. | `[A]` (Stockfish-style labels) |
| ANL-012 | Every classification MUST carry `confidence ∈ {LOW, MEDIUM, HIGH}` and the reason for uncertainty (range estimated, low sample, multiway). | `[C]` state uncertainty |
| ANL-013 | When baseline cannot evaluate a spot (e.g. multiway postflop in v1), classification MUST be `UNCLEAR`, not a guess. | `[A]` |
| ANL-014 | Equity estimates MUST report method, sample count and 95% CI. Exact enumeration MAY be used when cheap (e.g. river, heads-up). | `[C]` uncertainty |
| ANL-015 | Feature computation MUST NOT use cards the acting player could not see at decision time (INV-8). Opponent hands revealed at showdown MAY be shown in the report as *outcome context* only, clearly labelled. | `[D]` |

### 12.4 Acceptance Tests

- [ ] Pot odds, SPR, MDF unit tests against hand-computed fixtures (≥ 20 spots)
- [ ] Equity: AhAs vs KdKc preflop within ±1% of 0.82 (approx known value) with ≥ 20,000 samples; exact river equity matches enumeration
- [ ] Re-running `AnalyzeHand` with same version → byte-identical outputs
- [ ] Masking test: changing an opponent's unrevealed hole cards does not change any feature or classification for the hero
- [ ] Replay-mismatch hand → job fails with `INTEGRITY_ERROR`, alert raised, no features written

---

## 13. AI Coach Specification

### 13.1 Principles `[C]`

1. Grounded in the hand's actual data — never generic.
2. Cite concrete numbers (pot odds, equity, SPR) when used.
3. Reference the player's historical tendencies when relevant.
4. State uncertainty when equity or ranges are estimated.
5. Advisory framing, never certainty.
6. Post-hand only.

### 13.2 Inputs (closed set) `[A]`

The coach receives **only**: the player's `DecisionFeatures` for the hand, the player's redacted replay, the player's relevant `PlayerTrend` records, and KB slugs. It MUST NOT receive raw event log rows, other players' private data, or unrevealed cards (INV-9).

### 13.3 Requirements

| ID | Requirement | Source |
|---|---|---|
| COACH-010 | Each explanation follows the structure: **What you did → Why (likely reasoning) → What the numbers say → Better line → Why it's better → Your pattern (if any) → Confidence.** | `[C]` README template |
| COACH-011 | Every number in the output MUST appear in the input features (exact or rounded to stated precision). A validator MUST reject output containing unmatched numbers. | `[C]` grounding; validator `[A]` |
| COACH-012 | Output MUST include `confidence` and an explicit uncertainty sentence when any input confidence is `LOW`/`MEDIUM`. | `[C]` |
| COACH-013 | Language MUST be advisory ("likely better", "the numbers favour"), never absolute ("this is the correct play"). Banned phrase list maintained in tests. | `[C]` |
| COACH-014 | Tendency references MUST only cite trends meeting sample thresholds (§14.3) and include `n`. | `[A]` |
| COACH-015 | Template mode: if LLM unavailable or validation fails twice, render a deterministic template from features. | `[A]` |
| COACH-016 | Coach prioritizes: at most 3 decisions per hand report, ordered by `|evDeltaBB|`; `GOOD` decisions MAY be praised briefly. | `[A]` |
| COACH-017 | Coach output is cached by `(handId, playerId, coachVersion, promptVersion, model)`. | `[C]` idempotent/versioned |
| COACH-018 | Terms with a KB entry SHOULD be linked by slug. | `[A]` |
| COACH-019 | Next-step training: from top 3 leaks, generate drills (spot description + question + correct answer + explanation) built from the player's own past hands where possible. | `[C]` personalized training; format `[A]` |

### 13.4 CoachReport Schema `[A]`

```json
{
  "reportId": "rep_01J...",
  "handId": "hand_01J...",
  "playerId": "usr_b",
  "coachVersion": 1,
  "promptVersion": "hand-v1",
  "model": "TBD | TEMPLATE",
  "generatedAt": "2026-10-15T10:31:02Z",
  "summary": "One costly turn call; preflop and flop play were standard.",
  "decisions": [
    {
      "decisionIndex": 4,
      "street": "TURN",
      "classification": "MISTAKE",
      "whatYouDid": "Called 80 into 120 out of position.",
      "likelyReasoning": "You had top pair on the flop and the turn did not change the board much.",
      "numbers": { "potOdds": 0.40, "equity": 0.31, "spr": 2.17 },
      "betterLine": "FOLD",
      "why": "You needed about 40% equity to call. Against a typical button double-barrel range your hand has about 31% (estimated range, ±2%), so calling likely loses chips over time.",
      "yourPattern": { "metric": "FOLD_TO_TURN_BARREL", "value": 0.28, "n": 64, "text": "You fold to turn bets 28% of the time over 64 spots; a common range is 40–55%." },
      "confidence": "MEDIUM",
      "uncertainty": "Opponent range is estimated, not known.",
      "learnLinks": ["pot-odds", "minimum-defense-frequency"]
    }
  ]
}
```

### 13.5 Example — Required Quality Bar

> **Turn, you called 80 into 120 out of position.** You likely called because you had top pair and the turn looked safe. The pot was offering you 40% pot odds, so you needed about 40% equity. Against a typical button range that bets flop and turn, your hand has roughly **31%** (estimated, ±2%). Folding was likely the better play. This fits a pattern: you fold to turn bets **28%** of the time over **64** spots, below the usual 40–55%. *Confidence: medium — the opponent's range is an estimate.*

### 13.6 Acceptance Tests

- [ ] Validator rejects outputs with any number not present in inputs
- [ ] Validator rejects outputs containing opponent cards not revealed at showdown
- [ ] Banned absolute phrases absent across 200 generated fixtures
- [ ] Template mode produces a valid report with LLM disabled
- [ ] Report endpoint returns 409 while hand is live

---

## 14. Player Memory & Trends

### 14.1 Requirements

| ID | Requirement | Source |
|---|---|---|
| MEM-010 | `UpdateMemory(playerId)` incrementally updates stats and trends from new `DecisionFeatures`; idempotent per `(playerId, handId, analysisVersion)`. | `[C]` |
| MEM-011 | All aggregates MUST be fully rebuildable from the event log + analysis (no data only living in aggregates). | `[D]` INV-3/4 |
| MEM-012 | Track windows: `ALL`, `LAST_100`, `LAST_1000`, `LAST_30D`. | `[A]` |
| MEM-013 | Leak = metric outside baseline range with sample ≥ threshold, OR repeated decision tag (e.g. `CALL_WITHOUT_ODDS`) with rate above baseline. Strength = the inverse. | `[C]` leaks/strengths; rule `[A]` |
| MEM-014 | Progress trend = change in a leak metric between consecutive windows, with direction and significance flag. | `[C]` |
| MEM-015 | Style profile label derived from VPIP/PFR/AF: e.g. Tight-Aggressive, Loose-Passive. Labels shown only with ≥ 200 hands. | `[A]` |
| MEM-016 | Memory is per player about **their own** play. Modelling of opponents for a player's benefit: `OQ-17`. | `[A]` |

### 14.2 Core Metrics `[A]`

| Metric | Definition |
|---|---|
| VPIP | % hands voluntarily put chips in preflop |
| PFR | % hands raised preflop |
| 3-Bet % | % of opportunities to re-raise preflop that were taken |
| Fold to 3-Bet | % fold when facing a 3-bet after opening |
| AF | (bets + raises) / calls, postflop |
| C-Bet % | % flop bets as preflop aggressor when given opportunity |
| Fold to C-Bet | % fold to flop c-bet |
| Fold to Turn Barrel | % fold to turn bet after calling flop bet |
| WTSD | % went to showdown when saw flop |
| W$SD | % won money at showdown |
| BB/100 | Net big blinds won per 100 hands |
| Mistake rate | `MISTAKE`+`BLUNDER` decisions per 100 decisions |

### 14.3 Sample-Size Thresholds `[A]`

| Use | Minimum `n` |
|---|---|
| Show metric to player | 20 opportunities (with "small sample" badge < 100) |
| Flag as leak/strength | 50 opportunities |
| Coach cites as pattern | 30 opportunities, always with `n` |
| Style label | 200 hands |

---

## 15. Knowledge Library

| ID | Requirement | Source |
|---|---|---|
| KB-010 | Sections: **Theory & Strategy**, **Terminology & Concepts**, **History**, **Legendary Players**. | `[C]` |
| KB-011 | v1 seed: ≥ 60 terms, ≥ 15 theory articles, ≥ 10 history/player entries before Phase 8 exit. | `[A]` |
| KB-012 | Every factual historical claim cites ≥ 1 source in `sources[]`. | `[A]` |
| KB-013 | Theory articles MUST stay consistent with analysis formulas (§12.2); shared definitions single-sourced. | `[A]` |
| KB-014 | Search: simple title/tag filter in v1; full-text/semantic index only if needed (diagram). | `[C]` |

---

## 16. UI / UX Guidelines

Client screens are `[C]` (diagram: lobby, share links, table, live actions, profiles, replay, coach dashboard, theory library). Layout and behaviour details are `[A]`. Visual identity: `OQ-12`.

### 16.1 Screens

| Screen | Must show | Must not show |
|---|---|---|
| Lobby | My rooms, create room, join via link, recent coach reports | Any public room list (private-only `[A]`) |
| Invite preview | Room name, host name, seats free, Join button | Other members' stats |
| Table | Seats, stacks, bets, pot(s) incl. side pots, board, own hole cards, action timer, legal action buttons, bet slider bounded by `minRaiseTo`/`maxRaiseTo`, presence | Any analysis, equity, odds, coach content, opponent stats (core rule) |
| Hand result | Winners, amounts, revealed hands, "Report will be ready shortly" | Report content until ready |
| Hand history | Paginated list: date, room, position, net result, classification badge | |
| Replay | Step controls (start, back, forward, end, autoplay), street markers, decision markers with coach flags | Unrevealed opponent cards |
| Coach report | Per-decision cards (§13.4), numbers, confidence, learn links | Absolute verdict language |
| Coach dashboard | Style label (if n ≥ 200), top 3 leaks, top 3 strengths, trend charts per window, training items | Metrics below display threshold without badge |
| Profile | Display name, avatar, hands played, stats (per visibility) | Email to others |
| Theory library | Sections, search, entry pages, related links | |

### 16.2 Interaction Rules `[A]`

- UI-001: Action buttons render only from server `legalActions`; client never computes legality authoritatively.
- UI-002: Buttons disable immediately on click until `ACK`/`REJECT` to prevent double submit.
- UI-003: Timer is rendered from server `deadline` adjusted by `PONG` clock offset.
- UI-004: Disconnected state shows a non-blocking banner with retry status; table remains visible from last snapshot.
- UI-005: Amounts display in chips by default with BB toggle.
- UI-006: All cards have text alternatives (e.g. "Ace of hearts"); colour is never the only suit indicator.
- UI-007: Keyboard shortcuts for fold/check-call/raise; touch targets ≥ 44 px.
- UI-008: WCAG 2.1 AA contrast for all text.
- UI-009: Coach report language is plain English first, jargon linked to library.
- UI-010: Responsive from 360 px width to desktop.

---

## 17. Non-Functional Requirements

Targets are `[A]` unless tagged; owner to confirm (`OQ-14`).

| ID | Category | Requirement |
|---|---|---|
| NFR-001 | Latency | Action intent → broadcast to all clients: p95 ≤ 250 ms, p99 ≤ 500 ms (same region) |
| NFR-002 | Latency | Engine `apply()` p99 ≤ 2 ms per action |
| NFR-003 | Latency | Hand close → analysis available p95 ≤ 60 s; coach report p95 ≤ 120 s |
| NFR-004 | Isolation | Analysis/coach outage causes **zero** impact on live play (INV-6) `[C]` |
| NFR-005 | Durability | An acknowledged action is never lost: event persisted before `ACK` |
| NFR-006 | Recovery | Room service restart: in-progress hands resume within 10 s from snapshot + log `[C]` recovery |
| NFR-007 | Scale (v1) | 500 concurrent rooms, 3,000 concurrent connections, 50 hands/s sustained |
| NFR-008 | Availability | 99.5% monthly for live play in v1 |
| NFR-009 | Observability | Traces across API → Room → Pipeline → Analysis → Coach with `handId` correlation; metrics for action latency, job lag, DLQ depth, validator rejections `[C]` telemetry |
| NFR-010 | Audit | Owner actions, membership changes, invite creation/revocation, corrections are audit-logged `[C]` |
| NFR-011 | Backups | Relational store and event log backed up daily; restore tested quarterly `[C]` backups |
| NFR-012 | Reproducibility | Any historical hand replayable bit-for-bit given its `engineVersion` |
| NFR-013 | Cost | AI calls only post-hand, cached per version; per-hand coach cost cap `OQ-15` |
| NFR-014 | Testability | Rules engine ≥ 95% branch coverage `[A]`; every rule change has tests `[C]` |

---

## 18. Security, Privacy & Fairness

| ID | Requirement | Source |
|---|---|---|
| SEC-001 | Server-authoritative state; all client input validated and rate-limited. | `[C]` |
| SEC-002 | Per-recipient redaction via `viewFor` is the only path to client-visible game state. Code review checklist item. | `[C]` |
| SEC-003 | Logs, traces and error messages MUST NOT contain hole cards, deck order, seeds, invite tokens or session secrets. Automated scrubber test. | `[C]` |
| SEC-004 | Hole cards and deck data at rest encrypted or in an access-restricted field/table; only the pipeline/replay service identity can read. | `[A]` |
| SEC-005 | Production RNG: CSPRNG; seeds never persisted in plaintext; deck commitment hash stored at `HAND_STARTED`. Provably-fair reveal to players: `OQ-18`. | `[A]` |
| SEC-006 | Invite tokens: ≥ 128-bit random, stored hashed, TTL, revocable, rate-limited acceptance (e.g. 10/min/IP). | `[C]` + `[A]` |
| SEC-007 | Authorization checked per request: membership for room reads, ownership for room mutations, participation for hand replay/analysis/report. | `[C]` |
| SEC-008 | Live-assistance prevention: no endpoint returns analysis/equity for a non-completed hand; `REPORT_READY` sent only post-hand. | `[C]` |
| SEC-009 | Collusion / multi-accounting detection: `OQ-19` (lower risk in friends-only, no-money v1). | `[A]` |
| SEC-010 | Secrets in a managed secret store/config, never in repo. | `[C]` |
| SEC-011 | Retention and deletion policy for hand histories: `OQ-10`. | `[C]` open |
| SEC-012 | LLM calls (if any) send only the coach input set (§13.2); no emails or identifiers beyond opaque IDs. Provider data-retention terms reviewed before selection. | `[A]` |
| SEC-013 | Legal: if any real-money element is ever considered, it requires legal review first (`OQ-1`). | `[A]` |
| SEC-014 | Transport: HTTPS/WSS only. | `[C]` HTTPS |

---

## 19. Edge Cases

| # | Case | Expected behaviour | Ref |
|---|---|---|---|
| E1 | Player disconnects on their turn | Timer continues; timeout → check if legal else fold | ROOM-013, ENG-026 |
| E2 | Player disconnects mid-hand, not their turn | Seat retained, hand continues; skipped only when their turn times out | ROOM-013 |
| E3 | Duplicate action (client retry) | Same `intentId` → same `ACK`, no second application | ROOM-011 |
| E4 | Action arrives after timeout fired | `REJECT STALE_HAND`/`NOT_YOUR_TURN` | ROOM-012 |
| E5 | Bet below min raise but not all-in | `REJECT BAD_AMOUNT` | ENG-012 |
| E6 | Short all-in raise | Does not reopen betting to players who already acted | ENG-013 |
| E7 | Three players all-in for different amounts | Main + 2 side pots, correct eligibility | ENG-017 |
| E8 | Split pot with odd chip | Odd chip to first eligible winner left of button | ENG-020 |
| E9 | Board plays for everyone | Pot split among all showdown players | ENG-019 |
| E10 | Everyone folds to BB | BB wins; no flop dealt; analysis skips BB (no decision) | ENG-015 |
| E11 | Only 2 players and one busts | Room → `OPEN`; no hand starts | ROOM-007 |
| E12 | Heads-up transition from 3-handed | Heads-up blind/action order applies next hand | ENG-007 |
| E13 | Blinds changed during hand | Applied next hand only | ROOM-015 |
| E14 | Owner closes room mid-hand | Hand finishes, then room closes | ROOM-008 |
| E15 | Owner leaves / deletes account | Ownership transfer: `OQ-20`; default room closes `[A]` | — |
| E16 | Expired invite clicked | `410 INVITE_EXPIRED`, friendly message | ROOM-003 |
| E17 | Already-member opens invite | Redirect to room, no new membership | ROOM-004 |
| E18 | Room full when joining | Membership granted; seating blocked; may spectate `[A]` | ROOM-006 |
| E19 | Server restart mid-hand | Hand resumes from snapshot + log | ROOM-016 |
| E20 | Analysis job crashes repeatedly | DLQ + alert; `analysisStatus=FAILED`; UI shows "Analysis unavailable" | ARCH-005 |
| E21 | Event log replay mismatch | `INTEGRITY_ERROR`, alert, no features written | §12.4 |
| E22 | LLM returns ungrounded numbers | Validator rejects → retry once → template mode | COACH-011/015 |
| E23 | Player requests report for live hand | `409 HAND_NOT_COMPLETE` | §11.2 |
| E24 | Opponent mucked at showdown | Their cards never appear in any client view, replay or report | INV-9 |
| E25 | Same user opens two tabs | Both receive same seat view; actions de-duplicated; one seat only | ROOM-006 |
| E26 | Schema v1 event read after v2 deploy | Upcaster reads it; replay identical | EVT-010 |
| E27 | Player with tiny sample asks for leaks | "Not enough hands yet" with progress to threshold | §14.3 |
| E28 | Multiway postflop spot | Classification `UNCLEAR` if baseline unsupported | ANL-013 |
| E29 | Clock skew on client | Timer uses server deadline + offset | UI-003 |
| E30 | Removed member holds old invite | Membership removal + token revocation policy: `OQ-8` | — |

---

## 20. Testing Strategy & Global Acceptance Criteria

### 20.1 Test Layers

| Layer | Scope | Gate |
|---|---|---|
| Unit | Rules engine, hand evaluator, pot builder, feature formulas | Every PR |
| Property | Chip conservation, determinism, legal-action closure, redaction | Every PR (≥ 10k cases) |
| Golden replay | Fixture hands across all event schema versions | Every PR |
| Integration | API + Room + stores, invite flow, reconnect | Every PR touching those modules |
| Contract | WS/REST payload schemas | Every PR |
| Security | Redaction snapshots, log scrubbing, authz matrix | Every PR |
| Chaos | Kill analysis/coach/queue during play | Before each phase exit from Phase 5 |
| Load | NFR-001/007 | Before Phase 4 exit |
| Coach eval | Grounding validator + rubric on fixture set | Every coach/prompt change |

### 20.2 Definition of Done (every change)

- [ ] Tests written for new/changed behaviour; all green
- [ ] No invariant (§5) weakened
- [ ] No new dependency or infra without owner approval (stack TBD)
- [ ] Event/job schema changes bump version + upcaster + fixture
- [ ] `AGENT.md` and architecture diagram updated if architecture changed
- [ ] No secrets, tokens or real user data committed
- [ ] Commit message explains *why*

---

## 21. Implementation Roadmap

Phases follow the confirmed build order in `AGENT.md` `[C]`. Exit criteria are `[A]` unless noted. **Phase 0 is a prerequisite added by this PRD** because the stack is TBD.

### Phase 0 — Decisions (blocking) `[A]`

- [ ] Owner resolves blocking open questions: `OQ-1`, `OQ-3`, `OQ-4`, `OQ-6`, `OQ-13`, language and repo tooling (`OQ-21`). Sign-in (`OQ-9`), hosting (`OQ-21`) and stores (`OQ-22`) are decided before the phases that first need them (`technical-decisions.md` §4)
- [ ] Agent produces options memos (≥ 2 options, trade-offs) for the Phase 0/1 decisions → owner approval (language: `docs/adr/0001-language-for-engine-and-backend.md`)
- [ ] Repo skeleton, CI, lint, test runner approved
- **Exit:** decisions recorded in `AGENT.md` + ADRs in `docs/adr/`

### Phase 1 — Poker rules engine `[C]`

- [ ] Card, deck (injected RNG), hand evaluator
- [ ] Hand state, blinds, betting rounds, legal actions, side pots, settlement
- [ ] `viewFor` redaction
- [ ] Full test matrix §7.1.4
- **Exit:** all ENG requirements pass; 100k-hand property run clean; zero I/O in module

### Phase 2 — Hand event schema + append-only log `[C]`

- [ ] Event envelope + all event types (§7.2.1) at `schemaVersion=1`
- [ ] Append-only writer with `(handId, seq)` uniqueness
- [ ] Replay function + golden fixtures
- [ ] Upcaster framework (with a dummy v0→v1 test)
- **Exit:** EVT-001…010 pass; replay identity on all fixtures

### Phase 3 — Rooms, seats, invite links, WebSocket play `[C]`

- [ ] Room lifecycle, seating, ready/start, auto-next-hand
- [ ] Invite create/preview/accept/revoke with TTL
- [ ] WS protocol §11.3, intent de-dup, timers, reconnect/resume
- [ ] Live State snapshots + crash recovery
- [ ] Minimal table UI
- **Exit:** 6 real users play 100 hands with forced disconnects; zero invariant violations; NFR-001 met in staging

### Phase 4 — Accounts, profiles, hand history, replay `[C]`

- [ ] Auth per `OQ-9`, sessions, rate limits
- [ ] Profile CRUD, hand list, replay viewer
- [ ] Basic stats (VPIP, PFR, BB/100)
- **Exit:** AUTH, PROF requirements pass; authz matrix tests green; load test NFR-007

### Phase 5 — Post-hand analysis `[C]`

- [ ] Job queue + reconciler + DLQ
- [ ] Feature extraction §12.2, equity estimator with CI
- [ ] Baseline v1 per `OQ-5` decision; classification + confidence
- [ ] Analysis endpoint
- **Exit:** §12.4 tests pass; chaos test proves INV-6; p95 ≤ 60 s

### Phase 6 — Player memory + trends `[C]`

- [ ] Metrics §14.2, windows, thresholds §14.3
- [ ] Leak/strength detection, progress trends
- [ ] Coach dashboard (data only)
- **Exit:** aggregates rebuild from scratch equal incremental results

### Phase 7 — AI coach explanations `[C]`

- [ ] Provider per `OQ-15` (or template-only)
- [ ] Prompt contract, grounding validator, template fallback
- [ ] Hand reports + next-step training
- **Exit:** §13.6 tests pass; 0 ungrounded numbers in 200-fixture eval

### Phase 8 — Theory, terminology, history library `[C]`

- [ ] KB schema, seed content (KB-011), library UI, coach links
- **Exit:** KB-010…014 met

### Phase 9 — Optional solver integration `[C]`

- [ ] Solver evaluation memo → owner approval
- [ ] Baseline adapter behind `analysisVersion` bump
- **Exit:** solver baseline improves agreement on benchmark set; old reports remain reproducible

---

## 22. Open Questions

| ID | Question | Owner | Blocking for |
|---|---|---|---|
| OQ-1 | Play money only, or any real-money component ever? Jurisdiction? | Owner / legal | Phase 0 |
| OQ-2 | Private rooms only, or public lobbies/matchmaking later? | Owner | Phase 3 design |
| OQ-3 | Variants beyond NLHE? Tournaments (SNG/MTT) or cash-style only? | Owner | Phase 1 (schema extensibility) |
| OQ-4 | Max seats per table (6-max, 9-max, both)? | Owner | Phase 1 |
| OQ-5 | Strategy baseline source: heuristics/charts, precomputed solver data, trained model? | Owner + eng | Phase 5 |
| OQ-6 | Showdown reveal rules: auto-show winners, allow mucking losers, "show anyway" option? | Owner | Phase 1 |
| OQ-7 | Chips economy: fixed buy-in, re-buys, top-ups, persistent bankroll across rooms? | Owner | Phase 3 |
| OQ-8 | Guest joins without account? Invite max-uses? Revoke all invites when member removed? | Owner | Phase 3 |
| OQ-9 | Sign-in methods (email magic link, OAuth providers, password)? | Owner | Phase 4 |
| OQ-10 | Hand-history retention; behaviour on account deletion (anonymize vs delete; impact on other players' replays)? | Owner / legal | Phase 4 |
| OQ-11 | Can room members see each other's stats/style profiles? | Owner | Phase 4 |
| OQ-12 | Client form factor (web, PWA, native) and visual identity? | Owner / design | Phase 3 |
| OQ-13 | Dead-button rule and odd-chip rule confirmation | Owner | Phase 1 |
| OQ-14 | Confirm success metric and NFR targets | Owner | Phase 3 |
| OQ-15 | LLM provider, cost cap per report, data-retention constraints | Owner | Phase 7 |
| OQ-16 | KB authoring: human-written vs AI-drafted + human-reviewed; licensing of historical content | Owner | Phase 8 |
| OQ-17 | Should a player's coach use models of their friends' tendencies (exploitative advice), or only their own play? Privacy implications. | Owner | Phase 6 |
| OQ-18 | Provably-fair shuffle verification exposed to players? | Owner | Phase 3 |
| OQ-19 | Collusion / multi-accounting detection needed for v1? | Owner | Phase 4 |
| OQ-20 | Room ownership transfer when owner leaves | Owner | Phase 3 |
| OQ-21 | Language(s), frameworks, hosting | Owner | Phase 0 (language, tooling); Phase 3 (hosting) |
| OQ-22 | Concrete technology for each of the 4 stores | Owner | Phases 2–5 (per store; see `technical-decisions.md` §4) |
| OQ-23 | Spectators allowed? If yes, delay on public actions? | Owner | Phase 3 |
| OQ-24 | Exportable hand histories (standard text format) and import of external histories for analysis? | Owner | Phase 4+ |

---

## 23. Assumptions Register

Every `[A]` in this document is reversible. The highest-impact ones:

| # | Assumption | Impact if wrong |
|---|---|---|
| A1 | No real money in v1 | Legal, payments, KYC, compliance scope explodes |
| A2 | Sign-in required to join rooms | Join-flow friction; guest identity model needed |
| A3 | 2–9 seats, default 6, 100 BB starting stack | Engine config + UI layout |
| A4 | Timeout → check else fold; sit-out after 2 timeouts | Reconnect UX |
| A5 | Invite TTL 24 h, ≥ 128-bit token, stored hashed | Security posture |
| A6 | Stockfish-style classification labels with EV-BB thresholds | Coach tone + dashboard |
| A7 | Coach limited to ≤ 3 decisions per hand report | Report length/cost |
| A8 | Template fallback when LLM unavailable/invalid | Coach availability |
| A9 | Stats private by default | Social features |
| A10 | Sample thresholds §14.3 | Leak accuracy vs. speed of feedback |
| A11 | NFR targets §17 | Infra cost/complexity |
| A12 | REST/WS shapes §11 | Contract churn |
| A13 | Phase 0 added before build order step 1 | Schedule |

---

## 24. Glossary

| Term | Meaning |
|---|---|
| NLHE | No-Limit Texas Hold'em |
| Button (BTN) | Dealer position; acts last postflop |
| SB / BB | Small blind / big blind |
| Street | Betting round: preflop, flop, turn, river |
| Pot odds | Call amount ÷ (pot + call amount) |
| Equity | Share of the pot a hand wins on average vs a range |
| Range | Set of hands a player could hold given their actions |
| SPR | Stack-to-pot ratio |
| MDF | Minimum defense frequency |
| IP / OOP | In position / out of position |
| Side pot | Pot formed when a player is all-in for less than others' bets |
| Muck | Discard hand without showing |
| C-bet | Continuation bet by preflop aggressor |
| VPIP / PFR / AF | Voluntarily put in pot / preflop raise / aggression factor |
| Leak | Recurring, measurable deviation from baseline that loses chips |
| Baseline | Reference strategy decisions are compared against |
| Solver | Software computing approximate equilibrium strategies |
| Upcaster | Code converting an older event schema to the current one |
| DLQ | Dead-letter queue for failed jobs |

---

## 25. Traceability

| Source statement | Requirements |
|---|---|
| README: play with friends, private rooms, shareable links | ROOM-001…017, §8.1 |
| README: accounts, profiles, history, statistics | AUTH-*, PROF-*, §14.2 |
| README: remember playing styles, long-term improvement | MEM-*, §14 |
| README: post-game analysis, AI coach, "because of X … here's why" | ANL-*, COACH-*, §12, §13 |
| README: theory, terminology, history, legendary players | KB-*, §15 |
| AGENT.md: core design rule | §1.4, ARCH-001/002, SEC-008, INV-6 |
| AGENT.md: invariants 1–7 | INV-1…7 |
| AGENT.md: coaching standard | COACH-010…014 |
| AGENT.md: build order | §21 Phases 1–9 |
| AGENT.md: pure deterministic engine, seedable shuffle, rule tests | ENG-001/002, INV-10, §7.1.4 |
| AGENT.md: stack TBD, no deps without approval | §0, §9, Phase 0, §20.2 |
| AGENT.md: open decisions | OQ-3, 5, 10, 15, 21, 22 |
| Diagram: components, stores, cross-cutting controls | §9.1–9.6 |

---

## 26. Instructions for AI Coding Agents

1. Read `README.md`, `AGENT.md`, `vegas_architecture.excalidraw` and this PRD before large changes.
2. Work phase by phase (§21). Do not start a phase until the previous phase's exit criteria are checked.
3. Never select a language, framework, database, vendor or dependency without explicit owner approval. Propose options with trade-offs.
4. Treat §5 invariants as hard gates. If a task seems to require breaking one, stop and ask.
5. Do not resolve `OQ-*` items yourself. Implement behind a config flag or interface and list the question in the PR.
6. Every rule change ships with tests (§7.1.4). Every schema change ships with a version bump, upcaster and fixture.
7. Keep commits small; explain *why*.
8. Update `AGENT.md`, the architecture diagram and this PRD when a decision changes them.
