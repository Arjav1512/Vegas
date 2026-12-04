# P5Players · Players management

**When:** Menu → Players (host).

**References:** `reference/P5PlayersDesktop.png` (1440x900), `reference/P5PlayersDesktop@2x.png`, `reference/P5PlayersPhone.png` (390x844), `reference/P5PlayersPhone@2x.png`

## Behaviour and states

- Request card with Deny/Approve; roster with tags and stacks; row menu: Edit stack, Make co-host, Mark away (NEW), Mute in chat, Remove from table (danger).

## New functionality

- Mark away: NEW.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `P5PlayersDesktop`

_Players management · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| panel:dialog | Players | 1000 | 0 | 440 | 900 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| icon-button | Close | 1384 | 14 | 44 | 44 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Maya, 356, acting, 18 seconds left | 779 | 81 | 128 | 121 |
| button:secondary | Deny | 1242 | 107 | 63 | 36 |
| button:primary | Approve | 1317 | 107 | 86 | 36 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| icon-button | Actions for Maya | 1372 | 254 | 44 | 44 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| icon-button | Actions for Raj | 1372 | 306 | 44 | 44 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 490 | 356 | 460 | 118 |
| icon-button | Actions for Theo | 1372 | 358 | 44 | 44 |
| icon-button | Actions for Leo | 1372 | 410 | 44 | 44 |
| panel:menu | Actions for Leo | 1210 | 452 | 230 | 243 |
| icon-button | Actions for Nina | 1372 | 462 | 44 | 44 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| icon-button | Actions for Sam | 1372 | 514 | 44 | 44 |
| icon-button | Actions for Priya | 1372 | 566 | 44 | 44 |
| icon-button | Actions for Ollie | 1372 | 618 | 44 | 44 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 655 | 218 | 146 |
| group | Pre-actions | 957 | 655 | 336 | 120 |
| toggle:on | Check / Fold F | 957 | 655 | 107 | 120 |
| toggle:off | Check K | 1072 | 655 | 107 | 120 |
| toggle:off | Call any C | 1186 | 655 | 107 | 120 |

## Phone · 390x844 · `P5PlayersPhone`

_Players management · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| panel:dialog | Players | 0 | 44 | 390 | 800 |
| icon-button | Close | 340 | 61 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, acting, 18 seconds left | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| button:secondary | Deny | 200 | 144 | 63 | 36 |
| button:primary | Approve | 275 | 144 | 86 | 36 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, in hand | 300 | 182 | 80 | 72 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| icon-button | Actions for Maya | 330 | 291 | 44 | 44 |
| icon-button | Actions for Raj | 330 | 343 | 44 | 44 |
| board | Board | 33 | 356 | 324 | 86 |
| icon-button | Actions for Theo | 330 | 395 | 44 | 44 |
| icon-button | Actions for Leo | 330 | 447 | 44 | 44 |
| panel:menu | Actions for Leo | 160 | 489 | 230 | 243 |
| console |  | 8 | 490 | 374 | 330 |
| icon-button | Actions for Nina | 330 | 499 | 44 | 44 |
| hand | Your cards | 21 | 503 | 134 | 90 |
| icon-button | Actions for Sam | 330 | 551 | 44 | 44 |
| icon-button | Actions for Priya | 330 | 603 | 44 | 44 |
| icon-button | Actions for Ollie | 330 | 655 | 44 | 44 |
| group | Pre-actions | 21 | 755 | 350 | 56 |
| toggle:on | Check / Fold | 21 | 755 | 111 | 56 |
| toggle:off | Check | 140 | 755 | 111 | 56 |
| toggle:off | Call any | 260 | 755 | 111 | 56 |
