# Bet chip and pill

A player's bet in front of them.

## Anatomy

- Pill: radius 999, bg `betPillBg`, padding 4 12 4 6 (phone 2 10 2 4), gap 7 (5)
- Chip SVG 20 (16): circle r8 `chip`, dashed ring r5.5 `chipRing` 1.2 dasharray 2.2 1.6
- Amount mono 500 17 (phone 600 15)

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| desktop | ~32 high |  |  |
| phone | ~20 high |  |  |

## Behaviour

- Placed between the seat and the pot; animates per Motion table.
- Every bet lies clearly nearest its own seat and on nothing else (owner, 2026-12-17; `game/seating.ts` `betSpot`, measured by `e2e/card-layout.spec.ts`). Desktop: the top seats' bets under them; a side seat's beside its avatar (10 below its centre, past the card backs or the dealer button), or 10 past the cards it shows. Phone: the top seats' under their plate; a side seat's beside its plate (outer edge at x 100 / 290, growing inward); a corner seat's hangs from its own plate's bottom edge, and that plate's timer and label sit on its top edge. A corner seat showing its cards has its bet in the plate, in place of the label.
- Your own bet is drawn like everyone's, on the felt in front of your console (pilot feedback, 2026-12-20; `ownBetSpot`): centred at x 720, y 574 on desktop and x 195, y 457 on phone; with two boards on the phone it hangs on the front edge (y 481), between the cards and the console.

## Accessibility

- Announced via the action banner / live region.

## Used in

S1, S6b, V1.
