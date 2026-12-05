# New functionality register

Tags used in specs: `NEW` = needs new product or backend work. `DEFERRED` = designed, do not build in this phase.

## Confirmed NEW (product owner, 2026-12-04)
| Element | Where | Screens |
|---|---|---|
| Quick phrases in the reactions tray ("Nice hand", "GG", "Unlucky", "Ship it") | Reactions tray | P12 |
| "Mark paid" per transfer | Ledger > Settle up | P9, E7 |
| "Copy summary" | Ledger > Settle up, Session ended | P9, E7 |
| Host action "Mark away" | Players > row menu | P5 |
| "Your-turn alert" preference (sound + tab title) | Settings > Preferences | P4 |
| Verify shuffle. During the session the menu item and hand-log links read "Verifiable when the session ends" (disabled). After the session: "Verify a hand" on the results page opens the verify screen. Seeds revealed only to that session's players. Ships later with the provably fair shuffle | Menu, Hand log, Session ended, Verify | P1, P10, E7, E8 |
| Every sign-in prompt (accounts come in a later phase) | Landing nav, Create table, Viewing console, Session ended, Settings note | E1, E2, S1, E7 |

## Introduced by the design, accepted as NEW (2026-12-04)
| Element | Where | Screens |
|---|---|---|
| Edit stack: reason chips (Correction / Missed payout / Prize / Other) | Edit stack dialog | P6 |
| Ledger timeline filters (All / Chips / Hands / Seats) | Ledger > Timeline | P8 |
| Action banner ("Leo checks") on the table, on even when the live log is off | Table | P10 |
| Chat and hand log docked on wide desktop (>= 1656 px), overlay on narrower windows, collapses to a rail when the acting seat is under it | Desktop layout | P10, P11 |
| "Start a new table with these settings" | Session ended | E7 |

## Accepted as NEW at the Step 0 review (owner, 2026-12-04; PRD RQ-62 to RQ-81)
| Element | Where | Screens |
|---|---|---|
| "Approve added chips": host setting, off by default; requests, approvals and denials recorded in the ledger events | Settings > Players, Add chips | P3, P13 |
| Reaction set changes to the Fluent emoji above (protocol update) | Reactions tray | P12 |
| "Mark paid" is shared with the table and recorded in the ledger events | Ledger > Settle up, Session ended | P9, E7 |

## Deferred (later phase, design shown but do not build now)
| Element | Where | Screens |
|---|---|---|
| Download finished hands / all hands | Hand log footer | P10 |
| All sign-in prompts (also listed as NEW above) | see above | E1, E2, S1, E7 |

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
