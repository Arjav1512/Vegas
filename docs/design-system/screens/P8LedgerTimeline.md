# P8LedgerTimeline · Ledger · Timeline

**When:** Ledger tab.

**References:** `reference/P8LedgerTimelineDesktop.png` (1440x900), `reference/P8LedgerTimelineDesktop@2x.png`, `reference/P8LedgerTimelinePhone.png` (390x844), `reference/P8LedgerTimelinePhone@2x.png`

## Behaviour and states

- Chronological events with filters All / Chips / Hands / Seats (NEW).

## New functionality

- Timeline filters: NEW.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `P8LedgerTimelineDesktop`

_Ledger, Timeline · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| panel:dialog | Ledger | 1000 | 0 | 440 | 900 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| icon-button | Close | 1384 | 14 | 44 | 44 |
| segmented/radio | [Timeline] of 3 | 1025 | 72 | 391 | 44 |
| seat | Priya, 96, seated | 533 | 81 | 128 | 98 |
| seat | Maya, 356, seated | 779 | 81 | 128 | 98 |
| toggle:on | All | 1025 | 132 | 42 | 32 |
| toggle:off | Chips | 1073 | 132 | 61 | 32 |
| toggle:off | Hands | 1140 | 132 | 65 | 32 |
| toggle:off | Seats | 1211 | 132 | 61 | 32 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, seated | 1009 | 155 | 128 | 98 |
| seat | Theo, 530, seated | 127 | 290 | 128 | 98 |
| seat | Leo, 265, seated | 1185 | 290 | 128 | 98 |
| seat | Nina, 188, seated | 30 | 468 | 128 | 98 |
| seat | Ollie, 87, seated | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| button:secondary | Download CSV | 1025 | 839 | 391 | 44 |

## Phone · 390x844 · `P8LedgerTimelinePhone`

_Ledger, Timeline · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| panel:dialog | Ledger | 0 | 44 | 390 | 800 |
| icon-button | Close | 340 | 61 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, seated | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, seated | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, seated | 300 | 90 | 80 | 72 |
| segmented/radio | [Timeline] of 3 | 16 | 109 | 358 | 44 |
| toggle:on | All | 16 | 165 | 42 | 32 |
| toggle:off | Chips | 64 | 165 | 61 | 32 |
| toggle:off | Hands | 131 | 165 | 65 | 32 |
| toggle:off | Seats | 202 | 165 | 61 | 32 |
| seat-plate | Theo, 530, seated | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, seated | 300 | 182 | 80 | 72 |
| seat-plate | Nina, 188, seated | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 87, seated | 300 | 274 | 80 | 72 |
| console |  | 8 | 490 | 374 | 330 |
| button:secondary | Download CSV | 16 | 771 | 358 | 52 |
