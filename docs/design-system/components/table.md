# Table (rail, felt, front edge)

The half-table seen from your seat.

## Anatomy

- Rail: `color.railGradient`, radius per geometry, `shadow.rail`
- Felt: `theme.feltGradient`, `shadow.felt`
- Inner arc line: 1px `feltInnerLine`, no bottom border
- Front-edge bar (the raised curved bar): `frontEdgeGradient`, `inset 0 1px 0 rgba(255,255,255,.2), 0 8px 16px rgba(0,0,0,.6)`

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| desktop | see `layout.desktop.rail/felt/frontEdge` |  |  |
| phone | see `layout.phone.rail/felt/frontEdge` |  |  |

## Variants

| Variant | Spec |
|---|---|
| theme | felt + pot label per theme |

## States

| State | Spec |
|---|---|
| paused / reconnecting | unchanged; overlays dim the console only |

## Behaviour

- Static. Scales with the stage.

## Accessibility

- Decorative (`aria-hidden`).

## Used in

All table screens.
