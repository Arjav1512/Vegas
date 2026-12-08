# E7SessionEnded · Session ended, results

**When:** Host ends the session.

**References:** `reference/E7SessionEndedDesktop.png` (1440x900), `reference/E7SessionEndedDesktop@2x.png`, `reference/E7SessionEndedPhone.png` (390x844), `reference/E7SessionEndedPhone@2x.png`

## Behaviour and states

- Final standings with nets; settle-up (P4, 2026-12-07: **Record payment** on rows you may act on (L3), the payments behind each row (L4, L5), other rows show only their status: nothing, 'Partly paid' or 'Paid'; a count line '2 of 8 paid · 2 partly paid'; references `../proposals/P4-ledger/E7-guest-desktop.png`, `E7-guest-phone.png`, `E7-host-desktop.png`), Copy summary (NEW; with paid and left), CSV (Paid and Left columns); '**Shuffle verification comes later.** These N hands were shuffled by the server's secure random generator.' + Verify a hand, disabled with tooltip 'Coming later' (NEW; wording owner 2026-12-09); New table, same settings (NEW); guest sign-in line (NEW, DEFERRED).

- Phone footer (owner, 2026-12-07, layout B): the same labels as desktop (Taste findings 13, 15, 16). They don't fit side by side at 390, so the fixed bar has two rows on every tab: secondary **Copy summary** | **Download CSV**, then primary **New table, same settings** full width (`../proposals/P4-ledger/E7-guest-phone.png`, `E7-phone.png`). The page keeps 168 px of room below the content so nothing sits behind the bar.
- The count line ("1 of 8 paid · 2 partly paid") is one line of body-s Geist `text2`: no mono for "1 of 8".

## Base layout

> P4 (2026-12-07): the boxes below are the original reference frames. Their 'Mark paid' toggles are superseded by the settle row's trailing element in `components/ledger-table.md` (Record payment, or a status tag).

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `E7SessionEndedDesktop`

_Session ended, results · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 72 |
| button:ghost | Sign in | 1317 | 14 | 83 | 44 |
| toggle:off | Mark paid | 1217 | 301 | 78 | 30 |
| toggle:off | Mark paid | 1217 | 345 | 78 | 30 |
| toggle:off | Mark paid | 1217 | 389 | 78 | 30 |
| toggle:off | Mark paid | 1217 | 433 | 78 | 30 |
| toggle:off | Mark paid | 1217 | 477 | 78 | 30 |
| toggle:off | Mark paid | 1217 | 521 | 78 | 30 |
| toggle:off | Mark paid | 1217 | 565 | 78 | 30 |
| toggle:off | Mark paid | 1217 | 609 | 78 | 30 |
| button:secondary | Copy summary | 765 | 660 | 261 | 44 |
| button:secondary | Download CSV | 1034 | 660 | 261 | 44 |
| button:secondary | Verify a hand | 1183 | 750 | 128 | 40 |
| button:primary | New table, same settings | 1022 | 812 | 298 | 52 |

## Phone · 390x844 · `E7SessionEndedPhone`

_Session ended, results · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 60 |
| button:ghost | Sign in | 307 | 8 | 75 | 44 |
| segmented/radio | [Standings] of 3 | 16 | 205 | 358 | 44 |
| button:secondary | CSV | 16 | 768 | 128 | 52 |
| button:primary | New table | 152 | 768 | 222 | 52 |
