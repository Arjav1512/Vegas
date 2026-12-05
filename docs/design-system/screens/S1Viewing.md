# S1Viewing · Viewing before sitting

**When:** Opening an invite link before taking a seat. Public information only: no hole cards anywhere.

**References:** `reference/S1ViewingDesktop.png` (1440x900), `reference/S1ViewingDesktop@2x.png`, `reference/S1ViewingPhone.png` (390x844), `reference/S1ViewingPhone@2x.png`

## Behaviour and states

- Header extra: 'Watching' pill.
- Open seats render as empty seat buttons (dashed + accent plus); tap opens S2.
- Console: dashed Seat 1 + 'You're watching' + 'Sit in seat 1' (primary 56) + guest line with 'Sign in' link (NEW, DEFERRED: accounts later).

## New functionality

- Watchers can read chat but not write (P11d).

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `S1ViewingDesktop`

_Viewing before sitting · desktop_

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
| seat | Seat 4, open. Sit here | 303 | 155 | 128 | 98 |
| seat | Seat 7, open. Sit here | 1009 | 155 | 128 | 98 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 490 | 356 | 460 | 118 |
| seat | Nina, 188, in hand | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| button:primary | Sit in seat 1 | 957 | 657 | 336 | 56 |

## Phone · 390x844 · `S1ViewingPhone`

_Viewing before sitting · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Seat 4, open. Sit here | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, in hand | 202 | 90 | 80 | 72 |
| seat-plate | Seat 7, open. Sit here | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, in hand | 300 | 182 | 80 | 72 |
| seat-plate | Nina, 188, in hand | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| console |  | 8 | 490 | 374 | 330 |
| button:primary | Sit in seat 1 | 25 | 687 | 342 | 56 |
