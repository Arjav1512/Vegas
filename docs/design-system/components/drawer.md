# Drawer (desktop)

Modal side panel: settings, players, ledger.

## Anatomy

- Right, 440x900, bg `panel`, border-left 1px `lineStrong`, `shadow.drawer`; scrim `scrimLight` over the table
- Header 72: title 19/600 + sub 13 `text2`, close ib
- Tabs (segmented tabs) padding 0 24 16
- Body padding 0 24 (bottom = footer height)
- Footer 80, border-top `line`, padding 0 24, gap 8

## Variants

| Variant | Spec |
|---|---|
| settings | footer '● N changes' + Discard + Update on next hand |
| ledger | Download CSV + Settle up (Taste finding 13: one label for the CSV everywhere) |
| no footer | Preferences, Players |

## States

| State | Spec |
|---|---|
| open/close | Motion: Drawer |

## Behaviour

- Esc closes; focus trapped; returns focus to the opener.

## Accessibility

- `role=dialog aria-label`.

## Used in

P2-P9.
