# V1PLOTurn · PLO, your turn

**When:** Your turn in pot-limit Omaha.

**References:** `reference/V1PLOTurnDesktop.png` (1440x900), `reference/V1PLOTurnDesktop@2x.png`, `reference/V1PLOTurnPhone.png` (390x844), `reference/V1PLOTurnPhone@2x.png`

## Behaviour and states

- 4 hole cards (80x112 desktop / 54x76 phone); opponents show 4 card backs.
- Raise label 'RAISE TO · POT LIMIT · MAX 120'; presets Min 40 · ½ pot 70 · ¾ pot 95 · Pot 120; slider max = pot raise.

## Base layout

> The same words on both layouts (foundations.md §8, owner 2026-12-08): the phone frame's shortened label below now uses the desktop wording, which fits at 390 px.

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `V1PLOTurnDesktop`

_PLO, your turn · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Maya, 356, in hand | 779 | 81 | 128 | 98 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 490 | 356 | 460 | 118 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| timer-bar |  | 121 | 629 | 839 | 3 |
| hand | Your cards | 149 | 653 | 338 | 112 |
| field | 70 | 541 | 725 | 360 | 76 |
| toggle:off | Min 40 | 545 | 813 | 87 | 44 |
| toggle:on | ½ pot 70 | 634 | 813 | 87 | 44 |
| toggle:off | ¾ pot 95 | 722 | 813 | 87 | 44 |
| toggle:off | Pot 120 | 811 | 813 | 87 | 44 |

## Phone · 390x844 · `V1PLOTurnPhone`

_PLO, your turn · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, in hand | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, in hand | 300 | 182 | 80 | 72 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| console |  | 8 | 490 | 374 | 330 |
| timer-bar |  | 9 | 491 | 260 | 3 |
| hand | Your cards | 21 | 505 | 234 | 76 |
| field | 70 | 21 | 599 | 350 | 70 |
| toggle:off | Min 40 | 25 | 705 | 84 | 44 |
| toggle:on | ½ pot 70 | 111 | 705 | 84 | 44 |
| toggle:off | ¾ pot 95 | 197 | 705 | 84 | 44 |
| toggle:off | Pot 120 | 283 | 705 | 84 | 44 |
