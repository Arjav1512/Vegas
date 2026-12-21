# Dealer button

Marks the dealer.

## Anatomy

- Circle 24 (phone 20), `dealerButton` fill, 'D' 600 12 (11) `dealerButtonInk`, ring 3px (2px) `bg`

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| desktop | 24 | at seat box left 18 top −18: above the avatar's left shoulder, outside its timer ring |  |
| phone | 13 | in the plate's name line, before the name |  |

Never covers an avatar, a card, a bet, a name, a stack or a seat's timer and label (pilot feedback, 2026-12-21; `e2e/card-layout.spec.ts`).

## Behaviour

- Moves to the next seat at hand start (translate 320 ms standard).

## Accessibility

- Included in the seat name: '…, dealer'.

## Used in

All table screens.
