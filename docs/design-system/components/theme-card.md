# Theme card and variant card

Visual radio cards.

## Anatomy

- Theme card: padding 6, radius 14, bg `surface2`, border 1px `lineStrong` (selected 2px accent); swatch 58 high (phone 52) radius 9 with felt gradient + accent dot 12; name 13
- Variant card (Create table): radius 14, padding 12 14, min-height 72, radio dot 20 (selected accent with check), name 15/600 + description 13/18 `text2`; selected border 2px accent + tint .06

## States

| State | Spec |
|---|---|
| focus | focus ring |

## Behaviour

- `role=radio` within `radiogroup`.

## Used in

P4, E2.
