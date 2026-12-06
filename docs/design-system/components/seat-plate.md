# Seat plate (phone)

Compact seat for 9-handed portrait.

## Anatomy

- Plate 80x72 centred on `layout.phone.plateCenters`, radius 14, bg `seatPlateBg`, border 1px `seatPlateBorder`, `shadow.plate`
- Avatar 26, name 13/15 500, stack mono 14/17 600
- Card backs 9x13 at avatar right
- Timer / amount pill: centred, bottom −11

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| default | 80x72 |  |  |

## Variants

| Variant | Spec |
|---|---|
| in | avatar border #6b727c, plate border `seatBorderInPhone` |
| acting | plate border accent + `shadow.plateActing`, pill accent mono 600 12/18 padding 0 7 |
| folded | content opacity .42 except the name and stack, which stay at full opacity in `text3` (Taste finding 3, owner-approved 2026-12-06) |
| away | dashed plate, avatar .55, warning badge 16 |
| empty | button: dashed 1.5px `lineDashed`, bg rgba(10,11,13,.7), plus 20 accent + 'Seat N' |
| pending | 1.5px dashed accent, 'Requested' 12 accent |
| show-down | cards (26x34, 4 cards 19x32) rise 12 above the plate; winner plate border accent |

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
