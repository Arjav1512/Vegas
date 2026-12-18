# architecture.md — Vegas

> Logical architecture, v1.0 (2026-12-02), drawn before the stack was chosen. Replaces the v0.1 Excalidraw diagram
> (archived at tag `archive/old-plan-v0.1`). **§0 is the system as built.** Sections 1–9 are the logical plan; parts
> that don't exist yet are marked *planned*. Diagrams are Mermaid and render on GitHub. Update this file in the same PR
> as any architectural decision.

## 0. As Built (December 2026)

Three deployables, chosen in ADRs 0001–0005:

- **Web app** (React and Vite, on Vercel): renders only what the server sends, sends intents over one WebSocket, keeps
  guest seat tokens in `localStorage`, adds the player's seed to each shuffle when it can, and verifies shuffles after the session.
- **Game server** (one Node.js process, on Render): the HTTP API and the WebSocket (`apps/server/src/app.ts`), the open
  tables in memory (`registry.ts`, `table.ts`), the rules engine as a library (`packages/engine`), the shuffle
  commitments and reveal (`fairness.ts`), and the session ledger and settle-up, computed in the same process from the
  table's events (`ledger.ts`, `settlement.ts`). It writes to Postgres through a queue (`persist/outbox.ts`); a lease
  keeps one writer during a deploy (`persist/lease.ts`).
- **Supabase**: Postgres holds the append-only event log (private card data encrypted), tables, participants, invites
  and the lifetime ledger; Supabase Auth holds accounts.

Not built: separate projection workers and read models, history, stats, leaderboards and clubs. There is no shared
fairness library: the server (`apps/server/src/fairness.ts`, Node's crypto), the browser (`apps/web/src/lib/fairness.ts`,
Web Crypto) and the standalone script (`scripts/verify-shuffle.mjs`) each implement the verification, and the tests
check the three agree on test vectors and random inputs. Independent implementations let anyone check the server
without running its code.

## 1. Components and Trust Boundaries

```mermaid
flowchart LR
    subgraph Device["Player device (untrusted)"]
        PWA["Client PWA<br/>table UI · themes · chat<br/>seed commit/reveal · local commitment store<br/>verifier (after session)"]
    end

    subgraph Edge["Edge"]
        GW["HTTPS + WSS entry<br/>TLS · rate limits · size limits"]
    end

    subgraph Core["Server (trusted)"]
        API["API + Identity<br/>accounts · guests · allowlist · invites<br/>authz · sessions · REST"]
        TS["Table Service<br/>tables · seats · timers · time bank<br/>host controls · buy-ins · reconnect<br/>WS fan-out (viewFor per recipient)"]
        ENG["Rules Engine (library)<br/>pure · deterministic · variants<br/>viewFor"]
        FAIR["Fairness Module<br/>seed commits · key derivation<br/>keyed RNG · reveal bundle"]
        PROJ["Projection Workers (planned)<br/>ledger · settlement · history<br/>stats · leaderboards · jackpot"]
    end

    subgraph Stores["Stores (logical)"]
        REL[("Relational Domain Store<br/>users · allowlist · tables · sessions<br/>participants · invites · clubs · presets")]
        LIVE[("Live State + Cache<br/>table snapshots · presence · chat<br/>timers · pub/sub · guest tokens")]
        LOG[("Durable Event Log<br/>table-session streams · hand streams<br/>append-only · versioned")]
        READ[("Read Models<br/>ledgers · hand index · stats<br/>leaderboards · share links")]
        ASSET[("Static Assets<br/>app shell · themes · cards · sounds")]
    end

    PWA <-->|HTTPS / WSS| GW
    GW --> API
    GW <--> TS
    API --> REL
    API --> READ
    TS --> ENG
    TS --> FAIR
    TS <--> LIVE
    TS -->|append before ACK| LOG
    LOG -->|async, one-way| PROJ
    PROJ --> READ
    PWA -.->|static| ASSET
```

**Boundary rules** `[C]`
- The client is untrusted: it sends intents and seeds; it never decides legality (INV-1).
- The Rules Engine is a pure library with no I/O, and the fairness code does no I/O. Only the Table Service calls them during play. The verifier in the client is a separate implementation of the same protocol, checked against the server's by tests (§0).
- Every client-bound hand frame is produced by `viewFor` inside the Table Service (INV-3).
- Data flows one way from the event log to projections. The Table Service never reads a projection during a hand and never waits for one (INV-13).
- Seeds and private cards live only in the Table Service, the live state store and restricted event fields (`security.md` §3.2, §8.2).
- No endpoint serves history, replays, stats or seeds for a live session (INV-9).

## 2. Component Responsibilities

| Component | Owns | Never does |
|---|---|---|
| Client PWA | Rendering (table motion through `lib/motion.ts`, GSAP, ADR 0004), input, themes, accessibility, local commitment store, client seeds, verifier | Computing legality, holding a hand log during play; animating anything before the server sends it |
| API + Identity | Sign-in (`OQ-1`), allowlist, guest sessions, invites, authorization, REST reads | Live game state |
| Table Service | Live tables and sessions, timers, host controls, buy-ins, fairness protocol orchestration, fan-out, recovery | Calling projections or any non-live work in the hand path |
| Rules Engine | Rules, legal actions, pots, settlement, `viewFor` | I/O, clocks, global randomness |
| Fairness Module | Commitments, key derivation, keyed RNG, reveal bundle, verification logic | I/O; holding seeds beyond what it is given |
| Projection Workers (planned; today the game server computes the ledger and settle-up itself) | Ledger, settlement, history index, stats, leaderboards, jackpot balance | Writing to the event log; serving data for a live session |

## 3. Live Action Round-Trip

```mermaid
sequenceDiagram
    participant C as Acting client
    participant O as Other clients
    participant T as Table Service
    participant E as Engine
    participant L as Event Log
    C->>T: ACTION {intentId, raiseTo}
    T->>T: de-dup intentId · check seat and turn
    T->>E: apply(state, input)
    alt illegal
        E-->>T: RuleError
        T-->>C: REJECT {intentId, code}
    else legal
        E-->>T: newState + events
        T->>L: append events (in memory; queued for Postgres)
        Note over T,L: chip-moving events: stored before the ACK (bounded wait)
        T-->>C: ACK {intentId}
        T-->>C: ACTION_APPLIED (viewFor seat)
        T-->>O: ACTION_APPLIED (viewFor each seat)
        T-->>O: TURN (next actor only)
    end
```

## 4. Provably Fair Hand Lifecycle

```mermaid
sequenceDiagram
    participant Cs as Clients (dealt in)
    participant T as Table Service
    participant F as Fairness Module
    participant E as Engine
    participant L as Event Log
    Note over T,Cs: during hand h-1 / countdown
    T->>F: serverSeed(h) from CSPRNG
    F-->>T: C_h = H(server ‖ S ‖ h ‖ seed)
    T-->>Cs: FAIRNESS_COMMIT C_h
    Cs->>T: SEED_COMMIT c_i (with reveal for h-1)
    T->>L: SERVER_SEED_COMMITTED, CLIENT_SEED_COMMITTED
    Note over T: hand h starts
    T-->>Cs: COMMITS_CLOSED (C_h + commit set)
    Cs->>T: SEED_REVEAL seed_i
    T->>F: verify reveals, derive K_h, keyed Rng
    T->>E: newHand(..., Rng)
    E-->>T: HAND_STARTED (+ deckCommitment)
    T->>L: append (seeds restricted)
    Note over Cs,L: … hand plays …
    Note over T: session ends
    T->>F: build reveal bundle
    T->>L: SEEDS_REVEALED
    Cs->>T: GET reveal (participants only)
    Cs->>Cs: verifier: check C_h vs locally stored, recompute decks
```

## 5. Session End

```mermaid
flowchart TD
    A[Host ends session / 30 min idle] --> B{Hand in progress?}
    B -- yes --> C[Finish hand] --> D
    B -- no --> D[Cash out all seated players]
    D --> E[Append SESSION_ENDED]
    E --> F[Append SEEDS_REVEALED]
    F --> G[Projections: final ledger, settlement, history, stats, leaderboards]
    G --> H[Session summary + verify page available to participants]
```

## 6. Event Log → Projections

*Planned.* Today there are no workers: the game server builds the session ledger and settle-up from each table's
events in process, and the lifetime ledger is read from Postgres tables written at session end.

```mermaid
flowchart LR
    subgraph Log["Durable Event Log"]
        TSS["Table-session streams<br/>seats · buy-ins · cash-outs<br/>adjustments · host actions<br/>fairness · reveal"]
        HS["Hand streams<br/>engine domain events"]
    end
    TSS --> LED["Session ledger + settlement"]
    HS --> LED
    LED --> LIFE["Lifetime ledger (accounts)"]
    LED --> LB["Club leaderboards"]
    HS --> HIST["Hand history index + replays"]
    HS --> STATS["Personal stats (ended sessions)"]
    HS --> JP["Jackpot balance / high hand"]
    TSS --> JP
```

Every projection is rebuildable from the log and carries its logic version. A version bump triggers a rebuild (INV-4).

## 7. Recovery

Storage (ADR 0005): live play stays in memory; each table's changes go through an ordered, retrying outbox to
Supabase Postgres, one transaction per batch (`apps/server/src/persist/`).

- **Event log:** every event is appended to `vegas.events` (append-only by grant and trigger). Private payloads
  (hole cards, discards) are encrypted in the server with AES-256-GCM before they are stored. Chip-moving events
  (seats, rebuys, adjustments, hand close, cash-outs, session end, the settle-up list and its payments) are announced and acknowledged
  only once stored, with a 5 s bound; once the database is failing, play stops waiting and the outbox keeps
  retrying in order. In-hand events are queued and never waited for (INV-13).
- **Snapshot:** with every change to the session and every hand start and close, the table writes a snapshot of its
  live state with any hand in progress left out (stacks as before that hand). It holds no hidden information.
- **Registry:** tables, invites (token hashes) and participants (guest token hashes) are stored as rows.
- **Lifetime ledger (P4, `docs/ledger.md`):** at session end each player's result and the fixed settle-up list are
  stored as rows (`session_results`, `settlements`), and each payment or reversal as a row
  (`settlement_payments`), all append-only and written with their events. The account's ledger
  (`GET /api/v1/me/ledger`) is read from them; a payment to a session that is no longer loaded is appended to its
  stored stream. Without `DATABASE_URL` the same path writes to memory (`MemoryStore`).
- **On restart:** the server loads open tables (and sessions ended in the last 30 days), puts their events back in
  the in-memory log, rebuilds each ledger from it, restores the snapshot, voids any hand that never closed
  (`HAND_VOIDED`, game-rules §11.4) and brings a running game back paused. Existing seat and invite links work.
  A wrong `EVENT_KEY` stops the server at startup rather than mixing keys.
- **Shutdown:** on SIGTERM (every Render redeploy and spin-down) the server closes its connections, drains the
  outbox and releases the write lease before exiting.
- **One writer during a deploy:** Render starts the new server while the old one still serves its open sockets
  (about 60 s). A single-row lease (`vegas.server_lease`, `persist/lease.ts`) keeps one writer: the new server answers
  health checks at once but loads the tables only once it holds the lease. The first player request it receives (not
  Render's health or port checks) asks the old server to hand over; the old one closes its sockets (`1012`, clients reconnect to the new server), stores
  everything and lets go. Every write checks the lease in its own transaction, so a replaced server cannot write. A
  crashed server's lease expires after 15 s. With no table open the lease is renewed less often, and a waiting server is
  heard through `LISTEN`/`NOTIFY` (channel `vegas_lease`, no data in it). Details and the timings: `docs/deployment.md`.

## 8. Variant Plug-in Shape

```mermaid
flowchart LR
    VS["VariantSpec<br/>holeCards · discard · boards<br/>boardStreets · betting · handUse"] --> CORE
    HM["HandModifiers<br/>boards override · bomb pot<br/>RIT · bounty · drop"] --> CORE
    CORE["Engine core<br/>deal · betting · pots<br/>portions (runs × boards) · settle · viewFor"]
    CORE --> BET["Betting structures<br/>NO_LIMIT · POT_LIMIT"]
    CORE --> EVAL["Evaluators<br/>HIGH_STANDARD (ANY_FIVE / 2+3)"]
```

Details: `game-rules.md` §2.

## 9. What This Diagram Did Not Decide

The diagram was drawn without choosing languages, frameworks, databases, hosting or how components are deployed.
Those choices are now made (ADRs 0001–0005, `technical-decisions.md` §4); §0 shows how the components map onto them.
