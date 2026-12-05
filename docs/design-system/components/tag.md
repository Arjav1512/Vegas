# Tag

Static status label next to a name.

## Anatomy

- Geist 500 12/20, padding 0 7, radius 6, inset 1px ring

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| default | 20 high |  |  |

## Variants

| Variant | Spec |
|---|---|
| neutral | text `text2`, bg `surface2`, ring `lineStrong` (Guest, Muted) |
| accent | text `theme.accent`, bg `theme.accentTint10`, ring `theme.accentBorder35` (Host, Co-host, 1 request) |
| warning | text `warning`, bg rgba(232,180,92,.1), ring rgba(232,180,92,.35) (Away) |

## States

| State | Spec |
|---|---|
| none | not interactive |

## Behaviour

- Text only, never colour alone.

## Accessibility

- Part of the row's accessible name.

## Used in

P1, P5.
