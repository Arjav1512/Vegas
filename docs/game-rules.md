# game-rules.md — Vegas

> Canonical rules for the Vegas rules engine: four v1 variants and the home-game rules.
> Source of truth for `ENG-*` and `HOME-*` requirements in `PRD.md`. If this file and the PRD conflict, stop and ask the owner.
> Fairness protocol (how the RNG is produced): `security.md` §5. This file only assumes an injected RNG.

## 0. Tags

| Tag | Meaning | Agent rule |
|---|---|---|
| `[C]` | Confirmed by the owner (brief or resolved question `RQ-n` in `PRD.md` §16) | Implement as written |
| `[D]` | Derived from standard poker rules | Implement; flag conflicts |
| `[A]` | Assumption, not yet approved | Implement behind config; list in PR |
| `OQ-n` | Open question (`PRD.md` §17) | Do not decide; keep configurable |

Variants in v1 `[C]`: **No-Limit Hold'em (NLHE)**, **Pot-Limit Omaha, 4 cards (PLO4)**, **Pineapple Hold'em (PIN)**, **Double Board Omaha (DBO)**.
Build order `[C]`: NLHE is implemented first (Phase 1); PLO4, PIN and DBO in Phase 5; home-game rules in Phase 6. The framework in §2 is designed for all of them from Phase 1.

---

## 1. Engine Contract `[C]`

- Pure module. No network, storage, clock, logging or global randomness.
- Deterministic: same `tableConfig + handModifiers + seats + button + RNG + inputs` → identical states and events.
- Randomness injected through an `Rng` interface. The engine contains no RNG implementation (ADR 0003): tests use a seedable RNG from test-only code; production uses a CSPRNG in `apps/server`, replaced by the fairness module's keyed generator in Phase 2 (`security.md` §5).
- Input state is never mutated. Every transition returns a new state plus domain events.
- Integer chips only. Bet amounts are raise-to totals.
- The same engine is used by the Table service (live play), replay, the verifier and tests.

```text
newHand(tableConfig, handModifiers, seats[], buttonSeat, rng) -> Ok(HandState, DomainEvent[]) | Err(SetupError)
pendingInputs(state)                    -> PendingInput[]        // who must act and what kind: ACTION | DISCARD | RIT_VOTE
legalActions(state, seat)               -> LegalActionSet        // only for ACTION inputs
apply(state, input)                     -> Ok(HandState, DomainEvent[]) | Err(RuleError)
isSettled(state)                        -> bool
settlement(state)                       -> Settlement            // pots, portions, winners, amounts, drops, bounties
viewFor(state, viewer: SeatNo | NONE)   -> RedactedHandView
```

`input` is one of: `ACTION`, `DISCARD`, `RIT_VOTE`, `SHOW_CARDS`, `RABBIT_HUNT`, `TIMEOUT`, `CLOSE_HAND`.
`viewFor` is the ONLY function that produces client-facing hand state (`security.md` §3).

---

## 2. Variant Framework `[C]`

A variant is data plus two pure functions, not a code branch scattered through the engine. Adding Short Deck, Stud, draw games or mixed games means adding a `VariantSpec` and, where needed, new step types. It does not mean rewriting the engine.

### 2.1 `VariantSpec`

| Field | Type | Meaning |
|---|---|---|
| `id` | enum | `NLHE`, `PLO4`, `PIN`, `DBO` (future: `SHORT_DECK`, `STUD7`, …) |
| `deck` | `DeckSpec` | Card set and canonical order (52-card standard in v1) |
| `holeCards` | int | Cards dealt to each player |
| `discard` | `{count, after: Street}` or none | Discard step (PIN: 1 card after `PREFLOP` betting) |
| `boards` | int | Default board count (1, or 2 for DBO) |
| `boardStreets` | `[{street, cards, burn}]` | Board structure (flop 3, turn 1, river 1, each with 1 burn) |
| `betting` | enum | `NO_LIMIT` or `POT_LIMIT` (future: `FIXED_LIMIT`) |
| `handUse` | enum | `ANY_FIVE` (best 5 of hole + board) or `EXACTLY_TWO_PLUS_THREE` (Omaha) |
| `evaluator` | enum | `HIGH_STANDARD` in v1 (future: `SHORT_DECK_HIGH`, `LOW_A5`, …) |
| `bountyEligible` | bool | Whether the 7-2 game can apply (§15.3) |

### 2.2 v1 variants

| Field | NLHE | PLO4 | PIN | DBO |
|---|---|---|---|---|
| `holeCards` | 2 | 4 | 3 | 4 |
| `discard` | — | — | 1 after PREFLOP | — |
| `boards` | 1 | 1 | 1 | 2 |
| `betting` | NO_LIMIT | POT_LIMIT | NO_LIMIT | POT_LIMIT |
| `handUse` | ANY_FIVE | EXACTLY_TWO_PLUS_THREE | ANY_FIVE | EXACTLY_TWO_PLUS_THREE |
| `bountyEligible` | yes | no | yes (after discard) | no |

The engine can pay the 7-2 game in PIN (`bountyEligible`), but tables offer it in NLHE only (§15.3, owner 2026-12-21).

PIN betting is no-limit `[A]` (the brief does not say; no-limit is the common home-game form).

All four are enabled from engine 0.3.0 (2026-12-04, Phase 5 pulled forward). The variant is chosen at table creation and can be changed in the Game settings; the change applies from the next hand. Short Deck, Stud and mixed games remain for later.

### 2.3 `HandModifiers` (per hand)

Some properties change per hand, not per variant. They are passed to `newHand` and recorded in `HAND_STARTED`.

| Field | Default | Meaning |
|---|---|---|
| `boards` | `variant.boards` | Overrides board count, for example a double-board NLHE bomb pot (§15.2) |
| `bombPot` | none | `{amount}`: everyone posts `amount`, preflop betting is skipped (§15.2) |
| `ritAllowed` | table setting | Whether run it twice may be offered (§15.1) |
| `bounty72` | table setting | `{amount}` or none (§15.3) |
| `jackpotDrop` | none | `{amount}` taken from the main pot when the hand sees a flop (§16) |
| `extraBlindPosts` | `[]` | Seats posting a live big blind to be dealt in early (§5.1) |

**Rule:** every part of the engine reads board count from `state.boards`, never from the variant, and hole-card count from `variant.holeCards`. All code that deals, splits pots or evaluates hands loops over boards and runs.

---

## 3. Table Configuration

| Param | Type | Constraint | Default | Tag |
|---|---|---|---|---|
| `variant` | enum | §2.2 | `NLHE` | `[C]` |
| `maxSeats` | int | 2–9 | 9 | `[C]` range; default `[A]` |
| `smallBlind` | int | ≥ 1 | 1 | `[A]` |
| `bigBlind` | int | ≥ `smallBlind` | 2 | `[A]` |
| `ante` | int | ≥ 0 | 0 | `[A]` |
| `minBuyIn` | int | ≥ `bigBlind` | 40 BB | `[C]` RQ-44: there is **no maximum buy-in**; rebuys are unlimited, any time between hands, each at least `minBuyIn` |
| `actionTimeoutSec` | int | 10–120 | 30 | `[A]` |
| `timeBankSec` | int | 0–300 | 60 per session, +5 every 10 hands | `[C]` RQ-31 |
| `betweenHandsSec` | int | 3–15 | 5 | `[A]` |
| `pace` | enum | `RELAXED`, `NORMAL`, `FAST` (§10.4) | `NORMAL` | `[C]` owner, 2026-12-20 |
| `runItTwice` | bool | — | off | `[A]` |
| `rabbitHunt` | bool | — | off | `[A]` |
| `bounty72` | int or off | ≥ 0 | off | `[A]` |
| `bombPot` | `{everyNHands?, amountBB, boards}` | — | off | `[C]` RQ-19 |

- Chips are integers. No fractional chips anywhere. `[C]`
- No rake. `[C]` (The jackpot drop in §16 is play chips held for players, not rake.)
- Config changes apply from the next hand only. `[C]`

### 3.1 Table service rules outside the engine (2026-12-03, extended 2026-12-04)
These are enforced by the Table service, not the engine; the engine only ever sees `TIMEOUT` and the dealt-in seats.
- **Time bank** (`timeBankSec`, RQ-31): when `actionTimeoutSec` runs out, the acting player's remaining bank starts automatically; the seconds used are deducted when they act. When the bank is empty too, the service sends `TIMEOUT`. +5 s after every 10 hands the player is dealt in, never above `timeBankSec`.
- **Seat requests** (RQ-55): a seat is occupied only after the host approves the request (or auto-approve is on, or the requester is the host). "Sit with away set" seats the player sitting out.
- **Shuffle seats:** before the first hand only, the host may re-seat the seated players at random among the occupied seats (server CSPRNG). Not allowed once the game has started.
- **Pause** (RQ-30): takes effect between hands; asked for during a hand (including the post-hand window) it applies when the hand closes. Resume deals the next hand after `betweenHandsSec`.
- **End session** (RQ-46): the current hand finishes (including the post-hand window), then no more hands are dealt. The session jackpot is returned pro rata to the players whose drops built it (`JACKPOT_RETURNED`).
- **Settings** (2026-12-04): the host and co-hosts change settings in the settings window. Table management settings (auto-approve, own hand strength, chat, guest chat, live log, allow rebuys) apply at once; every other setting is a game setting, saved with "Update on next hand" and applied when the next hand starts. Cross-field rules: big blind ≥ small blind, ante ≤ big blind, minimum buy-in ≥ big blind. A new time bank length gives every player the new length.
- **Rising blinds:** with `blindLevels` on, the blinds and ante are multiplied by a fixed ladder (×1, 2, 3, 4, 6, 8, 10, 15, 20, 30, 40, 50, 75, 100, …) every `blindLevelMinutes` of play. Paused time, and time before the first Start, does not count. A level change is announced; changing the base blinds or the level length restarts the levels.
- **Bomb pots:** triggered by the host or a co-host for the next hand (HOST-010), or every `bombPotEvery` hands; amount `bombPotBB` × the current big blind; `bombPotDoubleBoard` deals two boards. Players waiting to post a big blind sit out a bomb pot.
- **Deal to away players** (RQ-56): away players with chips are dealt in, post blinds, and check or fold at once; they answer `no` to run it twice. A hand is never dealt when every eligible player is away.
- **Allow rebuys:** off refuses rebuys (the first buy-in with the seat request still works; host adjustments still work).
- **Session bad beat jackpot** (RQ-49): when on, each hand that sees a flop (not a bomb pot) drops `min(jackpotDropBB × BB, cap − balance)`. The engine attributes each drop to the main pot's contributors; the service keeps the balance and contributions. A qualifying bad beat (§16.2, `badBeatQualifier`, `jackpotMinDealtIn`) pays the whole balance when the hand closes (`JACKPOT_PAID`), split per §16.2.
- **High hand:** when on, the best hand of the session shown at showdown (§16.3) is announced and shown at the table. Recognition only.

---

## 4. Cards, Deck, Deal Order

### 4.1 Encoding `[C]`
Rank `2 3 4 5 6 7 8 9 T J Q K A` + suit `c d h s`. Examples: `Ah`, `Td`.

### 4.2 Canonical order and shuffle
- Canonical unshuffled order: ranks ascending, suits `c d h s` within rank (`2c 2d 2h 2s 3c … As`). `[C]`
- Shuffle: Fisher–Yates over the canonical order using the injected RNG: for `i` from 51 down to 1, `j = rng.uniformInt(0, i)`, swap `deck[i]` and `deck[j]`. `uniformInt` must be unbiased (rejection sampling, no modulo bias). `[C]`
- After shuffling, cards are drawn from index 0 upward. The position of every card is fixed by the shuffle, which is what makes the verifier (`security.md` §5.6) and rabbit hunting (§15.4) consistent.

### 4.3 Deal order `[C]` (needed for reproducibility and verification)
1. **Hole cards:** one card per dealt-in seat per round, starting with the first dealt-in seat left of the button (heads-up: the non-button seat first), clockwise, for `holeCards` rounds.
2. **Board, per street, per board in order (board 1, then board 2):** burn 1, then deal that street's cards to that board.
   - Single board: burn, flop ×3, burn, turn, burn, river.
   - Two boards: burn, flop ×3 (board 1), burn, flop ×3 (board 2), burn, turn (board 1), burn, turn (board 2), burn, river (board 1), burn, river (board 2).
3. **Second run (run it twice):** dealt after the first run is complete, continuing from the next undealt card, using the same per-street, per-board order for the streets still to come (§15.1).
4. **Rabbit hunt:** continues from the next undealt card, using the same order, as if the hand had continued (§15.4).

### 4.4 Deck capacity `[D]`
The engine computes how many cards a hand needs before offering any option that consumes extra cards. A 9-handed DBO hand uses all 52 cards (36 hole + 10 board + 6 burns). With fewer than the needed cards undealt, the extra run or rabbit hunt is **not offered**. The engine never runs out of cards mid-hand.

Hidden information: burn cards, discards and the undealt deck are never exposed during a session (`security.md` §3).

### 4.5 Checking the shuffle afterwards `[C]` (owner, 2026-12-15)
After the session, players who were dealt into a hand can check its shuffle. That shows every card dealt in the hand,
including folded ones. Each deck comes from a seed committed to before the deal (`docs/verifiable-shuffle.md`); the
reveal goes only to the session's players dealt into a hand, and only after the session ends (`security.md` §5.7).

---

## 5. Seats, Button, Positions

### 5.1 Dealt-in players
- A seat is dealt in if it is occupied, not sitting out, has a stack > 0 at hand start, and is not waiting for the big blind. `[C]`
- A hand starts only with ≥ 2 dealt-in seats. `[D]`
- **New and returning players** choose either to wait until the big blind reaches them or to post a live big blind and be dealt in on the next hand (`extraBlindPosts`). `[C]` RQ-14
- If waiting players would leave fewer than 2 dealt-in seats, they are dealt in without posting. `[A]`

### 5.2 Button `[C]` RQ-26
- Simple moving button: next dealt-in seat clockwise each hand.
- SB = next dealt-in seat after the button. BB = next dealt-in seat after the SB.

### 5.3 Heads-up `[D]`
- The button posts the SB, the other player posts the BB.
- Preflop the button acts first; postflop it acts last.
- Applies whenever exactly 2 seats are dealt in, including after a larger table drops to 2.

### 5.4 Position labels `[A]`
Clockwise from the button, by number of dealt-in players:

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

Labels are used in hand histories and exports, never as on-table advice.

---

## 6. Forced Bets

Order of posting: antes → SB → BB → extra blind posts. In a bomb pot, only bomb amounts are posted (§15.2).

| Rule | Tag |
|---|---|
| Ante: every dealt-in seat posts `ante`. Antes are dead (do not count toward the street contribution). | `[D]` |
| SB posts `smallBlind`; BB posts `bigBlind`. Blinds are live. | `[D]` |
| An extra blind post is a live `bigBlind`. | `[D]` |
| A player whose stack is smaller than a forced bet posts all remaining chips and is all-in. | `[D]` |
| If the BB is all-in for less than `bigBlind`, the amount others must call preflop is still `bigBlind`. | `[D]` |
| The BB has the **option** preflop: if action is only calls, the BB may check or raise. | `[D]` |

---

## 7. Streets & Action Order

| Street | Board cards (per board) | First to act (3+ players) | First to act (heads-up) |
|---|---|---|---|
| PREFLOP | 0 | First dealt-in seat left of the BB | Button (SB) |
| FLOP | 3 | First active seat left of the button | BB |
| TURN | 1 | First active seat left of the button | BB |
| RIVER | 1 | First active seat left of the button | BB |

- "Active" = not folded and not all-in.
- Action passes clockwise, skipping folded and all-in seats.
- With two boards, there is still **one** betting round per street. Both boards are dealt before that street's betting.

---

## 8. Actions & Betting

### 8.1 Actions
`FOLD`, `CHECK`, `CALL`, `BET`, `RAISE`, `ALL_IN`, and `TIMEOUT` (sent by the Table service only).

### 8.2 Definitions
- `streetContribution(seat)` = chips the seat has put in on the current street (live blinds count preflop).
- `currentBet` = highest `streetContribution` on the street.
- `amountToCall(seat)` = `min(currentBet − streetContribution(seat), stack(seat))`.
- `lastFullRaiseSize` = size of the last full bet or raise increment on the street. Initialized to `bigBlind` at the start of every street.
- `potTotal` = chips already in pots + all street contributions on the table.
- All `BET` and `RAISE` amounts are **raise-to totals** for the street. `[C]`

### 8.3 Legality

| Action | Legal when | Amount rule |
|---|---|---|
| `FOLD` | It is the seat's turn | — (folding when a check is free is legal; the UI asks for confirmation) |
| `CHECK` | `amountToCall = 0` | — |
| `CALL` | `amountToCall > 0` | Puts in `amountToCall` (all-in if stack ≤ amount) |
| `BET` | `currentBet = 0` | `minBetTo ≤ betTo ≤ maxBetTo`; below the minimum only as all-in |
| `RAISE` | `currentBet > 0` and raising is open for the seat (§8.6) | `minRaiseTo ≤ raiseTo ≤ maxRaiseTo`; below the minimum only as all-in |
| `ALL_IN` | Seat has chips | Normalized to `CALL`, `BET` or `RAISE` with `allIn = true`; must not exceed `maxRaiseTo` (pot-limit caps it) |
| `TIMEOUT` | Sent by the Table service only | Becomes `CHECK` if legal, else `FOLD` `[C]` |

Any input outside `pendingInputs` / `legalActions` → `RuleError`, state unchanged. `[C]`

`RuleError` codes: `NOT_YOUR_TURN`, `ILLEGAL_ACTION`, `BAD_AMOUNT`, `BAD_CARD`, `HAND_COMPLETE`, `HAND_IN_PROGRESS` (`CLOSE_HAND` before settlement), `UNKNOWN_SEAT`, `NOT_OFFERED`.

`SetupError` codes (from `newHand`): `VARIANT_NOT_ENABLED`, `BAD_CONFIG`, `BAD_SEATS`, `BAD_BUTTON`, `NOT_ENOUGH_PLAYERS`, `BAD_MODIFIER`, `UNSUPPORTED_MODIFIER`, `DECK_CAPACITY`.

Bet and raise are offered only when at least one other seat could still respond (not folded, not all-in) `[D]`; otherwise the seat may only call or fold.

### 8.4 Bounds by betting structure

| Bound | NO_LIMIT | POT_LIMIT |
|---|---|---|
| `minBetTo` | `bigBlind` | `bigBlind` |
| `maxBetTo` | `stack` | `min(stack, potTotal)` |
| `minRaiseTo` | `currentBet + lastFullRaiseSize` | `currentBet + lastFullRaiseSize` |
| `maxRaiseTo` | `streetContribution + stack` | `min(streetContribution + stack, currentBet + potTotal + amountToCall)` |

The pot-limit maximum is "call, then raise the size of the pot": `currentBet + (potTotal + amountToCall)`. `[D]`

### 8.5 Pot-limit worked examples (blinds 1/2) `[D]`
1. Preflop, UTG first to act: `potTotal = 3`, `amountToCall = 2`, `currentBet = 2`. Max raise-to = 2 + 3 + 2 = **7**.
2. UTG raises to 7, next player: `potTotal = 10`, `amountToCall = 7`. Max raise-to = 7 + 10 + 7 = **24**.
3. Flop, pot 20, first to act: max bet = **20**. Bets 20. Next player: `potTotal = 40`, `amountToCall = 20`, max raise-to = 20 + 40 + 20 = **80**.
4. A stack smaller than the pot-limit maximum caps `maxRaiseTo` at the stack (all-in).

### 8.6 Full vs incomplete raise; re-opening `[D]`
- **Full raise:** `raiseTo − currentBet ≥ lastFullRaiseSize`. Sets `lastFullRaiseSize = raiseTo − currentBet`.
- **Incomplete raise:** an all-in where `raiseTo − currentBet < lastFullRaiseSize`. Updates `currentBet`; does not change `lastFullRaiseSize`.
- A seat that has **not yet acted** on the street may raise (min raise uses `lastFullRaiseSize`).
- A seat that **has already acted** may raise again only if, since its last action, the total increase in `currentBet` is ≥ `lastFullRaiseSize` (cumulative incomplete raises can reopen). Otherwise it may only call or fold. `[A]`

### 8.7 Worked example (NLHE, blinds 1/2)
1. UTG raises to 6 → increment 4, `lastFullRaiseSize = 4`, min next raise-to = 10.
2. CO all-in to 8 → incomplete (+2). `currentBet = 8`, `lastFullRaiseSize` stays 4.
3. BTN (has not acted) may raise; min raise-to = 12.
4. If BTN calls 8 and action returns to UTG: increase since UTG acted = 2 < 4 → UTG may only call or fold.

### 8.8 Betting round end `[D]`
A round ends when either:
- only one non-folded seat remains → the hand ends (§11.1), or
- every active seat has acted at least once on the street AND every active seat's `streetContribution = currentBet`.

---

## 9. Discard Step (Pineapple) `[C]` RQ-16

- After PREFLOP betting ends with ≥ 2 non-folded seats, the hand enters `DISCARD`.
- Every non-folded seat, including all-in seats, must discard exactly `discard.count` card(s) from its hole cards.
- Discards are **simultaneous**: the engine accepts `DISCARD {seat, card}` in any order. No player learns another's choice. The UI shows only "discarded" or "choosing".
- `BAD_CARD` if the card is not one of that seat's hole cards; `ILLEGAL_ACTION` if the seat has already discarded.
- **Timeout:** the Table service sends `TIMEOUT`; the engine discards the card that seat received in the last deal round (the third card dealt to it). This is deterministic and replayable.
- When all discards are in, the flop is dealt (or the hand moves to the run-it-twice decision and runout if betting is closed).
- Discarded cards are `SEAT_PRIVATE` to their owner, are never shown to anyone during the session, and are dead.
- If PREFLOP ends with one non-folded seat, there is no discard step.
- In a Pineapple bomb pot (no preflop betting) the discard step comes first, then the flop.
- Events (2026-12-04): `DISCARD_STARTED {seats}` (public), then per seat `DISCARD_MADE {seat, card, byTimeout}` (SEAT_PRIVATE) and `DISCARD_DONE {seat, byTimeout}` (public, no card). The Table service gives every seat one shared deadline (the decision time); away players discard at once.

---

## 10. Runout & Run-It-Twice Decision

### 10.1 Runout `[D]`
If at most one seat can still act (all others are all-in or folded) and bets are matched, the remaining board cards are dealt with no further betting: `… → RUNOUT → SHOWDOWN`.

**Paced (owner, 2026-12-05; engine 0.4.0):** the hand enters status `RUNOUT` (after the run-it-twice decision, if one is offered) and the engine deals one street per `RUNOUT_NEXT` input: the flop (all three cards together), then the turn, then the river, and after an agreed run it twice the same for run 2 from the shared cards. The Table service sends `RUNOUT_NEXT` on a timer (§10.4), so every player sees each street at the same moment; the showdown follows the last card as its own step. Undealt cards exist in no state or view until their street is dealt (INV-2), and the cards come off the deck in the same order as dealing the runout at once, so outcomes and the fairness proof are unchanged. Nothing else is accepted during `RUNOUT`; the next hand, the rabbit hunt and showing cards wait for the showdown.

### 10.2 Run-it-twice decision `[C]` RQ-18
Offered when **all** of these hold:
- the table or hand allows run it twice;
- betting is closed with ≥ 2 non-folded seats and at least one all-in;
- at least one street remains to be dealt;
- enough undealt cards remain for a second runout (§4.4).

Then the hand enters `RIT_DECISION`. Every non-folded seat is asked `RIT_VOTE {yes|no}`. Timeout (10 s `[C]`) counts as `no`. Only if every vote is `yes`, `runs = 2`; otherwise `runs = 1`. **Amended 2026-12-04 (RQ-45):** each vote is public as it arrives (`RIT_VOTED`), and the first `no` (or timeout) decides on one run at once, without waiting for the other votes. The Table service answers `no` at once for away or leaving players.

### 10.4 Paced play `[C]` (owner, 2026-12-20; engine 0.5.0)
Players must be able to follow what just happened. With `apply(state, input, { paced: true })` the engine ends a step on each moment worth seeing and keeps it in `state.held`; the input `CONTINUE` goes on. The Table service always plays paced and decides how long each moment lasts (`packages/protocol/src/pace.ts`, the same for every player):

| Held on | What stands | `CONTINUE` then |
|---|---|---|
| `ACTION` (an action or a timeout) | The bet or check is on the table; `toAct` is null and nobody can act | Passes the turn, ends the street (uncalled chips, gather, next cards), awards the pot after the last fold, or starts the runout |
| `BOARD` | The last card of a runout is face up; no hand is shown yet | Shows the hands |
| `SHOWDOWN` (status `SHOWDOWN`) | The hands are shown or mucked; no result exists, in any state, view, log line or event | Awards the pots and settles |

- **The winner is never known before the cards:** the result is not computed into the state until the hands are shown, so no client can be sent it early.
- **Decision time is never spent on a pause:** a player's clock (and the run-it-twice and discard deadlines) starts after the pause and after the time the browsers need to deal the new cards (`cuesMs`). They may act as soon as it is their turn. The action timer, time bank and sit-out rules are unchanged.
- The events, their order and the result are the same paced or not (a property test plays random hands of every variant both ways).
- Away and leaving players are passed one at a time, each with its own pause.

---

## 11. Hand Ending

### 11.1 Everyone folds `[D]`
- The last remaining seat wins all pots immediately. No cards are revealed. No further board cards are dealt (rabbit hunt can show them afterwards; §15.4).
- "Walk": everyone folds to the BB → the BB wins.

### 11.2 Uncalled bet `[D]`
Before pots are built, the part of the highest contribution that no other seat matched is returned to its bettor (`UNCALLED_RETURNED`).

### 11.3 Showdown order `[D]`
- The last aggressor on the final betting street shows first; then clockwise.
- No bet on the final street → first non-folded seat left of the button shows first; then clockwise.
- All-in with runout: all non-folded hands are revealed automatically. `[C]`
- A seat that cannot win any portion of any pot may muck when it is its turn to show. `[C]` Exception: with the bad beat jackpot on, a hand that could qualify is always shown (§16.2).
- Mucked hands are never revealed during the session (`security.md` §3). The session-end seed reveal makes them computable; that disclosure is accepted and stated in the UI (`security.md` §5.7).

---

### 11.4 Server restart mid-hand `[C]` RQ-87
- If the game server restarts while a hand is in progress, that hand is cancelled: the Table records
  `HAND_VOIDED {handNumber, reason: "SERVER_RESTART"}` in the session stream, every stack returns to its value
  before the hand (blinds, antes, bets and any jackpot drop included), and nothing from the hand reaches the ledger
  (it only moves at `HAND_CLOSED`). The deck is never stored, so a hand cannot be resumed.
- A hand that had already closed keeps its result. The button stays where it was before the cancelled hand; the
  hand number is not reused (the next hand is the following number).
- A running game comes back paused, so nobody is timed out before they reconnect; the host or a co-host resumes.

## 12. Pots

### 12.1 Side-pot construction `[D]`
1. Collect each seat's total contribution for the hand (all streets, antes and bomb amounts included, folded seats included).
2. Take the distinct contribution levels of non-folded all-in seats, sorted ascending, plus the maximum contribution.
3. For each level `L` (previous level `P`): pot amount = Σ over all seats of `min(contribution, L) − min(contribution, P)`.
4. Eligible winners of that pot = non-folded seats with contribution ≥ `L`.
5. Folded seats' chips stay in pots; folded seats are never eligible.

Example: contributions A 50 (all-in), B 120 (all-in), C 200, D 200 → Main 200 (A,B,C,D), Side 1 210 (B,C,D), Side 2 160 (C,D), total 570.

### 12.2 Portions: runs × boards `[C]` RQ-17, RQ-18
Each pot is divided into `runs × boards` portions before awarding:
1. Split the pot equally across runs. Remainder chips go one at a time to run 1, then run 2.
2. Split each run's share equally across boards. Remainder chips go one at a time to board 1, then board 2.
3. Award each portion independently to the best hand **on that run's version of that board** among the pot's eligible seats.

Single run and single board → one portion per pot (the standard case).

### 12.3 Awarding `[D]`
- Award pots from the last side pot to the main pot; within a pot, portions in run order then board order.
- Ties within a portion split equally. Odd chips go one at a time to tied winners, starting with the first tied winner clockwise from the button. `[C]` RQ-26
- A seat that wins every portion of every pot it is eligible for "scoops".

### 12.4 Chip conservation `[D]`
- Within a hand, after **every** transition: Σ stacks + Σ pots + Σ street contributions + jackpot drop taken = constant.
- After settlement, bounty transfers (§15.3) are zero-sum among stacks.
- Property-tested for every variant and modifier combination.

---

## 13. Hand Evaluation `[D]`

### 13.1 Ranking (high, standard deck)

| Rank | Category | Tie-break order |
|---|---|---|
| 9 | Straight flush | Top card (A-high = royal flush; `5-4-3-2-A` is lowest) |
| 8 | Four of a kind | Quad rank → kicker |
| 7 | Full house | Trips rank → pair rank |
| 6 | Flush | All 5 cards high → low |
| 5 | Straight | Top card (wheel `A-2-3-4-5` = 5-high, lowest) |
| 4 | Three of a kind | Trips rank → 2 kickers |
| 3 | Two pair | High pair → low pair → kicker |
| 2 | One pair | Pair rank → 3 kickers |
| 1 | High card | All 5 cards high → low |

Suits never break ties. The evaluator returns a totally ordered value; equal values split.

### 13.2 Hand-use rules
- `ANY_FIVE` (NLHE, PIN after discard): best 5 of the 2 hole cards + 5 board cards; may use 0, 1 or 2 hole cards. "Board plays" is possible.
- `EXACTLY_TWO_PLUS_THREE` (PLO4, DBO): best hand using **exactly 2** of the 4 hole cards and **exactly 3** of the 5 board cards (60 combinations). A four-card flush on board with one suited hole card is **not** a flush.
- With two boards, each board is evaluated separately against the same hole cards.

### 13.3 Hand names
The evaluator also returns a display name (for example "Flush, ace high"; the screens draw it short, "Flush (A)", `docs/design-system/foundations.md` §8.3). Names appear only after the hand's betting is over (`design.md` §6); they are never shown during a hand.

---

## 14. Variant Specifics

### 14.1 NLHE `[C]`
Two hole cards, one board, no-limit, `ANY_FIVE`. The reference implementation for Phase 1.

### 14.2 PLO4 `[C]`
Four hole cards, one board, pot-limit (§8.4–8.5), `EXACTLY_TWO_PLUS_THREE`. "Show cards" may reveal any subset of the four (§15.5).

### 14.3 Pineapple (PIN) `[C]`
Three hole cards, discard 1 after PREFLOP betting (§9), then two-card Hold'em with `ANY_FIVE`. Preflop min-raise and bounds are standard no-limit. The 7-2 game uses the two kept cards.

### 14.4 Double Board Omaha (DBO) `[C]`
PLO4 with two boards. One betting round per street; both boards dealt before betting. Every pot is split half per board (§12.2); the best Omaha hand on each board wins that half. A player can scoop by winning both.

- **No run it twice** (owner, 2026-12-21): the setting is not offered for DBO tables and the server refuses it (§15.1). Nor in a double-board bomb pot in any game.

- **Each board is judged on its own** (the standard rule; checked 2026-12-21 after a player thought the hole cards are split 2/2 between the boards): exactly two of your four hole cards plus three of that board's cards. Any two may play on each board, and the same two may play on both. After every showdown the console says so: "Each board uses its own best two of your four hole cards." (to anyone not dealt in: "…of each player's four hole cards").

---

## 15. Home-Game Rules (Phase 6)

All are table settings controlled by the host, recorded in `HAND_STARTED`, and off by default `[A]`, except show cards, which is on by default `[A]` (2026-12-04: harmless, and expected at a home game). They change from the next hand ("Update on next hand", §3).

Implemented 2026-12-04 (engine 0.2.0). Extra modifier: `revealAllIn` ("reveal hands when no more action is possible", host setting, default on for new tables since 2026-12-20, owner; it was off): when betting closes with at most one seat able to act, every live hand is revealed at once (`HANDS_REVEALED`), before the run-it-twice decision and the runout. Without it, hands are revealed at showdown as in §11.3.

### 15.1 Run it twice `[C]` RQ-18
- Never on two boards (owner, 2026-12-21): not in Double Board Omaha, and not in a double-board bomb pot in any game. For DBO the setting is not shown, the server refuses it, a change of game to DBO turns it off, and a table saved with it on in DBO never offers it. In other games the setting stays for one-board hands; a double-board bomb pot never asks, and a vote is refused. The engine can still deal two runs on two boards (four portions); the table never asks it to.
- Offered per §10.2. Maximum two runs.
- Run 1 deals the remaining streets as usual. Run 2 then deals the same remaining streets from the next undealt cards, with burns, in the order in §4.3.
- Cards already on the board before the all-in are shared by both runs.
- Each pot is split across runs (§12.2) and each run is awarded independently.
- Not offered when deck capacity is insufficient (§4.4).

### 15.2 Bomb pots `[C]` RQ-19
- Triggered by the host for the next hand, or automatically every N hands (table setting).
- Every dealt-in seat posts `bombPot.amount` (set in big blinds). No blinds, no ante. Short stacks post all they have and are all-in.
- Preflop betting is skipped. The flop is dealt immediately.
- Postflop betting starts with the first active seat left of the button. `lastFullRaiseSize = bigBlind`.
- Works in every variant. `bombPot.boards = 2` makes a double-board bomb pot in any variant (NLHE included); pots then split per §12.2. A double-board bomb pot is never run twice (§15.1).
- The button moves as usual. Seats sitting out or waiting for the BB are not included.
- If that leaves fewer than two players, the bomb is **held over to a later hand, never skipped, and never freezes the
  table** (owner, 2026-12-28): a normal hand is dealt instead (the waiters post their big blind in it), and the bomb —
  whether called by the host or due from the every-N-hands schedule — lands the next hand that two or more can play.
- Bomb pots never take a jackpot drop and never qualify for the bad beat jackpot `[A]`.

### 15.3 7-2 game (bounty) `[C]` RQ-20
- **No-Limit Hold'em only** (owner, 2026-12-21; it was NLHE and PIN). In every other game the setting is not shown, the server refuses it, a change of game turns it off, and a table saved with it on never pays it. The engine still pays it in `bountyEligible` variants (NLHE, PIN, where the kept two cards must be 7 and 2), so a later decision can bring PIN back.
- A player qualifies by holding 7 and 2 (any suits), **winning the entire main pot** (every run and board portion of it), and **showing both cards** (at showdown, or via §15.5 if the pot was won uncontested). `[A]` for "entire main pot"
- Every other dealt-in seat pays the bounty `amount` to the qualifier, capped at that seat's stack after settlement.
- Paid during the post-hand window (`BOUNTY_PAID`). Zero-sum among stacks.

### 15.4 Rabbit hunting `[C]` RQ-21
- Available only after a hand ends before all board cards were dealt (everyone folded), when the table allows it and deck capacity permits.
- Any player dealt in may request it during the post-hand window. The result is shown to everyone at the table.
- Shows the board cards that **would** have been dealt, from the real deck order, skipping burns exactly as §4.3 (burns themselves are never shown).
- Purely informational. It never changes results, pots or stacks.
- Not available after a runout or showdown (no undealt board streets).

### 15.5 Show cards `[C]` RQ-22
- During the post-hand window, any player who was dealt in may show **any subset** of their hole cards: one or both in Hold'em, any of four in Omaha. Discarded cards can never be shown.
- At showdown, a player whose turn it is to show may also show instead of mucking.
- Shown cards become public (`CARDS_SHOWN`) and appear in history and replays.

### 15.6 Post-hand window
After settlement, the hand enters `POST_HAND` for `betweenHandsSec` (the table's pace lengthens or shortens it, §10.4; counted from the moment the winner is named). Show cards, rabbit hunt and bounty claims happen here. The Table service then sends `CLOSE_HAND`, which emits `HAND_CLOSED` with final stacks. Projections (ledger, history, stats) read `HAND_CLOSED`.

---

## 16. Jackpot Drop, Bad Beat Qualification, High Hand (Phase 9)

The engine supplies pure functions. The Table service and projections hold the jackpot balance across hands.

### 16.1 Drop `[C]` RQ-24
- When `jackpotDrop` is set and the hand saw a flop ("no flop, no drop"), `min(drop.amount, mainPot)` is taken from the main pot after uncalled bets are returned and before awarding (`JACKPOT_DROP`).
- Bomb pots never drop.

### 16.2 Bad beat qualification `[C]` RQ-24, values `OQ-6`
`qualifiesBadBeat(settlement, rules) → {loserSeat, winnerSeat} | none`. A hand qualifies only if all hold:
- it reached showdown with a single run and a single board, and was not a bomb pot;
- at least `rules.minDealtIn` (default 4) seats were dealt in;
- the losing hand ranks at or above the variant's qualifier (separate qualifiers for Hold'em and Omaha families);
- the losing hand uses **both** hole cards in its best five (always true in Omaha);
- it lost to a better hand.

Every hand that reached showdown counts, in any showdown order. Auto-mucking (§11.3) would otherwise hide a beaten
hand whenever the winner showed first, so when the jackpot is on, a hand that meets the qualifier with both hole cards
in a hand that can qualify is always shown, never auto-mucked (modifier `badBeat`, engine 0.4.1; QA-01, audit
2026-12-09). Ties between equal losing hands go to the first seat clockwise from the button. The high hand (§16.3)
and the 7-2 bounty (§15.3) don't depend on showdown order: the best hand and every winner are always shown.

Payout split defaults `[A]`: loser 50%, winner 25%, the rest of the dealt-in seats share 25% equally. Each share is floored; remainder chips go to the loser.

### 16.3 High hand of the night `[C]` RQ-25
`highHandCandidate(settlement)` returns the best hand shown at showdown that uses at least one hole card. The session projection keeps the best one (ties: earliest hand). Recognition only; no chips move. The table announces it (the chat line, the header and the H10 card) only from a full house up; a weaker best hand is still recorded in the log (owner, 2026-12-09; QA-08).

---

## 17. Hand State Machine

```mermaid
stateDiagram-v2
    [*] --> DEALING
    DEALING --> PREFLOP: blinds/antes posted
    DEALING --> FLOP: bomb pot (skip preflop)
    PREFLOP --> DISCARD: variant has discard and ≥2 remain
    PREFLOP --> FLOP: round complete, ≥2 can act
    DISCARD --> FLOP: all discards in, ≥2 can act
    DISCARD --> RIT_DECISION: betting closed, all-in
    PREFLOP --> RIT_DECISION: betting closed, all-in, RIT offered
    FLOP --> TURN
    TURN --> RIVER
    RIVER --> SHOWDOWN
    FLOP --> RIT_DECISION: betting closed, all-in, RIT offered
    TURN --> RIT_DECISION: betting closed, all-in, RIT offered
    PREFLOP --> RUNOUT: ≤1 can act, RIT not offered
    DISCARD --> RUNOUT
    FLOP --> RUNOUT
    TURN --> RUNOUT
    RIT_DECISION --> RUNOUT: runs = 1 or 2
    RUNOUT --> SHOWDOWN
    PREFLOP --> SETTLED: all but one fold
    FLOP --> SETTLED: all but one fold
    TURN --> SETTLED: all but one fold
    RIVER --> SETTLED: all but one fold
    SHOWDOWN --> SETTLED
    SETTLED --> POST_HAND
    POST_HAND --> CLOSED: CLOSE_HAND
    CLOSED --> [*]
```

---

## 18. Domain Events

Every transition emits events consumed by the event log (`PRD.md` §10). Visibility classes are defined in `security.md` §3.2.

| Event | Visibility | Content |
|---|---|---|
| `HAND_STARTED` | PUBLIC | variant, config, modifiers, button, seats, stacks, `deckCommitment`, `engineVersion` |
| `FORCED_BET_POSTED` | PUBLIC | seat, kind (`ANTE`, `SB`, `BB`, `EXTRA_BB`, `BOMB`), amount, allIn |
| `HOLE_CARDS_DEALT` | SEAT_PRIVATE | seat, cards |
| `ACTION_TAKEN` | PUBLIC | seat, action, raiseTo, allIn, context: `street, potBefore, amountToCall, stackBefore, boards, activeSeats` |
| `DISCARD_MADE` | SEAT_PRIVATE (card) + PUBLIC notice `DISCARD_DONE` (seat only) | seat, card, byTimeout |
| `HANDS_REVEALED` | PUBLIC | live hands shown at an all-in when `revealAllIn` is on |
| `RIT_OFFERED` / `DISCARD_STARTED` | PUBLIC | seats asked to vote or discard |
| `RIT_VOTED` | PUBLIC after all votes | seat, vote |
| `RIT_DECIDED` | PUBLIC | runs |
| `STREET_DEALT` | PUBLIC | run, board, street, cards |
| `UNCALLED_RETURNED` | PUBLIC | seat, amount |
| `SHOWDOWN_REVEAL` | PUBLIC | seat, cards, per-board hand value and name |
| `SHOWDOWN_MUCK` | PUBLIC (no cards) | seat |
| `JACKPOT_DROP` | PUBLIC | amount |
| `POT_AWARDED` | PUBLIC | pot index, run, board, eligible, winners, amounts |
| `HAND_SETTLED` | PUBLIC | stacks after awards |
| `CARDS_SHOWN` | PUBLIC | seat, cards |
| `RABBIT_DEALT` | PUBLIC | requestedBy, board, street, cards |
| `BOUNTY_PAID` | PUBLIC | winner, payers, amounts |
| `HAND_CLOSED` | PUBLIC | final stacks |
| `HAND_VOIDED` | PUBLIC (session stream, Table service) | handNumber, reason `SERVER_RESTART`: the hand was cancelled at a restart and stacks returned to before it (§11.4) |

---

## 19. Mandatory Test Matrix `[C]`

Every item is a named test. Tests build hands from seeded RNGs and stacked decks (`packages/engine/test-support/`) in TypeScript; there is no separate fixture folder.

### 19.1 Framework and deck (Phase 1)
- [ ] Canonical order; seeded Fisher–Yates reproducible; `uniformInt` unbiased (statistical test over seeded draws)
- [ ] Deal order for 2, 3 and 4 hole cards; heads-up first card to non-button
- [ ] Board deal order with burns for 1 and 2 boards
- [ ] Deck capacity calculation: 9-handed DBO uses exactly 52; extra run and rabbit not offered when short
- [ ] `HandModifiers.boards` overrides `variant.boards` everywhere (deal, split, evaluate)

### 19.2 Blinds and seating (Phase 1)
- [ ] Blinds: normal, heads-up, short-stacked SB, short-stacked BB, antes
- [ ] Extra big blind post; waiting-for-BB seat excluded; waiting seats dealt in when < 2 would remain
- [ ] BB option (limped pot check or raise)
- [ ] Action order: preflop, postflop, 3+ handed, heads-up, 3-handed → heads-up transition

### 19.3 No-limit betting (Phase 1)
- [ ] Min bet, min raise, max (all-in); raise-to semantics
- [ ] Incomplete all-in does not reopen; cumulative incomplete raises do (§8.6–8.7)
- [ ] Every illegal input returns the correct `RuleError`, state unchanged
- [ ] TIMEOUT → check when legal, else fold

### 19.4 Pots and showdown (Phase 1)
- [ ] Single side pot; 3+ all-ins at different levels; folded contributor
- [ ] Uncalled bet returned
- [ ] Split pot; odd chip clockwise from button
- [ ] Showdown order: final-street aggressor vs no bet; auto-reveal on all-in runout; muck only when unable to win
- [ ] Walk (everyone folds to BB)
- [ ] Runout after all-in on each street

### 19.5 Evaluation (Phase 1 for `ANY_FIVE`, Phase 5 for Omaha)
- [ ] All 9 categories, kicker comparisons, wheel straight, wheel straight flush, royal flush
- [ ] Board plays (`ANY_FIVE`)
- [ ] Omaha: exactly 2 + 3 (board four-flush with one suited hole card is not a flush; board quads; board straight not usable without 2 hole cards)
- [ ] Hand names correct for every category

### 19.6 Redaction (Phase 1)
- [ ] `viewFor` never leaks opponent hole cards, discards, burn cards, undealt deck, RIT votes before all are in
- [ ] Snapshot tests per viewer for every state in §17

### 19.7 Pot-limit (Phase 5)
- [x] All examples in §8.5; max bet = pot; max raise with prior callers; stack caps the maximum
- [x] Pot-limit with antes, with a short all-in BB, and in a bomb pot
- [x] `ALL_IN` larger than the pot-limit maximum is rejected (`BAD_AMOUNT`)

### 19.8 Pineapple (Phase 5)
- [x] Discard step entered only with ≥ 2 non-folded seats; all-in seats must discard
- [x] Simultaneous discards in any order give identical results
- [x] `BAD_CARD`, double discard; timeout discards the third card dealt
- [x] Discards never appear in any other seat's view or in any public event

### 19.9 Double board (Phase 5)
- [x] Two-board deal order; one betting round per street
- [x] Pot split per board; scoop; split on one board only; odd chip to board 1
- [x] Each board uses its own best two of the four hole cards: a different two on each board (never a 2/2 split in the order dealt), the same two on both, never three (§14.4)
- [x] Side pots × boards; folded contributor across boards
- [x] 9-handed DBO completes without running out of cards

### 19.10 Home-game rules (Phase 6)
- [x] RIT offered only when all conditions hold (§10.2); any `no` or timeout → one run
- [x] RIT on flop, turn and river all-ins; side pots × runs; odd chip to run 1; RIT × double board = 4 portions
- [x] By game (2026-12-21): RIT refused and never offered in DBO, nor in a double-board bomb pot (NLHE, PLO4; a one-board bomb pot still asks); the 7-2 bounty refused and never paid outside NLHE; a change of game turns them off; a saved table with them on comes back without them (`apps/server/test/house-rules.test.ts`)
- [x] Bomb pot: posting, short-stack all-in, skip preflop, postflop first to act, double-board bomb pot in NLHE and PLO4
- [x] 7-2: qualifies by showdown or post-hand show; not when only part of the main pot is won; payer cap at stack; not in Omaha variants; PIN uses kept cards
- [x] Rabbit hunt: correct cards from deck order with burns skipped; not offered after showdown or when capacity is short; no effect on stacks
- [x] Show cards: any subset; discards rejected; not available to seats that were not dealt in

### 19.11 Jackpot and high hand (Phase 9)
- [x] Drop only when a flop is dealt; never in bomb pots; capped at main pot
- [x] Bad beat qualification: each condition individually failing; both-hole-cards rule in Hold'em; payout split and rounding
- [x] High hand ignores board-only hands; earliest wins ties

### 19.12 Properties (every phase that adds a variant or modifier)
- [ ] Chip conservation over ≥ 100,000 seeded random hands **per variant**, and per modifier combination (bomb pot, two boards, RIT, bounty, drop)
- [ ] Determinism: same seed + inputs → identical event stream
- [ ] Replay: folding the events back through the engine reproduces the final state
- [ ] Branch coverage ≥ 95% for the engine
