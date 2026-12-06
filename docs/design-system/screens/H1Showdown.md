# H1Showdown · Showdown and winner

**When:** Hand reaches showdown.

**References:** `reference/H1ShowdownDesktop.png` (1440x900), `reference/H1ShowdownDesktop@2x.png`, `reference/H1ShowdownPhone.png` (390x844), `reference/H1ShowdownPhone@2x.png`

## Behaviour and states

- Result on felt: 'MAYA WINS 240 · Flush, ace high'. Winning board cards lift with accent outline; unused dim to .32.
- Winner seat: cards over the avatar, used cards lifted, '+240' pill; chips animate pot → winner.
- Console: your cards and made hand; result line; Next hand countdown; Sit out next hand.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `H1ShowdownDesktop`

_Showdown and winner · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| seat | Maya, 356, shows A♥, 6♥ | 779 | 75 | 128 | 132 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| notice:status | MAYA WINS 240 Flush, ace high | 664 | 252 | 111 | 77 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, folded | 1185 | 290 | 128 | 98 |
| board | Board: K♥ 9♠ 4♦ 7♥ 2♥ | 490 | 356 | 460 | 118 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 655 | 218 | 146 |
| button:secondary | Sit out next hand | 957 | 735 | 336 | 52 |

## Phone · 390x844 · `H1ShowdownPhone`

_Showdown and winner · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, shows A♥, 6♥ | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, folded | 300 | 182 | 80 | 72 |
| notice:status | MAYA WINS 240 Flush, ace high | 146 | 229 | 97 | 66 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 505 | 134 | 90 |
| button:secondary | Sit out next hand | 25 | 741 | 342 | 52 |

## Refinements (owner-approved 2026-12-06)

- The next-hand countdown uses the one style every after-hand screen uses (H5, phone): "NEXT HAND" left, the time right (`num-l`) on one row, under the buttons (Taste finding 8).
