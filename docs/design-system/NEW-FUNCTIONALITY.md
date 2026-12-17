# New functionality register

Tags used in specs: `NEW` = needs new product or backend work. `DEFERRED` = designed, do not build in this phase.

## Confirmed NEW (product owner, 2026-12-04)
| Element | Where | Screens |
|---|---|---|
| Quick phrases in the reactions tray ("Nice hand", "GG", "Unlucky", "Ship it") | Reactions tray | P12 |
| ~~"Mark paid" per transfer~~ Replaced in P4 (2026-12-07) by **Record payment**: partial payments and reversals once the session has ended (L3-L5); the live settle-up is a read-only preview | Ledger > Settle up, Session ended, Lifetime ledger | P9, E7, L2 |
| "Copy summary" | Ledger > Settle up, Session ended | P9, E7 |
| Host action "Mark away" | Players > row menu | P5 |
| "Your-turn alert" preference (sound + tab title) | Settings > Preferences | P4 |
| Verify shuffle. Built behind `FAIRNESS`, which the owner turned on in production (2026-12). Where it is off, nothing may promise verification (owner, 2026-12-09): the menu item reads "Verify shuffle · Coming later" (disabled); the hand log carries no note; the results page says "Shuffle verification comes later. These N hands were shuffled by the server's secure random generator." with "Verify a hand" disabled (tooltip "Coming later"). With it on: the menu item reads "Verify shuffle · When the session ends"; the live hand log shows "Deck locked before the deal"; "Verify a hand" opens the verify screen; seeds are revealed only to that session's players, and only for sessions played after it ships | Menu, Hand log, Session ended, Verify | P1, P10, E7, E8 |
| Lifetime ledger for accounts (LEDG-005): built in P4 (2026-12-07; L1-L5 in `screens/`), opened from the account menu | Account menu, `/ledger` | A2, L1, L2 |
| Every sign-in prompt: built in P3 (2026-12-07; A1-A5 in `screens/`). Where sign-in is not set up they stay as drawn before (disabled "Sign in", plain guest lines) | Landing nav, Create table, Viewing console, Session ended | E1, E2, S1, E7 |

## Introduced by the design, accepted as NEW (2026-12-04)
| Element | Where | Screens |
|---|---|---|
| Edit stack: reason chips (Correction / Missed payout / Prize / Other) | Edit stack dialog | P6 |
| Ledger timeline filters (All / Chips / Hands / Seats) | Ledger > Timeline | P8 |
| Action banner ("Leo checks") on the table, on even when the live log is off | Table | P10 |
| Chat and hand log docked on wide desktop (>= 1656 px), overlay on narrower windows, collapses to a rail when the acting seat is under it | Desktop layout | P10, P11 |
| "New table, same settings" | Session ended | E7 |

## Accepted as NEW at the Step 0 review (owner, 2026-12-04; PRD RQ-62 to RQ-81)
| Element | Where | Screens |
|---|---|---|
| "Approve added chips": host setting, off by default; requests, approvals and denials recorded in the ledger events | Settings > Players, Add chips | P3, P13 |
| Reaction set changes to the Fluent emoji above (protocol update) | Reactions tray | P12 |
| Payments are shared with the table and recorded in the event log (P4: `SETTLEMENT_PAYMENT_RECORDED`, `SETTLEMENT_PAYMENT_REVERSED`) | Ledger > Settle up, Session ended | P9, E7 |

## Deferred (later phase, design shown but do not build now)
| Element | Where | Screens |
|---|---|---|
| Download hands | Hand log footer | P10 |

## Already built (not new)
- Game presets, saved in the host's browser.
- Reason (free-text note) when editing a stack.

## Existing rules reflected (not new)
- Watchers (not seated) can read chat but not write: composer replaced by "Take a seat to chat" (P11d).
- Shuffle seeds are revealed only when the session ends, and only to its players (the deck order shows folded and mucked cards). Player seeds use commit-then-reveal.
- Live hand log is a host setting, off by default.
- Sit out after 2 consecutive timeouts; host can mark away.
- Pineapple: timeout discards the third card dealt; discard uses the table's action timer.

## Assets
- Emoji: Microsoft Fluent Emoji, Flat style. MIT License, Copyright (c) Microsoft Corporation. Source: https://github.com/microsoft/fluentui-emoji (assets/<Name>/Flat/*.svg). Set used: thumbs up, face with tears of joy, face with open mouth, loudly crying face, fire, clapping hands, folded hands, clown face, pizza (chat).
