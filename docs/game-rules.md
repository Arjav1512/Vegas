# game-rules.md — Vegas

> Canonical rules for the Vegas poker engine. **No-Limit Texas Hold'em (NLHE) only in v1.**
> Source of truth for `ENG-*` requirements in `PRD.md` §7.1. If this file and the PRD conflict, stop and ask the owner.

## 0. Tags

| Tag | Meaning | Agent rule |
|---|---|---|
| `[C]` | Confirmed (README, agent.md, diagram) | Implement as written |
| `[D]` | Derived from standard NLHE rules | Implement; flag conflicts |
| `[A]` | Assumption, not yet approved | Implement behind config; list in PR |
| `OQ-n` | Open question (PRD §22) | Do not decide; keep configurable |

---

## 1. Engine Contract `[C]`

- Pure module. No network, storage, clock, logging or global randomness.
- Deterministic: same `config + seats + button + RNG seed + actions` → identical states and events.
- Randomness injected. Tests use a seedable RNG. Production uses CSPRNG (see `security.md`).
- Input state is never mutated. Every transition returns a new state + domain events.
- Engine is importable by Room service, Analysis (replay) and tests.

```text
newHand(tableConfig, seats[], buttonSeat, rng) -> HandState
legalActions(state, seat)                      -> LegalActionSet
apply(state, action)                           -> Ok(HandState, DomainEvent[]) | Err(RuleError)
isComplete(state)                              -> bool
settle(state)                                  -> Settlement
viewFor(state, viewer: SeatNo | SPECTATOR)     -> RedactedHandView
```

`viewFor` is the ONLY function that produces client-facing state.

---

## 2. Table Configuration

| Param | Type | Constraint | Default | Tag |
|---|---|---|---|---|
| `variant` | enum | `NLHE` only | `NLHE` | `[C]` / `OQ-3` |
| `maxSeats` | int | 2–9 | 6 | `[A]` / `OQ-4` |
| `smallBlind` | int | ≥ 1 | 1 | `[A]` |
| `bigBlind` | int | ≥ `smallBlind` | 2 | `[A]` |
| `ante` | int | ≥ 0 | 0 | `[A]` |
| `startingStack` | int | ≥ `bigBlind` | 200 | `[A]` |
| `actionTimeoutSec` | int | 10–120 | 30 | `[A]` |

- Chips are integers. No fractional chips anywhere. `[A]`
- No rake. `[A]`
- Config changes apply from the next hand only. `[A]`

---

## 3. Cards & Deck

- 52 cards. Encoding: rank `2 3 4 5 6 7 8 9 T J Q K A` + suit `c d h s`. Example: `Ah`, `Td`. `[A]`
- Canonical unshuffled order: ranks ascending, suits `c d h s` within rank (`2c 2d 2h 2s 3c … As`). `[A]`
- Shuffle: Fisher–Yates over canonical order using injected RNG. `[C]` + `[A]`
- Deal order (needed for reproducibility) `[A]`:
  1. Hole cards: one card per dealt-in seat, starting with the first dealt-in seat left of the button (heads-up: the non-button seat first), clockwise, two rounds.
  2. Flop: burn 1, deal 3. Turn: burn 1, deal 1. River: burn 1, deal 1.
- Burn cards and undealt deck are hidden information. Never exposed. `[D]`

---

## 4. Seats, Button, Positions

### 4.1 Dealt-in players
- A seat is dealt in if occupied, not `sitting_out`, and stack > 0 at hand start. `[A]`
- Hand starts only with ≥ 2 dealt-in seats. `[D]`
- Re-buy / top-up policy: `OQ-7`.

### 4.2 Button `[A]` (`OQ-13`)
- v1 uses a **simple moving button**: next dealt-in seat clockwise each hand.
- SB = next dealt-in seat after button. BB = next dealt-in seat after SB.
- New players are dealt in on their first eligible hand without posting. `[A]` (`OQ-13`)

### 4.3 Heads-up `[D]`
- Button posts SB. Other player posts BB.
- Preflop: button acts first. Postflop: button acts last.
- Applies whenever exactly 2 seats are dealt in, including after a 3-handed table loses a player.

### 4.4 Position labels `[A]`
Clockwise from button, by number of dealt-in players:

| N | Labels |
|---|---|
| 2 | BTN(SB), BB |
| 3 | BTN, SB, BB |
| 4 | BTN, SB, BB, UTG |
| 5 | BTN, SB, BB, UTG, CO |
| 6 | BTN, SB, BB, UTG, HJ, CO |
| 7 | BTN, SB, BB, UTG, LJ, HJ, CO |
| 8 | BTN, SB, BB, UTG, UTG1, LJ, HJ, CO |
| 9 | BTN, SB, BB, UTG, UTG1, UTG2, LJ, HJ, CO |

---

## 5. Forced Bets

Order of posting: antes → SB → BB.

| Rule | Tag |
|---|---|
| Ante: every dealt-in seat posts `ante` into the pot. Antes are dead money (do not count toward the current bet). | `[D]` |
| SB posts `smallBlind`; BB posts `bigBlind`. Blinds are live (count toward the player's street contribution). | `[D]` |
| A player whose stack is smaller than a forced bet posts all remaining chips and is all-in. | `[D]` ENG-008 |
| If BB is all-in for less than `bigBlind`, the amount others must call preflop is still the full `bigBlind`. | `[D]` |
| BB has the **option** preflop: if action is only calls, BB may check or raise. | `[D]` |

---

## 6. Streets & Action Order

| Street | Board cards | First to act (3+ players) | First to act (heads-up) |
|---|---|---|---|
| PREFLOP | 0 | First dealt-in seat left of BB | Button (SB) |
| FLOP | 3 | First active seat left of button | BB |
| TURN | 1 | First active seat left of button | BB |
| RIVER | 1 | First active seat left of button | BB |

- "Active" = not folded and not all-in.
- Action passes clockwise, skipping folded and all-in seats.

---

## 7. Actions

`FOLD`, `CHECK`, `CALL`, `BET`, `RAISE`, `ALL_IN`, `TIMEOUT` (Room layer only).

### 7.1 Definitions
- `streetContribution(seat)` = chips the seat has put in on the current street (blinds count preflop).
- `currentBet` = highest `streetContribution` on the street.
- `amountToCall(seat)` = `min(currentBet − streetContribution(seat), stack(seat))`.
- `lastFullRaiseSize` = size of the last full bet/raise increment on the street. Initialized to `bigBlind` at the start of every street (preflop the BB counts as the opening bet).
- All `BET`/`RAISE` amounts are **raise-to totals** for the street, not increments. `[A]`

### 7.2 Legality

| Action | Legal when | Amount rule |
|---|---|---|
| `FOLD` | It is the seat's turn | — (folding when check is free is legal) `[A]` |
| `CHECK` | `amountToCall = 0` | — |
| `CALL` | `amountToCall > 0` | Puts in `amountToCall` (all-in if stack ≤ amount) |
| `BET` | `currentBet = 0` (postflop) | `bigBlind ≤ betTo ≤ stack`; below min only as all-in |
| `RAISE` | `currentBet > 0` and raising is open for the seat (§7.4) | `currentBet + lastFullRaiseSize ≤ raiseTo ≤ streetContribution + stack`; below min only as all-in |
| `ALL_IN` | Seat has chips | Normalized to `CALL`, `BET` or `RAISE` with `allIn = true` |
| `TIMEOUT` | Sent by Room layer only | Becomes `CHECK` if legal, else `FOLD` `[A]` ENG-026 |

Any action outside `legalActions` → `RuleError`, state unchanged. `[C]`

`RuleError` codes: `NOT_YOUR_TURN`, `ILLEGAL_ACTION`, `BAD_AMOUNT`, `HAND_COMPLETE`, `UNKNOWN_SEAT`.

### 7.3 Full vs incomplete raise
- **Full raise**: `raiseTo − currentBet ≥ lastFullRaiseSize`. Sets `lastFullRaiseSize = raiseTo − currentBet`.
- **Incomplete raise**: an all-in where `raiseTo − currentBet < lastFullRaiseSize`. Updates `currentBet`; does NOT change `lastFullRaiseSize`.

### 7.4 Re-opening the betting `[D]`
- A seat that has **not yet acted** on the street may always raise (min raise uses `lastFullRaiseSize`).
- A seat that **has already acted** may raise again only if, since its last action, the total increase in `currentBet` is ≥ `lastFullRaiseSize` (cumulative incomplete raises can reopen). Otherwise it may only `CALL` or `FOLD`.
- Confirm cumulative rule with owner: `OQ-13`.

### 7.5 Worked example (blinds 1/2)
1. UTG raises to 6 → increment 4, `lastFullRaiseSize = 4`, min next raise-to = 10.
2. CO all-in to 8 → incomplete (+2). `currentBet = 8`, `lastFullRaiseSize` stays 4.
3. BTN (not yet acted) may raise; min raise-to = 12.
4. If BTN calls 8 and action returns to UTG: increase since UTG acted = 2 < 4 → UTG may only call or fold.

### 7.6 Betting round end `[D]`
A round ends when either:
- only one non-folded seat remains → hand ends immediately (§9), or
- every active seat has acted at least once on the street AND every active seat's `streetContribution = currentBet`.

---

## 8. Runout `[D]`
- If at most one seat can still act (all others all-in or folded) and bets are matched, deal remaining board cards with no further betting.
- Hand state goes `… → RUNOUT → SHOWDOWN`.

---

## 9. Hand Ending

### 9.1 Everyone folds `[D]`
- Last remaining seat wins all pots immediately. No cards revealed. No board dealt further.
- "Walk": everyone folds to BB → BB wins. BB had no decision (analysis skips it).

### 9.2 Uncalled bet `[D]`
- Before building pots, the portion of the highest contribution that no other seat matched is returned to its bettor (`UNCALLED_RETURNED` event).

### 9.3 Showdown order `[D]`
- Last aggressor on the river shows first; then clockwise.
- No river bet → first active seat left of button shows first; then clockwise.
- All-in with runout: all non-folded hands are revealed. `[A]` (`OQ-6`)
- Losing hands may muck when it is their turn to show; default behaviour `OQ-6`. `[A]`
- Mucked hands are never revealed to anyone, ever (`INV-9`).

---

## 10. Pots

### 10.1 Side-pot construction `[D]`
1. Collect each seat's total contribution for the hand (all streets, including folded seats; antes included).
2. Take the distinct contribution levels of **non-folded all-in seats**, sorted ascending, plus the max contribution.
3. For each level `L` (previous level `P`): pot amount = Σ over all seats of `min(contribution, L) − min(contribution, P)`.
4. Eligible winners of that pot = non-folded seats with contribution ≥ `L`.
5. Folded seats' chips stay in pots; folded seats are never eligible.

### 10.2 Example
Contributions: A 50 (all-in), B 120 (all-in), C 200, D 200.

| Pot | Amount | Eligible |
|---|---|---|
| Main | 50 × 4 = 200 | A, B, C, D |
| Side 1 | 70 × 3 = 210 | B, C, D |
| Side 2 | 80 × 2 = 160 | C, D |
| **Total** | **570** | = 50+120+200+200 ✓ |

### 10.3 Awarding `[D]`
- Award each pot independently, from the last side pot to the main pot.
- Best hand among that pot's eligible seats wins it.
- Ties: split equally. Odd chip(s) go one at a time to tied winners starting with the first eligible winner clockwise from the button. (`OQ-13`)

### 10.4 Chip conservation `[D]`
After **every** transition: Σ stacks + Σ pots + Σ street contributions = constant for the hand. Property-tested.

---

## 11. Hand Ranking `[D]`

Best 5 of 7 cards (2 hole + 5 board). Player may use 0, 1 or 2 hole cards. Suits never break ties.

| Rank | Category | Tie-break order |
|---|---|---|
| 9 | Straight flush | Top card (A-high = royal flush; `5-4-3-2-A` is lowest) |
| 8 | Four of a kind | Quad rank → kicker |
| 7 | Full house | Trips rank → pair rank |
| 6 | Flush | All 5 cards high → low |
| 5 | Straight | Top card (wheel `A-2-3-4-5` = 5-high, lowest) |
| 4 | Three of a kind | Trips rank → 2 kickers high → low |
| 3 | Two pair | High pair → low pair → kicker |
| 2 | One pair | Pair rank → 3 kickers high → low |
| 1 | High card | All 5 cards high → low |

- Evaluator returns a totally ordered value; equal values = split.
- "Board plays": if the best 5 for multiple players is the board, they split.

---

## 12. Hand State Machine

```mermaid
stateDiagram-v2
    [*] --> DEALING
    DEALING --> PREFLOP
    PREFLOP --> FLOP: round complete, ≥2 can act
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
    SETTLED --> COMPLETED
    COMPLETED --> [*]
```

---

## 13. Domain Events Emitted

Every transition emits events consumed by the Hand Event Pipeline (`PRD.md` §7.2):

`HAND_STARTED`, `BLIND_POSTED`, `HOLE_CARDS_DEALT` (SEAT_PRIVATE), `ACTION_TAKEN`, `STREET_DEALT`, `UNCALLED_RETURNED`, `SHOWDOWN_REVEAL`, `SHOWDOWN_MUCK`, `POT_AWARDED`, `HAND_COMPLETED`.

Each `ACTION_TAKEN` carries decision context: `street`, `potBefore`, `amountToCall`, `stackBefore`, `board`, `positions`, `activeSeats`.

---

## 14. Mandatory Test Matrix `[C]`

- [ ] Blinds: normal, heads-up, short-stacked SB, short-stacked BB, antes
- [ ] BB option (limped pot check/raise)
- [ ] Action order: preflop/postflop, 3+ handed, heads-up, 3-handed → heads-up transition
- [ ] Min bet, min raise, max (all-in) bounds; raise-to semantics
- [ ] Incomplete all-in does not reopen; cumulative incomplete raises do (§7.4)
- [ ] Single side pot; multiple side pots (3+ all-ins at different levels); folded contributor
- [ ] Uncalled bet returned
- [ ] Split pot; odd chip assignment
- [ ] All 9 categories, kicker comparisons, wheel straight, wheel straight flush, royal flush
- [ ] Board plays
- [ ] Showdown order: river aggressor vs no river bet
- [ ] Walk (everyone folds to BB)
- [ ] Runout after all-in on each street
- [ ] TIMEOUT → check when legal, else fold
- [ ] Every illegal action returns correct `RuleError`, state unchanged
- [ ] `viewFor` never leaks opponent hole cards, burn cards or deck order
- [ ] Property: chip conservation over ≥ 100,000 seeded random hands
- [ ] Property: determinism — same seed + actions → identical event stream
- [ ] Coverage ≥ 95% branches
