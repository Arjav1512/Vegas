# technical-decisions.md — Vegas

> Decision log. **Stack is TBD.** Nothing in §3 is approved until its status is `Accepted` by the owner.
> Agents: propose, never choose. Write an ADR in `docs/adr/` when a decision is accepted, then update this file, `AGENT.md` and the diagram.

## 1. Status Legend

| Status | Meaning | Agent may implement? |
|---|---|---|
| `Locked` | Confirmed by README / AGENT.md / diagram | Yes |
| `Accepted` | Owner approved; ADR exists | Yes |
| `Proposed` | Options written; awaiting owner | No |
| `Open` | Not yet analyzed | No |
| `Superseded` | Replaced by a later decision | No |

---

## 2. Locked Decisions `[C]`

| ID | Decision | Source |
|---|---|---|
| L-01 | Game engine owns live state; AI coaching is post-hand and advisory | AGENT.md |
| L-02 | Six logical components: Client App, API + Identity, Room + Poker Engine, Hand Event Pipeline, Poker Analysis Engine, Player Memory + Coach | Diagram |
| L-03 | Four logical stores: Relational Domain Store, Live State + Cache, Durable Hand Event Log, Intelligence + Knowledge Store | Diagram |
| L-04 | Rules engine pure, deterministic, no I/O, injected seedable RNG | AGENT.md |
| L-05 | Hand event log append-only; corrections are new events | AGENT.md |
| L-06 | Every event and job carries a schema version; old events replayable | AGENT.md |
| L-07 | Analysis async, triggered on hand close, idempotent, versioned | AGENT.md |
| L-08 | Live → intelligence communication is one-way (event log + job queue); Room + Engine has no dependency on analysis/coach | Diagram, PRD ARCH-001/002 |
| L-09 | Transport: HTTPS API + WebSocket | Diagram |
| L-10 | Variant: NLHE only in v1 | AGENT.md |
| L-11 | Solver integration optional, later (Phase 9) | Diagram |
| L-12 | Search index for knowledge library only if needed | Diagram |
| L-13 | No dependency or infra added without owner approval | AGENT.md |

## 3. Conventions `[A]` (apply regardless of stack)

| Topic | Convention |
|---|---|
| Chips | Integers only |
| Cards | `Ah`, `Td` (rank + suit) |
| IDs | Opaque, type-prefixed: `usr_`, `room_`, `hand_`, `inv_`, `rep_`, `evt_` |
| Time | UTC, ISO-8601 |
| API | `/api/v1`, JSON, cursor pagination, error envelope `{error:{code,message,details}}` |
| Bet amounts | Raise-to totals |
| Versions | `schemaVersion`, `engineVersion`, `analysisVersion`, `coachVersion`, `promptVersion`, `jobVersion` |
| Idempotency key | `hash(jobType, handId|playerId, version)` |
| Job retries | Exponential backoff, max 5, then DLQ + alert |

---

## 4. Decision Register

| ID | Decision | Status | Blocking | OQ | ADR |
|---|---|---|---|---|---|
| TD-001 | Backend language(s) | Proposed | Phase 0 | OQ-21 | [0001](adr/0001-language-for-engine-and-backend.md) |
| TD-002 | Rules engine language / sharing with client | Proposed | Phase 1 | OQ-21 | [0001](adr/0001-language-for-engine-and-backend.md) |
| TD-003 | Repo structure (monorepo vs multi) + build tooling | Open | Phase 0 | OQ-21 | — |
| TD-004 | Test framework + property-testing library | Open | Phase 1 | OQ-21 | — |
| TD-005 | Relational Domain Store technology | Open | Phase 3 | OQ-22 | — |
| TD-006 | Live State + Cache technology | Open | Phase 3 | OQ-22 | — |
| TD-007 | Durable Hand Event Log technology | Open | Phase 2 | OQ-22 | — |
| TD-008 | Intelligence + Knowledge Store technology | Open | Phase 5 | OQ-22 | — |
| TD-009 | Job queue technology | Open | Phase 5 | OQ-22 | — |
| TD-010 | WebSocket server approach | Open | Phase 3 | OQ-21 | — |
| TD-011 | Client form factor + UI framework | Open | Phase 3 | OQ-12 | — |
| TD-012 | Authentication method / provider | Open | Phase 4 | OQ-9 | — |
| TD-013 | Hosting + deployment | Open | Phase 3 | OQ-21 | — |
| TD-014 | Observability (traces, metrics, logs) | Open | Phase 3 | — | — |
| TD-015 | Encryption approach for restricted event fields | Open | Phase 2 | — | — |
| TD-016 | Equity calculation approach | Open | Phase 5 | — | — |
| TD-017 | Strategy baseline source | Open | Phase 5 | OQ-5 | — |
| TD-018 | LLM provider (or template-only) | Open | Phase 7 | OQ-15 | — |
| TD-019 | Solver choice | Open | Phase 9 | — | — |
| TD-020 | Game rules: seats, reveal, dead button, odd chip | Open | Phase 1 | OQ-4, OQ-6, OQ-13 | — |
| TD-021 | Chips economy (buy-in, re-buy, bankroll) | Open | Phase 3 | OQ-7 | — |
| TD-022 | Play-money only confirmation | Open | Phase 0 | OQ-1 | — |

---

## 5. Candidate Options (not approved — for owner review)

Options are inputs to the owner's decision. Agents MUST NOT implement any of them until `Accepted`.

### TD-001 / TD-002 Language
Full options memo with tooling per option and a non-binding recommendation: `docs/adr/0001-language-for-engine-and-backend.md` (`Proposed`).

| Option | Pros | Cons |
|---|---|---|
| TypeScript end-to-end | One language for client/server; engine shareable for UI hints | Slower for heavy equity Monte Carlo |
| Go backend + TS client | Strong concurrency for WS rooms; simple deploys | Engine not shareable with client |
| Rust engine/analysis + TS elsewhere | Fast, safe equity/evaluator; WASM possible | Steeper curve; two languages |
| Python analysis + other for live | Rich numeric/ML ecosystem for analysis/baselines | Two runtimes; slower live path if used there |

### TD-005 Relational Domain Store
| Option | Pros | Cons |
|---|---|---|
| PostgreSQL | ACID, FKs, JSON columns, mature | Ops if self-hosted |
| MySQL | Mature, widely hosted | Weaker JSON/feature set for this use |
| SQLite (dev only) | Zero setup | Not for multi-instance prod |

### TD-006 Live State + Cache
| Option | Pros | Cons |
|---|---|---|
| Redis / Redis-compatible | TTL, pub/sub, fast | Extra service; persistence config needed |
| In-process + snapshot to event log | Simplest | Single instance; scaling harder |

### TD-007 Durable Hand Event Log
| Option | Pros | Cons |
|---|---|---|
| Append-only table in relational store | One fewer system; transactions; unique `(handId, seq)` | Must enforce no UPDATE/DELETE via permissions |
| Dedicated event store | Built for append-only streams | New infra |
| Log/stream platform (e.g. Kafka-class) | High throughput, fan-out | Heavy for v1 scale |

### TD-009 Job Queue
| Option | Pros | Cons |
|---|---|---|
| DB-backed queue | No new infra; transactional enqueue | Throughput ceiling |
| Redis-based queue | Fast; reuses cache infra | Durability tuning |
| Managed cloud queue | Durable, scalable | Vendor lock-in |

### TD-016 Equity
| Option | Pros | Cons |
|---|---|---|
| Seeded Monte Carlo + exact enumeration when cheap | Simple; CI reportable; deterministic | Compute cost multiway |
| Precomputed tables (preflop) + MC postflop | Fast preflop | Table generation/storage |

### TD-017 Baseline
| Option | Pros | Cons |
|---|---|---|
| Hand-authored preflop charts + heuristic postflop | Fast to ship, explainable | Lower accuracy; more `UNCLEAR` |
| Precomputed solver outputs | Higher accuracy | Licensing, storage, coverage gaps |
| Trained model | Generalizes | Data, eval and explainability burden |

### TD-018 LLM
| Option | Pros | Cons |
|---|---|---|
| Template-only | Zero cost, fully grounded | Less natural language |
| Hosted LLM provider + validator | Natural explanations | Cost, retention terms, latency |
| Self-hosted model | Data control | Ops and quality burden |

Any option must satisfy: opaque IDs only, cache by version key, validator, template fallback (`security.md` §9).

---

## 6. Decision Process

1. Agent drafts options (≥ 2) with trade-offs under §5 → status `Proposed`.
2. Owner selects → agent writes ADR `docs/adr/NNNN-<slug>.md` → status `Accepted`.
3. Agent updates this register, `AGENT.md`, diagram (if architectural) and `mvp-plan.md` (if scope).
4. Reversing a decision → new ADR, old one `Superseded`.

### ADR Template
```markdown
# ADR NNNN: <Title>

- Status: Proposed | Accepted | Superseded by ADR XXXX
- Date: YYYY-MM-DD
- Decision ID: TD-0XX
- Related: OQ-xx, <REQ IDs>

## Context
<Problem, constraints, requirements affected>

## Options
1. <Option A> — pros / cons
2. <Option B> — pros / cons

## Decision
<Chosen option>

## Consequences
<Positive, negative, follow-up work, migration>

## Invariant check
- [ ] INV-1…INV-10 unaffected or strengthened
```

---

## 7. Change Log

| Date | Change | By |
|---|---|---|
| 2026-10-23 | Initial register; all TDs `Open` | Owner |
| 2026-11-16 | TD-001/TD-002 → `Proposed` (ADR 0001). Phase 0 narrowed to Phase 1 needs; store, sign-in and hosting decisions deferred to their blocking phases | Owner |
