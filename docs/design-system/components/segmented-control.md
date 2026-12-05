# Segmented control

Single choice among 2-5 short options; also tabs in panels.

## Anatomy

- Track: `display: grid`, equal columns, gap 2, padding 3, radius 11, bg `surface2`, border 1px `line`
- Item: height = control height − 8, radius 8, padding 0 10, Geist 500 14 `text2` (mono for numeric options)
- Selected item: bg `surface3`, Geist 600 `text1`, `box-shadow: inset 0 1px 0 rgba(255,255,255,.06)`

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| tabs | 44 track | items 36 | Panel tabs (Players/Game/Preferences, Ledger tabs) |
| default | 40 track | items 32 | Settings options |
| compact | 36 track | items 28, 13px, auto columns | Inline row controls (15m/20m/30m, Everyone/Seated) |
| raise presets | 50 track | items 44, two-line (label 14/16 + mono value) | Raise panel (Min, ½ pot, ¾ pot, Pot/All-in) |

## Variants

| Variant | Spec |
|---|---|
| full-width | columns `repeat(n, minmax(0,1fr))` |
| inline | columns `repeat(n, auto)` |

## States

| State | Spec |
|---|---|
| hover item | text `text1` |
| focus | focus ring on the track (radius 13) |
| disabled | track opacity .45 (e.g. Deck when Match deck is on) |

## Behaviour

- `role=radiogroup`, items `role=radio aria-checked`. Arrow keys move selection. Selected background slides 120 ms.

## Accessibility

- Group label via `aria-label` or adjacent `.lbl`.

## Used in

P2, P3, P4, P7-P9, E2, raise panel.
