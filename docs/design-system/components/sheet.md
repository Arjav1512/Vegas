# Sheet (phone)

Phone panels and dialogs.

## Anatomy

- Full sheet: top 44, 390 wide, radius 24 24 0 0, bg `panel`, border-top `lineStrong`, `shadow.sheet`; handle 36x4 #3a4048 at top 8
- Header 64 (title 18/600, sub 13), tabs padding 0 16 12, body padding 0 16, footer 84 (padding 0 16 12)
- Dialog sheet: top varies (300-420), header 22 6 4 20, footer 2 equal buttons 52 high, padding 12 20 28

## Variants

| Variant | Spec |
|---|---|
| full | settings, players, ledger, log, chat (top 120-200 for chat/log) |
| dialog | edit stack, add chips, end session, seat request |
| tray | reactions top 590 |

## States

| State | Spec |
|---|---|
| open/close | Motion: Sheet; drag down past 30% to dismiss |

## Behaviour

- Scrim `scrimMedium`.

## Accessibility

- `role=dialog`, focus trapped.

## Used in

Phone P*, S2, E8.
