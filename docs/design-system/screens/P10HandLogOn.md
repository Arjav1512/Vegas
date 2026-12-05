# P10HandLogOn · Hand log, live log on

**When:** Host turned the live log on.

**References:** `reference/P10HandLogOnDesktop.png` (1920x1080), `reference/P10HandLogOnDesktop@2x.png`, `reference/P10HandLogOnPhone.png` (390x844), `reference/P10HandLogOnPhone@2x.png`

## Behaviour and states

- Banner 'The live log is on: everyone at this table can read it.' Live hand with streets and LIVE marker; finished hands below.
- Desktop shown at 1920x1080: panel docked right (360), stage re-fit left. Action banner on the table.

## New functionality

- Docked panel: NEW. Action banner: NEW. Download all hands: DEFERRED.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Wide desktop · 1920x1080 · `P10HandLogOnDesktop`

_Hand log, live log on · wide desktop 1920, docked_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1920 | 60 |
| icon-button | Ledger | 1616 | 8 | 44 | 44 |
| icon-button | Hand log | 1676 | 8 | 44 | 44 |
| icon-button | Reactions | 1736 | 8 | 44 | 44 |
| icon-button | Chat | 1796 | 8 | 44 | 44 |
| icon-button | Menu | 1856 | 8 | 44 | 44 |
| panel:complementary | Hand log | 1560 | 60 | 360 | 1020 |
| icon-button | Undock | 1868 | 70 | 44 | 44 |
| notice:note | The live log is on: everyone at this table can read it. | 1581 | 124 | 319 | 62 |
| notice:status | LE Leo checks now | 88 | 162 | 165 | 40 |
| seat | Priya, 96, folded | 593 | 171 | 128 | 98 |
| seat | Maya, 356, acting, 18 seconds left | 839 | 171 | 128 | 121 |
| seat | Sam, 240, away | 363 | 245 | 128 | 98 |
| seat | Raj, 702, folded | 1069 | 245 | 128 | 98 |
| seat | Theo, 530, folded | 187 | 380 | 128 | 98 |
| seat | Leo, 265, in hand | 1245 | 380 | 128 | 98 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 550 | 446 | 460 | 118 |
| seat | Nina, 188, folded | 90 | 558 | 128 | 98 |
| seat | Ollie, 150, folded | 1342 | 558 | 128 | 98 |
| console |  | 180 | 718 | 1200 | 248 |
| hand | Your cards | 209 | 745 | 218 | 146 |
| group | Pre-actions | 1017 | 745 | 336 | 120 |
| toggle:on | Check / Fold F | 1017 | 745 | 107 | 120 |
| toggle:off | Check K | 1132 | 745 | 107 | 120 |
| toggle:off | Call any C | 1246 | 745 | 107 | 120 |
| button:secondary | Download all hands | 1581 | 1021 | 319 | 44 |

## Phone · 390x844 · `P10HandLogOnPhone`

_Hand log, live log on · phone_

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
| notice:note | The live log is on: everyone at this table can read it. | 16 | 265 | 358 | 62 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 503 | 134 | 90 |
| group | Pre-actions | 21 | 755 | 350 | 56 |
| toggle:on | Check / Fold | 21 | 755 | 111 | 56 |
| toggle:off | Check | 140 | 755 | 111 | 56 |
| toggle:off | Call any | 260 | 755 | 111 | 56 |
