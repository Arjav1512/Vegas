# V4DoubleBoardOmaha · Double Board Omaha showdown

**When:** DBO showdown.

**References:** `reference/V4DoubleBoardOmahaDesktop.png` (1440x900), `reference/V4DoubleBoardOmahaDesktop@2x.png`, `reference/V4DoubleBoardOmahaPhone.png` (390x844), `reference/V4DoubleBoardOmahaPhone@2x.png`

## Behaviour and states

- Two boards with each board's winner; pot 'POT · 180 PER BOARD'. Your hand per board; cards that played on board 2 lifted.
- The console's result line ends 'Each board uses its own best two of your four hole cards.' (watchers: 'of each player's four hole cards'): a player thought the hole cards split 2/2 between the boards (pilot feedback, 2026-12-21). Not in the reference frames.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `V4DoubleBoardOmahaDesktop`

_Double Board Omaha showdown · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| seat | Maya, 356, shows A♥, 6♥, T♣, T♦ | 779 | 75 | 128 | 132 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, folded | 1185 | 290 | 128 | 98 |
| board | Board 1 | 524 | 340 | 392 | 100 |
| board | Board 2 | 524 | 452 | 392 | 100 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 653 | 338 | 112 |
| button:secondary | Sit out next hand | 957 | 735 | 336 | 52 |

## Phone · 390x844 · `V4DoubleBoardOmahaPhone`

_Double Board Omaha showdown · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, shows A♥, 6♥, T♣, T♦ | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, folded | 300 | 182 | 80 | 72 |
| notice:status | POT · 180 PER BOARD 360 | 116 | 242 | 157 | 48 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | B1 | 70 | 348 | 285 | 60 |
| board | B2 | 70 | 412 | 285 | 60 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 505 | 234 | 76 |
| button:secondary | Sit out next hand | 25 | 741 | 342 | 52 |
