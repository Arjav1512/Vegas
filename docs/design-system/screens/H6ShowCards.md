# H6ShowCards · Show cards

**When:** You win uncontested.

**References:** `reference/H6ShowCardsDesktop.png` (1440x900), `reference/H6ShowCardsDesktop@2x.png`, `reference/H6ShowCardsPhone.png` (390x844), `reference/H6ShowCardsPhone@2x.png`

## Behaviour and states

- A♥ / K♣ (accessible names "Show Ace of hearts", "Show King of clubs") / Show both (primary) / Muck with 0:05 countdown. The same words on both layouts (foundations.md §8, owner 2026-12-08): "Show A♥" overflows the phone row at 390 px, so the card buttons read "A♥" on both. Another player who chose to show displays their cards with a 'Shown' label.

## Base layout

> The same words on both layouts (foundations.md §8, owner 2026-12-08): the phone frame's shortened label below now uses the desktop wording, which fits at 390 px.

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `H6ShowCardsDesktop`

_Show cards · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Maya, 356, folded | 779 | 81 | 128 | 98 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| notice:status | YOU WIN 52 Uncontested | 672 | 252 | 96 | 77 |
| seat | Leo, 265, shows Q♣, Q♠ | 1185 | 284 | 128 | 132 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| board | Board: K♥ 9♠ 4♦ 7♣ | 490 | 356 | 460 | 118 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 655 | 218 | 146 |
| group | Show cards | 957 | 655 | 336 | 168 |
| button:secondary | A ♥ | 957 | 655 | 164 | 52 |
| button:secondary | K ♣ | 1129 | 655 | 164 | 52 |
| button:primary | Show both | 957 | 715 | 336 | 56 |
| button:ghost | Muck · 0:05 | 957 | 779 | 336 | 44 |

## Phone · 390x844 · `H6ShowCardsPhone`

_Show cards · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, folded | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, shows Q♣, Q♠ | 300 | 182 | 80 | 72 |
| notice:status | YOU WIN 52 Uncontested | 153 | 229 | 84 | 66 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 505 | 134 | 90 |
| group | Show cards | 25 | 687 | 342 | 52 |
| button:secondary | A ♥ | 25 | 687 | 109 | 52 |
| button:secondary | K ♣ | 142 | 687 | 109 | 52 |
| button:primary | Show both | 258 | 687 | 109 | 52 |
| button:ghost | Muck · 0:05 | 25 | 749 | 342 | 44 |
