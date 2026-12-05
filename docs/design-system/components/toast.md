# Toast

Transient feedback.

## Anatomy

- 272 wide (phone 374x52), min-height 52, radius 12, bg `surface2`, border `lineStrong`, `shadow.toast`, padding 8 6 8 10, gap 10
- Icon disc 28: tint + icon 15 (2.4 stroke)
- Text 14/19
- Optional action (ghost 36) and dismiss (36)

## Variants

| Variant | Spec |
|---|---|
| success | check, `theme.accent` on accent tint .14 |
| info | clock, `info` on `infoTint` |
| warning | clock, `warning` on rgba(232,180,92,.14) |
| error | x, `dangerText` on rgba(255,107,107,.14), persists until dismissed, `role=alert` |

## Behaviour

- Desktop: stack at left 28 top 72, gap 8, max 3, newest on top. Phone: one at a time in the header slot. Hold 4000 ms.

## Accessibility

- `role=status` polite (error: alert).

## Used in

E3.
