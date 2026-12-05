# S5WaitingGuest · Waiting room, guest

**When:** Seated guest before start.

**References:** `reference/S5WaitingGuestDesktop.png` (1440x900), `reference/S5WaitingGuestDesktop@2x.png`, `reference/S5WaitingGuestPhone.png` (390x844), `reference/S5WaitingGuestPhone@2x.png`

## Behaviour and states

- 'Waiting for Maya to start', invite link, Change buy-in, Stand up.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `S5WaitingGuestDesktop`

_Waiting room, guest · desktop_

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
| button:secondary | Change buy-in | 957 | 655 | 336 | 52 |
| button:ghost | Stand up | 957 | 717 | 336 | 52 |
| button:secondary | Copy | 806 | 730 | 95 | 44 |

## Phone · 390x844 · `S5WaitingGuestPhone`

_Waiting room, guest · phone_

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
| button:secondary | Change buy-in | 25 | 711 | 167 | 48 |
| button:ghost | Stand up | 200 | 711 | 167 | 48 |
