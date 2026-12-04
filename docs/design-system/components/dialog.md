# Dialog (desktop)

Focused task or confirmation.

## Anatomy

- Centred, width 420-460 (verify 700), radius 20, bg `panel`, border `lineStrong`, `shadow.dialog`, scrim `scrim`
- Header: title 19/600, padding 20 12 4 24, close ib
- Body padding 8 24 20
- Footer: right-aligned, gap 8, padding 16 24, border-top `line`

## Variants

| Variant | Spec |
|---|---|
| alertdialog | End session (danger primary) |
| prize | jackpot: bg `prizeSurface`, border `prizeBorder`, ring 6px rgba(240,200,110,.06) |

## Behaviour

- Enter = primary, Esc = cancel.

## Accessibility

- `role=dialog` / `alertdialog`, labelled by title.

## Used in

P6, P13, P14, H9, E8.
