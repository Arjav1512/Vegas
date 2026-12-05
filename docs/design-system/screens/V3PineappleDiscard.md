# V3PineappleDiscard · Pineapple discard

**When:** After preflop betting, before the flop.

**References:** `reference/V3PineappleDiscardDesktop.png` (1440x900), `reference/V3PineappleDiscardDesktop@2x.png`, `reference/V3PineappleDiscardPhone.png` (390x844), `reference/V3PineappleDiscardPhone@2x.png`

## Behaviour and states

- 3 hole cards; tap or keys 1-3 marks one with the '✕ Discard' badge; 'Discard 7♣' (key D) in the action footprint.
- Uses the table's action timer. If time runs out, your third card is discarded. Seats show 'Choosing' / 'Done' and 3 backs until they discard.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `V3PineappleDiscardDesktop`

_Pineapple discard · desktop_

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
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| seat | Theo, 530, in hand | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| board | Board: no cards yet | 490 | 356 | 460 | 118 |
| seat | Nina, 188, in hand | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, in hand | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| button:primary | Discard 7♣ D | 957 | 655 | 336 | 120 |
| group | Pick a card to discard | 149 | 669 | 332 | 146 |
| toggle:off | A♠ | 149 | 669 | 104 | 146 |
| toggle:off | Q♠ | 263 | 669 | 104 | 146 |
| toggle:on | 7♣, marked to discard | 377 | 669 | 104 | 146 |

## Phone · 390x844 · `V3PineappleDiscardPhone`

_Pineapple discard · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, in hand | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, in hand | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, in hand | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, in hand | 300 | 182 | 80 | 72 |
| seat-plate | Nina, 188, in hand | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, in hand | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| console |  | 8 | 490 | 374 | 330 |
| group | Pick a card to discard | 21 | 531 | 208 | 90 |
| toggle:off | A♠ | 21 | 531 | 64 | 90 |
| toggle:off | Q♠ | 93 | 531 | 64 | 90 |
| toggle:on | 7♣, marked to discard | 165 | 531 | 64 | 90 |
| button:primary | Discard 7 ♣ | 21 | 755 | 350 | 56 |
