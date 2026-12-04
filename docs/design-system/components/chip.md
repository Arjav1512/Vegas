# Chip (filter / preset / toggle chip)

Compact choice: presets, filters, reason chips, house-rule toggles, quick phrases.

## Anatomy

- Height 32 (36 for house-rule chips on Create table), radius 999, padding 0 12, Geist 500 13 (14)
- Optional leading check 15 when on (house rules)

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| default | 32 | hit area 44 via ::after inset -6 |  |
| rule chip | 36 | padding 0 12 0 9 with check | Create table |

## Variants

| Variant | Spec |
|---|---|
| off | bg `surface2`, border 1px `lineStrong`, text `text2` |
| on | bg `theme.accentTint10`, border 1px `theme.accentBorder50`, text `text1` |

## States

| State | Spec |
|---|---|
| hover | text `text1`, border `linePopover` |
| focus | `shadow.focus` (2px `color.bg` gap + 2px `theme.focusRing`) |
| disabled | opacity .4 |

## Behaviour

- Presets and reason chips are single-select (radio); timeline filters single-select; house-rule chips multi-select (`aria-pressed`).

## Accessibility

- Group with `role=radiogroup` or `role=group` + label.

## Used in

P2 presets, P6 reasons (NEW), P8 filters (NEW), P12 quick phrases (NEW), E2.
