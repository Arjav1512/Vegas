# Amount pill

Chip deltas and short labels on seats and next to stacks.

## Anatomy

- Geist Mono 600 14/20, padding 1 9, radius 999 (phone: 12/18, padding 0 7)

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| desktop | 22 high |  |  |
| phone | 18 high | label variant text 12 (was 11; Taste finding 11) |  |

## Variants

| Variant | Spec |
|---|---|
| win | bg `theme.accent`, text `theme.onAccent` (+240) |
| prize | bg `prize`, text `prizeInk` (+35 bounty, +50 table share) |
| neutral | bg `surface3`, text `text1` (−5) |
| label | Geist 500 12, text `text2`, bg `surface2`, inset ring `lineStrong` (Shown, All in, Choosing, Done) |

## States

| State | Spec |
|---|---|
| none | not interactive |

## Behaviour

- Appears with the chips-to-winner animation end (fade 120).

## Accessibility

- Signs always present: + / − (U+2212).

## Used in

H1-H10, V2, V4.
