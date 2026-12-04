# Timers (ring, pill, bar, vote ring)

Show remaining action time.

## Anatomy

- Seat ring 72 (r33, stroke 3)
- Seat pill mono 13 accent
- Console bar 3px
- Vote ring 44 (r19 stroke 3) with seconds mono 600 13 centred

## Variants

| Variant | Spec |
|---|---|
| normal | accent |
| warning ≤ 5 s | `warning` + `warningInk`, pill pulse |

## States

| State | Spec |
|---|---|
| paused | frozen, no countdown shown |

## Behaviour

- Linear progress over the table's action time; time bank adds 30 s.

## Accessibility

- Text value always visible.

## Used in

S6, H3, V3.
