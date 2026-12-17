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
- Never over a card or another seat: on the phone the side seats' bets hold their outer edge at x 100 (290) and grow inward, the corner seats' at y 202; beside a seat showing its cards (desktop) the bet moves 10 past them.

## Accessibility

- Announced via the action banner / live region.

## Used in

S1, S6b, V1.
