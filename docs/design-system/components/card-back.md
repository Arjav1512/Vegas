# Card back

Opponents' hidden cards beside their avatar.

## Anatomy

- Fill `theme.cardBack`, border `theme.cardBackBorder`, diagonal pattern `repeating-linear-gradient(45deg, transparent 0 6px, rgba(255,255,255,.06) 6px 9px)`

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| desktop | 16x22, r3, border 1.5 | 2 backs: right −14 top 26 rot −8°, right −22 top 28 rot 8° |  |
| phone | 9x13, r2, border 1 | right −12 top 9 rot −8°, right −18 top 10 rot 8° |  |
| 3 cards (Pineapple) |  | right −10/−17/−24, rot −10/0/10 |  |
| 4 cards (Omaha) |  | right −8/−14/−20/−26, rot −12/−4/4/12 |  |

## Variants

| Variant | Spec |
|---|---|
| per theme | see foundations 1.3 |

## States

| State | Spec |
|---|---|
| none |  |

## Behaviour

- Removed on fold (fly to muck 200 ms).

## Accessibility

- Decorative.

## Used in

All in-hand states.
