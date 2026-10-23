# security.md — Vegas

> Security, privacy and fairness rules. Source: `agent.md` invariants, `PRD.md` §5 and §18.
> Any change that weakens a rule here MUST be rejected or escalated to the owner.

## 1. Invariants (hard gates)

| ID | Rule | Verify |
|---|---|---|
| INV-1 | Server is authoritative. Never trust client game state, cards or legality. | Fuzz forged/illegal actions → all rejected |
| INV-2 | Hidden info stays hidden: no hole cards / deck state to other clients, logs, APIs or analysis until hand over and reveal rules allow. | Per-recipient payload snapshots; log-scrub tests |
| INV-3 | Hand event log append-only. Corrections = new events. | No UPDATE/DELETE path; store permissions |
| INV-4 | Every event and job versioned; old events replayable. | Replay fixtures per schema version |
| INV-5 | Analysis jobs idempotent. | Run twice → byte-identical |
| INV-6 | Live play never blocks on analysis/coach/AI. | Chaos tests |
| INV-7 | Room access needs valid unexpired invite or membership. | Expired/forged/revoked token tests |
| INV-8 | Analysis uses only decision-time info of the acting player. | Masked-input tests |
| INV-9 | Coach never reveals opponent cards not shown at showdown. | Output scanner |
| INV-10 | Rules engine pure and deterministic. | Property tests |

---

## 2. Threat Model

| Threat | Asset | Control |
|---|---|---|
| Client sends forged action/amount | Game integrity | Engine validation, `legalActions` only (INV-1) |
| Client reads opponent cards from payload | Hidden info | `viewFor` single path (INV-2) |
| Hole cards in logs/traces/errors | Hidden info | Log scrubber, typed redaction |
| Predictable shuffle | Fairness | CSPRNG, unbiased Fisher–Yates, seed never exposed |
| Invite link guessing / reuse | Room access | ≥ 128-bit token, hashed, TTL, revocable, rate-limited |
| Session theft | Accounts | Secure cookies/tokens, revocation, HTTPS/WSS |
| Live assistance via analysis endpoints | Fairness | 409 for non-completed hands; post-hand only |
| Replay of old WS frames / duplicate intents | Integrity | `intentId` de-dup, `seq`, `STALE_HAND` |
| Coach leaks private data | Privacy | Closed input set, validator |
| LLM provider retains data | Privacy | Opaque IDs only; provider terms reviewed |
| Event log tampering | Audit | Append-only, restricted writer identity, backups |
| Abuse / DoS | Availability | Rate limits per user + IP, payload size limits |
| Collusion / multi-accounting | Fairness | `OQ-19` (lower risk: friends-only, no money) |

---

## 3. Hidden Information

- `viewFor(state, viewer)` is the ONLY producer of client-visible game state. Code review item. `[C]`
- A viewer receives: own hole cards; board; public actions; stacks; pots; cards legally revealed at showdown.
- A viewer NEVER receives: other hole cards, mucked cards, burn cards, deck order, seed, deck commitment preimage.
- `legalActions` sent only to the acting seat.
- Spectator view (if `OQ-23` allows): no hole cards at all; optional delay.
- Replay is rendered per viewer from the event log with the same redaction.
- Folded and mucked hands remain hidden forever, in every API, replay, report and export.

### Event visibility classes `[A]`
| Class | Example | Readable by |
|---|---|---|
| `PUBLIC` | `ACTION_TAKEN`, `STREET_DEALT` | Room members (redacted view) |
| `SEAT_PRIVATE` | `HOLE_CARDS_DEALT` | That seat; pipeline/replay service identity |
| `SYSTEM_RESTRICTED` | seed, deck order | Pipeline/replay service identity only |

---

## 4. Randomness & Fairness

| Rule | Tag |
|---|---|
| Production shuffle uses a CSPRNG from the platform's secure source. | `[A]` ENG-003 |
| Fisher–Yates with unbiased index selection (rejection sampling, no modulo bias). | `[A]` |
| RNG injected; tests use seedable RNG; test RNG MUST NOT be reachable in production build/config. | `[C]` + `[A]` |
| Seed / deck order never sent to clients, never logged, stored only encrypted/restricted. | `[A]` SEC-005 |
| `deckCommitment = sha256(deckOrder ‖ salt)` stored at `HAND_STARTED`. | `[A]` |
| Provably-fair reveal to players: `OQ-18`. | open |

---

## 5. Identity, Sessions, Authorization

- Sign-in method: `OQ-9`. Do not choose.
- Sessions revocable; sign-out invalidates server-side. `[A]`
- WebSocket authenticates on upgrade; membership re-checked on `JOIN_ROOM` and `RESUME`. `[C]`
- Authorization per request `[C]`:

| Resource | Required |
|---|---|
| Create room | Authenticated user |
| Read room / join WS room | Membership (INV-7) |
| Mutate room, invites, remove member | Ownership |
| Replay / analysis / report of a hand | Participant in that hand AND hand `COMPLETED` |
| Another user's stats | Shared room membership AND visibility allows (`OQ-11`, default private) |

- Authz matrix test covers every endpoint × role.

---

## 6. Invite Tokens `[C]` + `[A]`

- ≥ 128 bits from CSPRNG, URL-safe encoding.
- Store `tokenHash` only; never plaintext in DB, logs or traces.
- Default TTL 24 h; owner can revoke any time.
- Acceptance rate-limited (e.g. 10/min/IP).
- Preview endpoint reveals only room name, host display name, free seats.
- Responses: invalid `404 INVITE_INVALID`, expired `410 INVITE_EXPIRED`, revoked `INVITE_REVOKED`, closed `409 ROOM_CLOSED`.
- Max uses / guest joins / revoke-on-removal: `OQ-8`.

---

## 7. Input Validation & Rate Limits

- Validate every REST body and WS frame against a schema; reject unknown fields. `[A]`
- Max WS frame size and message rate per connection `[A]`; exceed → `RATE_LIMITED` then disconnect.
- Every mutating client message carries `intentId`; server de-duplicates (same `intentId` → same `ACK`). `[A]`
- Every state-bearing server frame carries `seq`; gaps → client `RESUME`.
- All amounts are integers; reject negatives, non-integers, overflow.
- Rate limits per user and per IP on all API and WS entry points. `[C]`

---

## 8. Data Protection

| Data | At rest | In logs/traces | Exposed via API |
|---|---|---|---|
| Hole cards (during/after hand) | Encrypted or restricted | Never | Per reveal rules only |
| Seed / deck order | Encrypted, restricted | Never | Never (`OQ-18`) |
| Invite tokens | Hash only | Never | Only to owner on creation |
| Session secrets | Hashed/managed | Never | Never |
| Email | Restricted | Never | Self only |
| Stats | Normal | Opaque IDs only | Per visibility |

- Transport: HTTPS/WSS only. `[C]`
- Secrets in managed secret store/config, never in repo. `[C]`
- Automated log scrubber test: fail build if logs/traces contain card patterns tied to private fields, tokens or secrets. `[C]`

---

## 9. AI / Coach Safety

- Coach and analysis never touch live hands (core design rule). `[C]`
- Room + Engine has no code, network or queue dependency on analysis/coach (ARCH-001).
- No endpoint returns analysis/equity/report for a non-`COMPLETED` hand → `409 HAND_NOT_COMPLETE`.
- `REPORT_READY` sent only after `COMPLETED`.
- Coach input = closed set: player's `DecisionFeatures`, redacted replay, own `PlayerTrend`s, KB slugs. Nothing else.
- LLM requests (if any, `OQ-15`): opaque IDs only; no email, names or other users' private data. Provider retention terms reviewed before selection.
- Grounding validator rejects output with numbers not in inputs or unrevealed opponent cards → retry once → template mode.
- Opponent modelling for exploitative advice: `OQ-17` (privacy implication; default off).

---

## 10. Privacy, Retention, Audit

- Stats private by default. `[A]`
- Account deletion behaviour (anonymize vs delete; effect on others' replays): `OQ-10`.
- Hand-history retention: `OQ-10`.
- Audit-log: owner actions, membership changes, invite create/revoke, `CORRECTION` events. `[C]`
- Backups: relational store + event log daily; restore tested quarterly. `[C]`
- Never commit real user data; fixtures are synthetic.
- Real money: out of scope; any change requires legal review first (`OQ-1`).

---

## 11. PR Security Checklist

- [ ] No client-trusted state, cards or legality
- [ ] All client-facing game state goes through `viewFor`
- [ ] No hole cards, seeds, deck order, tokens or secrets in logs, errors, traces
- [ ] New endpoint/WS message has schema validation, rate limit, authz test
- [ ] Analysis/report paths return 409 for live hands
- [ ] Engine still pure (no I/O, no global RNG)
- [ ] Event log still append-only; schema changes versioned
- [ ] No new dependency without `Accepted` TD
- [ ] No secrets or real data committed

## 12. Incident Handling `[A]`

| Event | Action |
|---|---|
| Suspected hidden-info leak | Stop affected room service; preserve logs; fix; notify owner |
| Event replay mismatch | `INTEGRITY_ERROR`, alert, no features written, investigate |
| Token/secret exposure | Rotate immediately; revoke sessions/invites |
| DLQ growth | Alert; analysis down does not affect play (INV-6) |
