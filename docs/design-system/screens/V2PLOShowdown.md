# V2PLOShowdown · PLO showdown

**When:** Omaha showdown.

**References:** `reference/V2PLOShowdownDesktop.png` (1440x900), `reference/V2PLOShowdownDesktop@2x.png`, `reference/V2PLOShowdownPhone.png` (390x844), `reference/V2PLOShowdownPhone@2x.png`

## Behaviour and states

- Winner's 4 cards at the seat; the two that played lifted. Copy notes exactly two hole cards play.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `V2PLOShowdownDesktop`

_PLO showdown · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| seat | Maya, 356, shows K♠, K♦, Q♣, J♣ | 779 | 75 | 128 | 132 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| notice:status | MAYA WINS 240 Three kings | 677 | 252 | 86 | 77 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, folded | 1185 | 290 | 128 | 98 |
| board | Board: K♥ 9♠ 4♦ 7♥ 2♣ | 490 | 356 | 460 | 118 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 653 | 338 | 112 |
| button:secondary | Sit out next hand | 957 | 735 | 336 | 52 |

## Phone · 390x844 · `V2PLOShowdownPhone`

_PLO showdown · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, shows K♠, K♦, Q♣, J♣ | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, folded | 300 | 182 | 80 | 72 |
| notice:status | MAYA WINS 240 Three kings | 154 | 229 | 83 | 66 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 505 | 234 | 76 |
| button:secondary | Sit out next hand | 25 | 741 | 342 | 52 |
