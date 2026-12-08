# S3HostApproval · Host approval

**When:** Host or co-host receives a seat request during a hand.

**References:** `reference/S3HostApprovalDesktop.png` (1440x900), `reference/S3HostApprovalDesktop@2x.png`, `reference/S3HostApprovalPhone.png` (390x844), `reference/S3HostApprovalPhone@2x.png`

## Behaviour and states

- Desktop: card in the top-right slot (274 wide at 1146,72): avatar, 'Kabir wants seat 4', buy-in, Deny/Approve, Edit buy-in, '1 more'. Header shows 'N requests' accent pill.
- Phone: card docked over the console bottom (374x130 at top 690) with a collapse chevron; never covers seats. Auto-collapses to the header badge (S3b) when it's the host's turn.
- Requested seat shows the pending state.

## Base layout

> The same words on both layouts (foundations.md §8, owner 2026-12-08): the phone frame's shortened label below now uses the desktop wording, which fits at 390 px.

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `S3HostApprovalDesktop`

_Host approval · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| panel:alertdialog | Seat request from Kabir | 1146 | 72 | 274 | 181 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Maya, 356, acting, 18 seconds left | 779 | 81 | 128 | 121 |
| button:secondary | Deny | 1163 | 147 | 116 | 44 |
| button:primary | Approve | 1287 | 147 | 116 | 44 |
| seat | Seat 4, Kabir waiting for host approval | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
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

## Phone · 390x844 · `S3HostApprovalPhone`

_Host approval, open · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| seat-plate | Seat 4, Kabir waiting for host approval | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, acting, 18 seconds left | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, in hand | 300 | 182 | 80 | 72 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| board | Board | 33 | 356 | 324 | 86 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 503 | 134 | 90 |
| panel:alertdialog | Seat request from Kabir | 8 | 690 | 374 | 130 |
| icon-button | Hide request | 331 | 705 | 44 | 44 |
| group | Pre-actions | 21 | 755 | 350 | 56 |
| toggle:on | Check/Fold | 21 | 755 | 111 | 56 |
| toggle:off | Check | 140 | 755 | 111 | 56 |
| toggle:off | Call any | 260 | 755 | 111 | 56 |
| button:ghost | Edit buy-in | 23 | 759 | 109 | 44 |
| button:secondary | Deny | 140 | 759 | 109 | 44 |
| button:primary | Approve | 258 | 759 | 109 | 44 |
