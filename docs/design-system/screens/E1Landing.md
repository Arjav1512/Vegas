# E1Landing · Landing

**When:** vegas root URL.

**References:** `reference/E1LandingDesktop.png` (1440x900), `reference/E1LandingDesktop@2x.png`, `reference/E1LandingPhone.png` (390x844), `reference/E1LandingPhone@2x.png`

## Behaviour and states

- Hero, Create a table, invite-link join, product preview (live scaled table), three fairness points (the first: '**Verifiable shuffle** · Every deck is locked before the deal. Players can check their hands after the game.', owner 2026-12-16; fixed text, true only while production runs with `FAIRNESS=on`), games and house rules. The lede is the same on both layouts (foundations §8.1). Nav 'Sign in' (NEW, DEFERRED).

## New functionality

- Sign in: NEW / DEFERRED.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `E1LandingDesktop`

_Landing · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 72 |
| button:ghost | Sign in | 1172 | 14 | 83 | 44 |
| button:primary | Create a table | 1265 | 16 | 135 | 40 |
| header |  | 691 | 129 | 691 | 29 |
| icon-button | Ledger | 1236 | 133 | 21 | 21 |
| icon-button | Hand log | 1265 | 133 | 21 | 21 |
| icon-button | Reactions | 1294 | 133 | 21 | 21 |
| icon-button | Chat | 1323 | 133 | 21 | 21 |
| icon-button | Menu | 1351 | 133 | 21 | 21 |
| seat | Priya, 96, folded | 947 | 168 | 61 | 47 |
| seat | Maya, 356, acting, 18 seconds left | 1065 | 168 | 61 | 58 |
| seat | Sam, 240, away | 836 | 203 | 61 | 47 |
| seat | Raj, 702, folded | 1175 | 203 | 61 | 47 |
| seat | Theo, 530, folded | 752 | 268 | 61 | 47 |
| seat | Leo, 265, in hand | 1260 | 268 | 61 | 47 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 926 | 300 | 221 | 57 |
| seat | Nina, 188, folded | 705 | 354 | 61 | 47 |
| seat | Ollie, 150, folded | 1306 | 354 | 61 | 47 |
| button:primary | Create a table | 80 | 423 | 220 | 56 |
| console |  | 749 | 430 | 576 | 119 |
| hand | Your cards | 763 | 443 | 105 | 70 |
| group | Pre-actions | 1150 | 443 | 161 | 58 |
| toggle:on | Check/Fold F | 1150 | 443 | 51 | 58 |
| toggle:off | Check K | 1205 | 443 | 51 | 58 |
| toggle:off | Call any C | 1260 | 443 | 51 | 58 |
| button:secondary | Join | 475 | 489 | 65 | 52 |
| field | Paste an invite link | 121 | 505 | 331 | 21 |

## Phone · 390x844 · `E1LandingPhone`

_Landing · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 60 |
| button:ghost | Sign in | 307 | 8 | 75 | 44 |
| button:primary | Create a table | 20 | 292 | 350 | 56 |
| button:secondary | Join | 305 | 364 | 65 | 52 |
| field | Paste an invite link | 61 | 380 | 221 | 21 |
| header |  | 21 | 479 | 350 | 15 |
| icon-button | Ledger | 297 | 481 | 11 | 11 |
| icon-button | Hand log | 312 | 481 | 11 | 11 |
| icon-button | Reactions | 326 | 481 | 11 | 11 |
| icon-button | Chat | 341 | 481 | 11 | 11 |
| icon-button | Menu | 355 | 481 | 11 | 11 |
| seat | Priya, 96, folded | 151 | 499 | 31 | 24 |
| seat | Maya, 356, acting, 18 seconds left | 210 | 499 | 31 | 29 |
| seat | Sam, 240, away | 95 | 517 | 31 | 24 |
| seat | Raj, 702, folded | 266 | 517 | 31 | 24 |
| seat | Theo, 530, folded | 52 | 549 | 31 | 24 |
| seat | Leo, 265, in hand | 309 | 549 | 31 | 24 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 140 | 566 | 112 | 29 |
| seat | Nina, 188, folded | 28 | 593 | 31 | 24 |
| seat | Ollie, 150, folded | 333 | 593 | 31 | 24 |
| console |  | 50 | 632 | 292 | 60 |
| hand | Your cards | 57 | 638 | 53 | 35 |
| group | Pre-actions | 254 | 638 | 82 | 29 |
| toggle:on | Check/Fold F | 254 | 638 | 26 | 29 |
| toggle:off | Check K | 281 | 638 | 26 | 29 |
| toggle:off | Call any C | 309 | 638 | 26 | 29 |

## P5 footer (approved 2026-12-13)

- Under the Games and House rules line: ghost buttons size s **Privacy notice** and **Terms** (`nav` labelled "Legal"), opening E9. Reference `../proposals/P5-signup/P5E1AccountCreated-*` and the full page in the snapshots.
