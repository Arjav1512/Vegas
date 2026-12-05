# Switch

Binary setting that applies (or stages) immediately.

## Anatomy

- Track 44x26, radius 13
- Thumb 20x20 circle, inset 3

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| default | 44x26 | thumb 20 | All settings rows |

## Variants

| Variant | Spec |
|---|---|
| on | track `theme.accent`, thumb `theme.onAccent`, thumb right 3 |
| off | track `surface3`, thumb `text2`, thumb left 3 |

## States

| State | Spec |
|---|---|
| focus | focus ring radius 13 |
| disabled | opacity .4 |
| hover | track brightness: on → `accentHover`, off → #353b42 |

## Behaviour

- Thumb slides 120 ms `standard`. In host settings changes are staged until 'Update on next hand'; in Preferences they apply instantly.

## Accessibility

- `role=switch aria-checked`, labelled by the row label.

## Used in

P1 (Sit out next hand), P2, P3, P4, E2.
