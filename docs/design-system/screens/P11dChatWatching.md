# P11dChatWatching · Chat, read-only for watchers

**When:** Watcher opens chat.

**References:** `reference/P11dChatWatchingDesktop.png` (1440x900), `reference/P11dChatWatchingDesktop@2x.png`, `reference/P11dChatWatchingPhone.png` (390x844), `reference/P11dChatWatchingPhone@2x.png`

## Behaviour and states

- Messages readable; composer replaced by 'Take a seat to chat' + 'Take a seat' (opens seat selection).

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `P11dChatWatchingDesktop`

_Chat, read-only for watchers · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| panel:complementary | Chat | 1020 | 72 | 400 | 548 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Maya, 356, acting, 18 seconds left | 779 | 81 | 128 | 121 |
| icon-button | Close | 1367 | 83 | 44 | 44 |
| seat | Seat 4, open. Sit here | 303 | 155 | 128 | 98 |
| seat | Seat 7, open. Sit here | 1009 | 155 | 128 | 98 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 490 | 356 | 460 | 118 |
| seat | Nina, 188, in hand | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| button:secondary | Take a seat | 1288 | 562 | 115 | 44 |
| console |  | 120 | 628 | 1200 | 248 |
| button:primary | Sit in seat 1 | 957 | 657 | 336 | 56 |

## Phone · 390x844 · `P11dChatWatchingPhone`

_Chat, read-only for watchers · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Seat 4, open. Sit here | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, acting, 18 seconds left | 202 | 90 | 80 | 72 |
| seat-plate | Seat 7, open. Sit here | 300 | 90 | 80 | 72 |
| panel:dialog | Chat | 0 | 120 | 390 | 724 |
| icon-button | Close | 340 | 137 | 44 | 44 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, in hand | 300 | 182 | 80 | 72 |
| seat-plate | Nina, 188, in hand | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| console |  | 8 | 490 | 374 | 330 |
| button:secondary | Take a seat | 259 | 771 | 115 | 52 |
