# H7BombPot · Bomb pot (double board)

**When:** Bomb pot hand starts.

**References:** `reference/H7BombPotDesktop.png` (1440x900), `reference/H7BombPotDesktop@2x.png`, `reference/H7BombPotPhone.png` (390x844), `reference/H7BombPotPhone@2x.png`

## Behaviour and states

- Header pill 'Bomb pot · double board'. Everyone antes; no preflop betting; two flops; each board wins half.
- Console made-hand labels per board; pre-actions as usual.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `H7BombPotDesktop`

_Bomb pot, double board · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| seat | Priya, 96, in hand | 533 | 81 | 128 | 98 |
| seat | Maya, 356, in hand | 779 | 81 | 128 | 98 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, in hand | 1009 | 155 | 128 | 98 |
| seat | Theo, 530, in hand | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| board | Board 1 | 524 | 340 | 392 | 100 |
| board | Board 2 | 524 | 452 | 392 | 100 |
| seat | Nina, 188, acting, 22 seconds left | 30 | 468 | 128 | 121 |
| seat | Ollie, 150, in hand | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 655 | 218 | 146 |
| group | Pre-actions | 957 | 655 | 336 | 120 |
| toggle:off | Check / Fold F | 957 | 655 | 107 | 120 |
| toggle:on | Check K | 1072 | 655 | 107 | 120 |
| toggle:off | Call any C | 1186 | 655 | 107 | 120 |

## Phone · 390x844 · `H7BombPotPhone`

_Bomb pot, double board · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, in hand | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, in hand | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, in hand | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, in hand | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, in hand | 300 | 182 | 80 | 72 |
| notice:status | BOMB POT 80 | 157 | 216 | 76 | 48 |
| seat-plate | Nina, 188, acting, 22 seconds left | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, in hand | 300 | 274 | 80 | 72 |
| board | B1 | 70 | 348 | 285 | 60 |
| board | B2 | 70 | 412 | 285 | 60 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 505 | 134 | 90 |
| group | Pre-actions | 21 | 755 | 350 | 56 |
| toggle:off | Check / Fold | 21 | 755 | 111 | 56 |
| toggle:on | Check | 140 | 755 | 111 | 56 |
| toggle:off | Call any | 260 | 755 | 111 | 56 |
