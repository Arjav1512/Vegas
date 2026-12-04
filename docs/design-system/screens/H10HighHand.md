# H10HighHand · High hand

**When:** New best hand of the session.

**References:** `reference/H10HighHandDesktop.png` (1440x900), `reference/H10HighHandDesktop@2x.png`, `reference/H10HighHandPhone.png` (390x844), `reference/H10HighHandPhone@2x.png`

## Behaviour and states

- Header pill 'High hand: Theo · Four nines' (gold); notice card (desktop top-right slot; phone above the console bottom): 'Stays until beaten or the session ends.' Recognition only, no chips.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `H10HighHandDesktop`

_High hand · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| notice:status | NEW HIGH HAND Theo · Four nines Best hand of the session. Stays up unt | 1146 | 72 | 274 | 137 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Maya, 356, folded | 779 | 81 | 128 | 98 |
| icon-button | Dismiss | 1367 | 81 | 44 | 44 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| notice:status | THEO WINS 180 Four nines | 679 | 252 | 81 | 77 |
| seat | Theo, 530, shows 9♠, A♣ | 127 | 284 | 128 | 132 |
| seat | Leo, 265, folded | 1185 | 290 | 128 | 98 |
| board | Board: 9♣ 9♦ K♠ 2♥ 9♥ | 490 | 356 | 460 | 118 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 655 | 218 | 146 |
| button:secondary | Sit out next hand | 957 | 735 | 336 | 52 |

## Phone · 390x844 · `H10HighHandPhone`

_High hand · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, folded | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, shows 9♠, A♣ | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, folded | 300 | 182 | 80 | 72 |
| notice:status | THEO WINS 180 Four nines | 154 | 229 | 81 | 66 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 505 | 134 | 90 |
| notice:status | NEW HIGH HAND Theo · Four nines Stays until beaten or the session ends | 16 | 714 | 358 | 117 |
| icon-button | Dismiss | 321 | 723 | 44 | 44 |
