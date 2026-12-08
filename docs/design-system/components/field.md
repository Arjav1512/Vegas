# Field (text / number input)

Text and numeric entry.

## Anatomy

- Height 44 (52 large numeric, 56 hero numeric), radius 10, border 1px `lineStrong`, bg `bg`, padding 0 12, Geist 400 15 `text1`; numbers in Geist Mono 500 (24-26 for large)
- Label above: `.lbl` Geist 500 13 `text2`, gap 6
- Inline compact number field: height 40, padding 0 10, suffix Geist 13 `text3` (SB, BB, seats, each)

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| default | 44 |  |  |
| compact | 40 | w 64-96 | Settings rows |
| large | 52-56 | mono 24-26 | Buy-in, new stack, add chips |

## Variants

| Variant | Spec |
|---|---|
| with leading icon | icon 18 `text3` + gap 8 (invite link) |
| with trailing button | gap 8 + secondary button same height (Join, Copy) |

## States

| State | Spec |
|---|---|
| focus | border `theme.accent` + `shadow.focus` (2px `color.bg` gap + 2px `theme.focusRing`) |
| error | border `danger`; message below Geist 13 `dangerText` (e.g. 'Minimum buy-in is 100') |
| error + focus | border `danger` + the focus shadow in `danger` (2px `color.bg` gap + 2px `danger`): never the green ring around a red border (owner, 2026-12-07) |
| disabled | opacity .4 |
| placeholder | text `text3` |

## Behaviour

- Numeric fields use `inputmode=numeric`, accept integers only, no maximum on buy-ins.

## Accessibility

- Every field has a visible label or `aria-label`; errors linked with `aria-describedby`.

## Used in

S2, P2, P3, P6, P13, E1, E2, E5.
