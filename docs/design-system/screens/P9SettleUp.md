# P9SettleUp · Ledger · Settle up

**When:** Ledger tab.

**References:** `reference/P9SettleUpDesktop.png` (1440x900), `reference/P9SettleUpDesktop@2x.png`, `reference/P9SettleUpPhone.png` (390x844), `reference/P9SettleUpPhone@2x.png`

## Behaviour and states

- Fewest transfers (8 here). **While the session runs:** a read-only preview, no chips, lead "Preview from the stacks so far. It changes until the session ends; payments are recorded after that. Play money, so settle however your group does." (`../proposals/P4-ledger/P9-preview-desktop.png`, `P9-preview-phone.png`). **After it ends:** the rows, count line and dialogs of E7 (L3-L5), with E3's toast "Payment recorded". Copy summary (NEW), Download CSV (Taste finding 13: never "Export CSV").

## New functionality

- Copy summary: NEW. Mark paid: replaced by Record payment (P4).

## Base layout

> P4 (2026-12-07): the boxes below are the original reference frames. Their 'Mark paid' toggles are superseded by the settle row's trailing element in `components/ledger-table.md` (Record payment, or a status tag).

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `P9SettleUpDesktop`

_Ledger, Settle up · desktop_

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
| segmented/radio | [Settle up] of 3 | 1025 | 72 | 391 | 44 |
| seat | Priya, 96, seated | 533 | 81 | 128 | 98 |
| seat | Maya, 356, seated | 779 | 81 | 128 | 98 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, seated | 1009 | 155 | 128 | 98 |
| toggle:on | Paid | 1351 | 211 | 65 | 32 |
| toggle:off | Mark paid | 1333 | 263 | 83 | 32 |
| seat | Theo, 530, seated | 127 | 290 | 128 | 98 |
| seat | Leo, 265, seated | 1185 | 290 | 128 | 98 |
| toggle:off | Mark paid | 1333 | 315 | 83 | 32 |
| toggle:off | Mark paid | 1333 | 367 | 83 | 32 |
| toggle:off | Mark paid | 1333 | 419 | 83 | 32 |
| seat | Nina, 188, seated | 30 | 468 | 128 | 98 |
| seat | Ollie, 87, seated | 1282 | 468 | 128 | 98 |
| toggle:off | Mark paid | 1333 | 471 | 83 | 32 |
| toggle:off | Mark paid | 1333 | 523 | 83 | 32 |
| toggle:off | Mark paid | 1333 | 575 | 83 | 32 |
| console |  | 120 | 628 | 1200 | 248 |
| button:secondary | Copy summary | 1025 | 839 | 192 | 44 |
| button:secondary | Download CSV | 1225 | 839 | 192 | 44 |

## Phone · 390x844 · `P9SettleUpPhone`

_Ledger, Settle up · phone_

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
| segmented/radio | [Settle up] of 3 | 16 | 109 | 358 | 44 |
| seat-plate | Theo, 530, seated | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, seated | 300 | 182 | 80 | 72 |
| toggle:on | Paid | 309 | 244 | 65 | 32 |
| seat-plate | Nina, 188, seated | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 87, seated | 300 | 274 | 80 | 72 |
| toggle:off | Mark paid | 291 | 296 | 83 | 32 |
| toggle:off | Mark paid | 291 | 348 | 83 | 32 |
| toggle:off | Mark paid | 291 | 400 | 83 | 32 |
| toggle:off | Mark paid | 291 | 452 | 83 | 32 |
| console |  | 8 | 490 | 374 | 330 |
| toggle:off | Mark paid | 291 | 504 | 83 | 32 |
| toggle:off | Mark paid | 291 | 556 | 83 | 32 |
| toggle:off | Mark paid | 291 | 608 | 83 | 32 |
| button:secondary | Copy | 16 | 771 | 175 | 52 |
| button:secondary | CSV | 199 | 771 | 175 | 52 |
