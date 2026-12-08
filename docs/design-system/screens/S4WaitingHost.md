# S4WaitingHost · Waiting room, host

**When:** Table created, game not started.

**References:** `reference/S4WaitingHostDesktop.png` (1440x900), `reference/S4WaitingHostDesktop@2x.png`, `reference/S4WaitingHostPhone.png` (390x844), `reference/S4WaitingHostPhone@2x.png`

## Behaviour and states

- Felt centre note 'Waiting to start · 5 of 9 seated · NLH 1/2 · buy-in 100–500'. Header 'Not started' pill, no level pill.
- Console: you (host) + invite link with Copy (the link ends in an ellipsis when it does not fit; Taste finding 7) + 'Start game' (primary 72 high with the play icon inline, the action row's height; was 96 with the icon stacked; second-review finding 4) + Shuffle seats / Settings. 'needs 2 to start'.

## Base layout

> The same words on both layouts (foundations.md §8, owner 2026-12-08): the phone frame's shortened label below now uses the desktop wording, which fits at 390 px.

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `S4WaitingHostDesktop`

_Waiting room, host · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| seat | Seat 5, open. Sit here | 533 | 81 | 128 | 98 |
| seat | Maya, 356, seated | 779 | 81 | 128 | 98 |
| seat | Seat 4, open. Sit here | 303 | 155 | 128 | 98 |
| seat | Seat 7, open. Sit here | 1009 | 155 | 128 | 98 |
| seat | Theo, 530, seated | 127 | 290 | 128 | 98 |
| seat | Leo, 265, seated | 1185 | 290 | 128 | 98 |
| seat | Nina, 188, seated | 30 | 468 | 128 | 98 |
| seat | Seat 9, open. Sit here | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| button:primary | Start game | 957 | 655 | 336 | 96 |
| button:secondary | Copy | 806 | 699 | 95 | 44 |
| button:secondary | Shuffle seats | 957 | 761 | 164 | 52 |
| button:secondary | Settings | 1129 | 761 | 164 | 52 |

## Phone · 390x844 · `S4WaitingHostPhone`

_Waiting room, host · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Seat 4, open. Sit here | 10 | 90 | 80 | 72 |
| seat-plate | Seat 5, open. Sit here | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, seated | 202 | 90 | 80 | 72 |
| seat-plate | Seat 7, open. Sit here | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, seated | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, seated | 300 | 182 | 80 | 72 |
| seat-plate | Nina, 188, seated | 10 | 274 | 80 | 72 |
| seat-plate | Seat 9, open. Sit here | 300 | 274 | 80 | 72 |
| console |  | 8 | 490 | 374 | 330 |
| button:secondary | Copy invite link | 321 | 575 | 46 | 44 |
| button:primary | Start game | 25 | 635 | 342 | 64 |
| button:secondary | Shuffle seats | 25 | 711 | 167 | 48 |
| button:secondary | Settings | 200 | 711 | 167 | 48 |
