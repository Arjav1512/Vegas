# H3RunItTwiceVote · Run it twice vote

**When:** All-in with cards to come and the rule on.

**References:** `reference/H3RunItTwiceVoteDesktop.png` (1440x900), `reference/H3RunItTwiceVoteDesktop@2x.png`, `reference/H3RunItTwiceVotePhone.png` (390x844), `reference/H3RunItTwiceVotePhone@2x.png`

## Behaviour and states

- Both all-in hands face up. 10-second vote ring; each player's vote listed ('Maya ✓ Twice', 'You · Deciding').
- Run it twice (key 2) / Run it once (key 1) in the action footprint. Both must agree; no answer = once.

## Base layout

> The same words on both layouts (foundations.md §8, owner 2026-12-08): the phone frame's shortened label below now uses the desktop wording, which fits at 390 px.

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `H3RunItTwiceVoteDesktop`

_Run it twice vote · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| seat | Maya, 0, shows A♥, K♠ | 779 | 75 | 128 | 132 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, folded | 1185 | 290 | 128 | 98 |
| board | Board: K♥ 9♠ 4♦ 2♣ | 490 | 356 | 460 | 118 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| console |  | 120 | 628 | 1200 | 248 |
| hand | Your cards | 149 | 655 | 218 | 146 |
| group | Run it twice vote | 957 | 655 | 336 | 138 |
| button:primary | Run it twice 2 | 957 | 655 | 336 | 64 |
| button:secondary | Run it once 1 | 957 | 729 | 336 | 64 |

## Phone · 390x844 · `H3RunItTwiceVotePhone`

_Run it twice vote · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 0, shows A♥, K♠ | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, folded | 300 | 182 | 80 | 72 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 505 | 134 | 90 |
| group | Run it twice vote | 25 | 697 | 342 | 60 |
| button:secondary | Run it once | 25 | 697 | 167 | 60 |
| button:primary | Run it twice | 200 | 697 | 167 | 60 |
