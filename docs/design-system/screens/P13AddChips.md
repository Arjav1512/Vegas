# P13AddChips · Add chips

**When:** Menu → Add chips.

**References:** `reference/P13AddChipsDesktop.png` (1440x900), `reference/P13AddChipsDesktop@2x.png`, `reference/P13AddChipsPhone.png` (390x844), `reference/P13AddChipsPhone@2x.png`

## Behaviour and states

- Amount with +100/+200/+500, new stack preview, added before the next hand; host needs no approval (others: host/co-host approves if 'Approve added chips' is on).

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `P13AddChipsDesktop`

_Add chips · desktop_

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
| panel:dialog | Add chips | 510 | 250 | 420 | 429 |
| icon-button | Close | 873 | 271 | 44 | 44 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 490 | 356 | 460 | 118 |
| field | 200 | 535 | 384 | 370 | 56 |
| button:secondary | +100 | 535 | 448 | 119 | 40 |
| button:secondary | +200 | 660 | 448 | 119 | 40 |
| button:secondary | +500 | 786 | 448 | 119 | 40 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| button:ghost | Cancel | 716 | 618 | 84 | 44 |
| button:primary | Add 200 | 808 | 618 | 97 | 44 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 655 | 218 | 146 |
| group | Pre-actions | 957 | 655 | 336 | 120 |
| toggle:on | Check / Fold F | 957 | 655 | 107 | 120 |
| toggle:off | Check K | 1072 | 655 | 107 | 120 |
| toggle:off | Call any C | 1186 | 655 | 107 | 120 |

## Phone · 390x844 · `P13AddChipsPhone`

_Add chips · phone_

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
| board | Board | 33 | 356 | 324 | 86 |
| panel:dialog | Add chips | 0 | 390 | 390 | 454 |
| icon-button | Close | 340 | 413 | 44 | 44 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 503 | 134 | 90 |
| field | 200 | 20 | 526 | 350 | 56 |
| button:secondary | +100 | 20 | 590 | 113 | 40 |
| button:secondary | +200 | 139 | 590 | 113 | 40 |
| button:secondary | +500 | 257 | 590 | 113 | 40 |
| group | Pre-actions | 21 | 755 | 350 | 56 |
| toggle:on | Check / Fold | 21 | 755 | 111 | 56 |
| toggle:off | Check | 140 | 755 | 111 | 56 |
| toggle:off | Call any | 260 | 755 | 111 | 56 |
| button:secondary | Cancel | 20 | 764 | 171 | 52 |
| button:primary | Add 200 | 199 | 764 | 171 | 52 |
