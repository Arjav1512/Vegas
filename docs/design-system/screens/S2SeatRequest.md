# S2SeatRequest · Seat request

**When:** Tap an open seat while watching.

**References:** `reference/S2SeatRequestDesktop.png` (1440x900), `reference/S2SeatRequestDesktop@2x.png`, `reference/S2SeatRequestPhone.png` (390x844), `reference/S2SeatRequestPhone@2x.png`

## Behaviour and states

- Desktop popover anchored to the seat (arrow on its left edge), phone sheet at top 396 over a scrim.
- Buy-in: open numeric field, presets Min 100 / 200 / 500, 'Min 100 · no maximum'. No maximum buy-in.
- Request seat → seat shows 'pending' for everyone; host gets S3.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `S2SeatRequestDesktop`

_Seat request popover · desktop_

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
| panel:dialog | Sit in seat 4 | 432 | 120 | 340 | 384 |
| icon-button | Close | 717 | 131 | 44 | 44 |
| seat | Seat 4, open. Sit here | 303 | 155 | 128 | 98 |
| seat | Seat 7, open. Sit here | 1009 | 155 | 128 | 98 |
| field | Kabir | 453 | 204 | 298 | 44 |
| field | 200 | 453 | 289 | 298 | 52 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| button:secondary | Min 100 | 453 | 349 | 95 | 40 |
| button:secondary | 200 | 554 | 349 | 95 | 40 |
| button:secondary | 500 | 656 | 349 | 95 | 40 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 490 | 356 | 460 | 118 |
| button:ghost | Cancel | 530 | 439 | 84 | 44 |
| button:primary | Request seat | 622 | 439 | 129 | 44 |
| seat | Nina, 188, in hand | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| button:primary | Sit in seat 1 | 957 | 657 | 336 | 56 |

## Phone · 390x844 · `S2SeatRequestPhone`

_Seat request sheet · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Seat 4, open. Sit here | 10 | 90 | 80 | 72 |
| seat-plate | Seat 4, open. Sit here | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, in hand | 202 | 90 | 80 | 72 |
| seat-plate | Seat 7, open. Sit here | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, in hand | 300 | 182 | 80 | 72 |
| seat-plate | Nina, 188, in hand | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| panel:dialog | Sit in seat 4 Your name Buy-in Min 100 · no maximum Min 100 200 500 Maya | 0 | 396 | 390 | 448 |
| icon-button | Close | 338 | 416 | 44 | 44 |
| field | Kabir | 20 | 489 | 350 | 44 |
| field | 200 | 20 | 574 | 350 | 52 |
| button:secondary | Min 100 | 20 | 634 | 113 | 40 |
| button:secondary | 200 | 139 | 634 | 113 | 40 |
| button:secondary | 500 | 257 | 634 | 113 | 40 |
| button:primary | Request seat | 20 | 724 | 350 | 52 |
