# P6EditStack · Edit stack

**When:** Players → row menu → Edit stack.

**References:** `reference/P6EditStackDesktop.png` (1440x900), `reference/P6EditStackDesktop@2x.png`, `reference/P6EditStackPhone.png` (390x844), `reference/P6EditStackPhone@2x.png`

## Behaviour and states

- Current → new stack with delta pill; reason required: chips (NEW) + note (already built); logged with the host's name; applies before the next hand.

## New functionality

- Reason chips: NEW.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `P6EditStackDesktop`

_Edit stack · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Maya, 356, acting, 18 seconds left | 779 | 81 | 128 | 121 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| panel:dialog | Edit stack | 490 | 200 | 460 | 487 |
| icon-button | Close | 893 | 221 | 44 | 44 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 490 | 356 | 460 | 118 |
| field | 300 | 515 | 360 | 347 | 56 |
| toggle:on | Correction | 515 | 455 | 90 | 32 |
| toggle:off | Missed payout | 611 | 455 | 115 | 32 |
| toggle:off | Prize | 731 | 455 | 57 | 32 |
| toggle:off | Other | 794 | 455 | 61 | 32 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| field | Pot pushed to the wrong seat on hand #46 | 515 | 497 | 410 | 44 |
| button:ghost | Cancel | 725 | 626 | 84 | 44 |
| button:primary | Save · +35 | 817 | 626 | 108 | 44 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 655 | 218 | 146 |
| group | Pre-actions | 957 | 655 | 336 | 120 |
| toggle:on | Check / Fold F | 957 | 655 | 107 | 120 |
| toggle:off | Check K | 1072 | 655 | 107 | 120 |
| toggle:off | Call any C | 1186 | 655 | 107 | 120 |

## Phone · 390x844 · `P6EditStackPhone`

_Edit stack · phone_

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
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| panel:dialog | Edit stack | 0 | 300 | 390 | 544 |
| icon-button | Close | 340 | 323 | 44 | 44 |
| board | Board | 33 | 356 | 324 | 86 |
| field | 300 | 20 | 462 | 287 | 56 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 503 | 134 | 90 |
| toggle:on | Correction | 20 | 557 | 90 | 32 |
| toggle:off | Missed payout | 116 | 557 | 115 | 32 |
| toggle:off | Prize | 236 | 557 | 57 | 32 |
| toggle:off | Other | 299 | 557 | 61 | 32 |
| field | Pot pushed to the wrong seat on hand #46 | 20 | 599 | 350 | 44 |
| group | Pre-actions | 21 | 755 | 350 | 56 |
| toggle:on | Check / Fold | 21 | 755 | 111 | 56 |
| toggle:off | Check | 140 | 755 | 111 | 56 |
| toggle:off | Call any | 260 | 755 | 111 | 56 |
| button:secondary | Cancel | 20 | 764 | 171 | 52 |
| button:primary | Save · +35 | 199 | 764 | 171 | 52 |
