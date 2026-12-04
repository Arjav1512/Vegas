# P3SettingsPlayers · Game settings · Players tab

**When:** Host.

**References:** `reference/P3SettingsPlayersDesktop.png` (1440x900), `reference/P3SettingsPlayersDesktop@2x.png`, `reference/P3SettingsPlayersPhone.png` (390x844), `reference/P3SettingsPlayersPhone@2x.png`

## Behaviour and states

- Seats: auto-approve, minimum buy-in (no maximum), table size, allow / approve added chips. Timeouts: fixed rule '2 in a row' (locked). Co-hosts. Chat and log: who can chat; Live hand log switch (host setting, off by default).

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `P3SettingsPlayersDesktop`

_Game settings, Players tab · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| panel:dialog | Game settings | 1000 | 0 | 440 | 900 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| icon-button | Close | 1384 | 14 | 44 | 44 |
| segmented/radio | [Players] of 3 | 1025 | 72 | 391 | 44 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Maya, 356, acting, 18 seconds left | 779 | 81 | 128 | 121 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| switch:off |  | 1372 | 169 | 44 | 26 |
| field | 100 | 1339 | 225 | 66 | 19 |
| field | 9 | 1331 | 278 | 36 | 19 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| switch:on |  | 1372 | 327 | 44 | 26 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 490 | 356 | 460 | 118 |
| switch:on |  | 1372 | 379 | 44 | 26 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| button:ghost | Remove | 1336 | 566 | 80 | 36 |
| button:ghost | Add co-host | 1025 | 610 | 116 | 44 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 655 | 218 | 146 |
| group | Pre-actions | 957 | 655 | 336 | 120 |
| toggle:on | Check / Fold F | 957 | 655 | 107 | 120 |
| toggle:off | Check K | 1072 | 655 | 107 | 120 |
| toggle:off | Call any C | 1186 | 655 | 107 | 120 |
| segmented/radio | [Everyone] of 2 | 1265 | 706 | 151 | 36 |
| switch:off |  | 1372 | 771 | 44 | 26 |
| button:ghost | Discard | 1137 | 839 | 89 | 44 |
| button:primary | Update on next hand | 1234 | 839 | 182 | 44 |

## Phone · 390x844 · `P3SettingsPlayersPhone`

_Game settings, Players tab · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| panel:dialog | Game settings | 0 | 44 | 390 | 800 |
| icon-button | Close | 340 | 61 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, acting, 18 seconds left | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| segmented/radio | [Players] of 3 | 16 | 109 | 358 | 44 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, in hand | 300 | 182 | 80 | 72 |
| switch:off |  | 330 | 202 | 44 | 26 |
| field | 100 | 297 | 258 | 66 | 19 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| field | 9 | 289 | 311 | 36 | 19 |
| board | Board | 33 | 356 | 324 | 86 |
| switch:on |  | 330 | 360 | 44 | 26 |
| switch:on |  | 330 | 412 | 44 | 26 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 503 | 134 | 90 |
| button:ghost | Remove | 294 | 599 | 80 | 36 |
| button:ghost | Add co-host | 16 | 643 | 116 | 44 |
| segmented/radio | [Everyone] of 2 | 223 | 739 | 151 | 36 |
| group | Pre-actions | 21 | 755 | 350 | 56 |
| toggle:on | Check / Fold | 21 | 755 | 111 | 56 |
| toggle:off | Check | 140 | 755 | 111 | 56 |
| toggle:off | Call any | 260 | 755 | 111 | 56 |
| button:secondary | Discard | 16 | 771 | 128 | 52 |
| button:primary | Update on next hand | 152 | 771 | 222 | 52 |
| switch:off |  | 330 | 804 | 44 | 26 |
