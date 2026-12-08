# P10HandLogOff · Hand log, live log off

**When:** Default state (host setting off).

**References:** `reference/P10HandLogOffDesktop.png` (1440x900), `reference/P10HandLogOffDesktop@2x.png`, `reference/P10HandLogOffPhone.png` (390x844), `reference/P10HandLogOffPhone@2x.png`

## Behaviour and states

- Empty state 'The host has turned off the live log' (+ host-only 'Turn on in settings'). Body 'Finished hands stay listed below.' Finished hands listed, with no verification note: shuffle verification isn't built (owner, 2026-12-09).
- Desktop 1440: float panel (acting seat stays visible).

## New functionality

- Download hands: DEFERRED.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `P10HandLogOffDesktop`

_Hand log, live log off (host setting default) · desktop 1440, overlay_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| panel:complementary | Hand log | 1020 | 72 | 400 | 548 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Maya, 356, acting, 18 seconds left | 779 | 81 | 128 | 121 |
| icon-button | Close | 1367 | 83 | 44 | 44 |
| notice:status | The host has turned off the live log Finished hands stay listed below. | 1037 | 137 | 366 | 223 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| button:secondary | Turn on in settings | 1125 | 295 | 190 | 40 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 490 | 356 | 460 | 118 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| button:secondary | Download hands | 1037 | 562 | 366 | 44 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 655 | 218 | 146 |
| group | Pre-actions | 957 | 655 | 336 | 120 |
| toggle:on | Check/Fold F | 957 | 655 | 107 | 120 |
| toggle:off | Check K | 1072 | 655 | 107 | 120 |
| toggle:off | Call any C | 1186 | 655 | 107 | 120 |

## Phone · 390x844 · `P10HandLogOffPhone`

_Hand log, live log off · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, acting, 18 seconds left | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, in hand | 300 | 182 | 80 | 72 |
| panel:dialog | Hand log | 0 | 200 | 390 | 644 |
| icon-button | Close | 340 | 217 | 44 | 44 |
| notice:status | The host has turned off the live log Finished hands stay listed below. | 16 | 265 | 358 | 223 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| button:secondary | Turn on in settings | 100 | 423 | 190 | 40 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 503 | 134 | 90 |
| group | Pre-actions | 21 | 755 | 350 | 56 |
| toggle:on | Check/Fold | 21 | 755 | 111 | 56 |
| toggle:off | Check | 140 | 755 | 111 | 56 |
| toggle:off | Call any | 260 | 755 | 111 | 56 |
