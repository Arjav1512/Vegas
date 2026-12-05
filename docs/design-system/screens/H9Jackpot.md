# H9Jackpot · Bad beat jackpot

**When:** Qualifying bad beat (quads or better loses).

**References:** `reference/H9JackpotDesktop.png` (1440x900), `reference/H9JackpotDesktop@2x.png`, `reference/H9JackpotPhone.png` (390x844), `reference/H9JackpotPhone@2x.png`

## Behaviour and states

- Gold alertdialog over a scrim: 1,200; Theo (losing hand) 600 / 50%, Maya (winner) 300 / 25%, Table share 300 = 6 players x 50 / 25%. Continue with 0:08 countdown.
- Header jackpot pill resets to 0.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `H9JackpotDesktop`

_Bad beat jackpot · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| seat | Maya, 356, shows Q♥, K♥ | 779 | 75 | 128 | 132 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| panel:alertdialog | Bad beat jackpot, 1,200 | 460 | 130 | 520 | 459 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| notice:status | MAYA WINS 380 Straight flush | 669 | 252 | 102 | 77 |
| seat | Theo, 530, shows 4♣, 4♥ | 127 | 284 | 128 | 132 |
| seat | Leo, 265, folded | 1185 | 290 | 128 | 98 |
| board | Board: 9♥ T♥ J♥ 4♠ 4♦ | 490 | 356 | 460 | 118 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| button:secondary | Continue · 0:08 | 489 | 508 | 462 | 52 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 655 | 218 | 146 |

## Phone · 390x844 · `H9JackpotPhone`

_Bad beat jackpot · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, shows Q♥, K♥ | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| panel:alertdialog | Bad beat jackpot, 1,200 | 16 | 132 | 358 | 397 |
| seat-plate | Theo, 530, shows 4♣, 4♥ | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, folded | 300 | 182 | 80 | 72 |
| notice:status | MAYA WINS 380 Straight flush | 150 | 229 | 89 | 66 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| button:secondary | Continue · 0:08 | 37 | 456 | 316 | 52 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 505 | 134 | 90 |
