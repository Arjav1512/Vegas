# Bet chip and pill

A player's bet in front of them.

Owner-approved 2026-12-20 (option B of pilot feedback batch 2): bets must be seen at a glance and never taken for a stack.

## Anatomy

- Pill: radius 999, solid `betPillBg`, a 1.5 px ring in `theme.accentBorder50` and `shadow.plate`; padding 3 14 3 6 (phone 2 7 2 3), gap 8 (4)
- Chip stack 28x26 (18x17): three chips from the side; tops `theme.accent`, sides the accent mixed 68% into `bg`, notches `theme.onAccent` at .55
- Amount `num-bet` mono 700 22/28 (phone `num-bet-phone` 18/20) in `text1`; a stack is 15 (14) and 500 (600)

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| desktop | 34 high |  |  |
| phone | 24 high |  |  |
| phone, hanging | 20 high (18 on your double board) | amount 17/18 | corner seats; your bet with two boards |
| phone, in a plate | 14 high | amount 12/14, no ring | a corner seat showing its cards |

## Behaviour

- Placed between the seat and the pot; animates per Motion table.
- Every bet lies clearly nearest its own seat and on nothing else (owner, 2026-12-17; `game/seating.ts` `betSpot`, measured by `e2e/card-layout.spec.ts`). Desktop: the top seats' bets under them; a side seat's beside its avatar (10 below its centre, 16 at the two seats next to the top ones, past the card backs or the dealer button), or 10 past the cards it shows. Phone: the top seats' under their plate; a side seat's beside its plate (outer edge at x 100 / 290, growing inward); a corner seat's hangs from its own plate's bottom edge, and that plate's timer and label sit on its top edge, as at every side seat. A corner seat showing its cards has its bet in the plate, in place of the label.
- Your own bet is drawn like everyone's, on the felt in front of your console (pilot feedback, 2026-12-20; `ownBetSpot`): centred at x 720, y 574 on desktop and x 195, y 457 on phone; with two boards on the phone it hangs on the front edge (y 481), between the cards and the console.

## Accessibility

- Announced via the action banner / live region.

## Used in

S1, S6b, V1.
