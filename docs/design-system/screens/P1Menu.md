# P1Menu · Menu

**When:** Header menu button.

**References:** `reference/P1MenuDesktop.png` (1440x900), `reference/P1MenuDesktop@2x.png`, `reference/P1MenuPhone.png` (390x844), `reference/P1MenuPhone@2x.png`

## Behaviour and states

- Items: Game settings, Players (request tag), [phone: Ledger, Hand log], Add chips, Sit out next hand (switch), Stand up, Copy invite link, Verify shuffle (disabled; sub 'When the session ends' where the server deals with the verifiable shuffle, `FAIRNESS=on`, at any moment of the session; otherwise 'Coming later'), Pause game, End session (danger).

## New functionality

- Verify shuffle: NEW (ships with shuffle verification, not built yet).

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `P1MenuDesktop`

_Menu · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| panel:menu | Menu | 1136 | 62 | 284 | 509 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Maya, 356, acting, 18 seconds left | 779 | 81 | 128 | 121 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| switch:off |  | 1355 | 281 | 44 | 26 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 490 | 356 | 460 | 118 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 655 | 218 | 146 |
| group | Pre-actions | 957 | 655 | 336 | 120 |
| toggle:on | Check/Fold F | 957 | 655 | 107 | 120 |
| toggle:off | Check K | 1072 | 655 | 107 | 120 |
| toggle:off | Call any C | 1186 | 655 | 107 | 120 |

## Phone · 390x844 · `P1MenuPhone`

_Menu · phone_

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
| panel:menu | Menu | 0 | 196 | 390 | 648 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 503 | 134 | 90 |
| switch:off |  | 322 | 516 | 44 | 26 |
| group | Pre-actions | 21 | 755 | 350 | 56 |
| toggle:on | Check/Fold | 21 | 755 | 111 | 56 |
| toggle:off | Check | 140 | 755 | 111 | 56 |
| toggle:off | Call any | 260 | 755 | 111 | 56 |
