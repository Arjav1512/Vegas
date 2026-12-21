# Seat plate (phone)

Compact seat for 9-handed portrait.

## Anatomy

- Plate 80x72 centred on `layout.phone.plateCenters`, radius 14, bg `seatPlateBg`, border 1px `seatPlateBorder`, `shadow.plate`
- Avatar 26, name 13/15 500, stack mono 14/17 600
- Card backs 9x13 at avatar right
- Timer / amount / last-action pill: centred, bottom −11 at the top seats; top −10 at the side seats (owner, 2026-12-20): a corner seat's bet hangs from the bottom edge, and the lowest seats' pill reached the first board card when it was raised; top −14 at the two corner seats
- The plate's lines (avatar, name, stack) stand at the edge away from the pill, by seat (pilot feedback, 2026-12-21: a pill covered the avatar): from 1 under the top edge at the top seats; on the bottom edge with no gap between the lines at the side seats; from 7 under the top edge, with no gap, at the corner seats, between the pill and the bet hanging from the bottom edge. A pill never covers an avatar, name or stack (`e2e/card-layout.spec.ts`)
- Dealer button: 13 in the name's line, before the name (as on a seat showing its cards)

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| default | 80x72 |  |  |

## Variants

| Variant | Spec |
|---|---|
| in | avatar border #6b727c, plate border `seatBorderInPhone` |
| acting | plate fill `theme.plateActing`, border accent + `shadow.plateActing` (3px accent and a glow), pill accent mono 600 12/18 padding 0 7 |
| folded | content opacity .42 except the name and stack, which stay at full opacity in `text3` (Taste finding 3, owner-approved 2026-12-06) |
| away | dashed plate, avatar .55, warning badge 16 |
| empty | button: dashed 1.5px `lineDashed`, bg rgba(10,11,13,.7), plus 20 accent + 'Seat N' |
| pending | 1.5px dashed accent, 'Requested' 12 accent |
| show-down | the plate grows to 92x86 (row centres y 123, 212, 301; `game/seating.ts` `SHOWN`): the cards across the top in a 54 high band (1 or 2 cards 43x54, 3 cards 28x54, 4 cards two by two 43x26, 2 apart), then the name (12/14, the dealer button 13 beside it), then the stack (13/14) with the amount pill (14 high) beside it. A card that played takes a 2px accent ring drawn inside it, no lift. Winner plate border accent. Nothing covers a shown card (`e2e/card-layout.spec.ts`; pilot feedback 2026-12-17) |

## States

| State | Spec |
|---|---|
| selected (seat request) | 2px accent ring + 5px accent tint 18 halo, 84x76 |

## Behaviour

- Same as desktop seat.

## Accessibility

- Same naming as desktop.

## Used in

All phone table screens.
