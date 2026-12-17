# E2CreateTable · Create table

**When:** Create a table.

**References:** `reference/E2CreateTableDesktop.png` (1440x900), `reference/E2CreateTableDesktop@2x.png`, `reference/E2CreateTablePhone.png` (390x844), `reference/E2CreateTablePhone@2x.png`

## Behaviour and states

- Name, presets, variant cards, blinds, minimum buy-in (no max), seats, action timer, rising blinds, house-rule chips, your name. Desktop summary card with Create table; phone sticky CTA.

## New functionality

- Sign in prompts: NEW / DEFERRED.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `E2CreateTableDesktop`

_Create table · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 72 |
| button:ghost | Sign in | 1317 | 14 | 83 | 44 |
| panel:aside | Summary | 900 | 128 | 380 | 571 |
| field | Friday Night | 160 | 200 | 680 | 44 |
| toggle:on | Classic NLH | 631 | 264 | 99 | 32 |
| toggle:off | Omaha night | 737 | 264 | 103 | 32 |
| segmented/radio | [No-limit Hold'em 2 cards. Bet any amount.] of 4 | 160 | 304 | 680 | 152 |
| field | 1 | 160 | 499 | 151 | 44 |
| field | 2 | 321 | 499 | 151 | 44 |
| field | 100 | 482 | 499 | 197 | 44 |
| field | 9 | 689 | 499 | 151 | 44 |
| field | Arjav | 925 | 504 | 330 | 44 |
| button:primary | Create table | 925 | 566 | 330 | 56 |
| segmented/radio | [20s] of 3 | 160 | 605 | 332 | 44 |
| switch:off |  | 508 | 614 | 44 | 26 |
| toggle:on | Run it twice | 160 | 698 | 121 | 36 |
| toggle:on | Rabbit hunt | 287 | 698 | 119 | 36 |
| toggle:off | 7-2 bounty | 412 | 698 | 97 | 36 |
| toggle:off | Bomb pots | 515 | 698 | 97 | 36 |
| toggle:off | Bad beat jackpot | 618 | 698 | 137 | 36 |
| toggle:on | High hand | 160 | 740 | 109 | 36 |

## Phone · 390x844 · `E2CreateTablePhone`

_Create table · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 60 |
| button:ghost | Sign in | 307 | 8 | 75 | 44 |
| field | Friday Night | 16 | 149 | 358 | 44 |
| toggle:on | Classic NLH | 165 | 213 | 99 | 32 |
| toggle:off | Omaha night | 271 | 213 | 103 | 32 |
| segmented/radio | [No-limit Hold'em 2 cards. Bet any amount.] of 4 | 16 | 253 | 358 | 312 |
| field | 1 | 16 | 608 | 174 | 44 |
| field | 2 | 200 | 608 | 174 | 44 |
| field | 100 | 16 | 685 | 174 | 44 |
| field | 9 | 200 | 685 | 174 | 44 |
| button:primary | Create table · NLH 1/2 | 16 | 742 | 358 | 56 |
| segmented/radio | [20s] of 3 | 16 | 791 | 358 | 44 |
| switch:off |  | 16 | 883 | 44 | 26 |
| toggle:on | Run it twice | 16 | 967 | 121 | 36 |
| toggle:on | Rabbit hunt | 143 | 967 | 119 | 36 |
| toggle:off | 7-2 bounty | 268 | 967 | 97 | 36 |
| toggle:off | Bomb pots | 16 | 1009 | 97 | 36 |
| toggle:off | Bad beat jackpot | 119 | 1009 | 137 | 36 |
| toggle:on | High hand | 262 | 1009 | 109 | 36 |

## Refinements (owner-approved 2026-12-06)

- Phone: the page keeps 140 px of scroll padding at the foot, so keyboard focus never lands under the fixed Create bar (Taste finding 5).
- "Your name" is `autocomplete="nickname"`, so the browser can fill it (Taste finding 6).

## P5 hosting limits (approved 2026-12-12)

On the form's error line: "You have <n> open tables. End one to create another." (n is the account's limit: 2, or the owner's override) · "You've created 10 tables in the last 24 hours. Try again later." · "Vegas is full right now. Try again later." (the global cap or the bandwidth guard) · "This account can't host tables right now." References `../proposals/P5-signup/P5E2*`.
