# Console

Your seat: cards, stack, status and actions.

## Anatomy

- Desktop: left 120 top 628, 1200x248, radius 20, bg `consoleGradient`, border 1px `lineStrong`, `shadow.console`; three columns: left 28-364 (hand), mid 420-780 (status / raise), right 836-1172 (actions); dividers 1x192 `lineDivider` at x 392 and 808, top 28
- Phone: left 8 top 490, 374x330, radius 20; hand top 12-14, status from 112-120, action row top 264 (h56), rule line top 226
- Turn timer bar (your turn): top 0, height 3, accent, width = remaining fraction

## Variants

| Variant | Spec |
|---|---|
| waiting (pre-actions) | S6 |
| your turn (action panel) | V1 |
| between hands | d_you_seat avatar 72 + stack 28 mono + 'Seat 1' |
| viewing | dashed Seat 1 + 'You're watching' + Sit in seat 1 |
| waiting room | host: invite link, Start game 96; guest: Change buy-in, Stand up |
| after hand | result text + Next hand 0:0N + Sit out next hand (52) |
| sitting out | dashed avatar + warning 'Sitting out' + Sit back in (120) |
| dimmed | content opacity .6 when paused or reconnecting (was .4; .6 keeps text at 6.3:1 and secondary lines at 4.1:1; Taste finding 2, owner-approved 2026-12-06) |

## Behaviour

- Never covered by chat, log, toasts or the reactions tray.

## Accessibility

- `section aria-label='Your console'`.

## Used in

All table screens.

## Right column alignment (owner-approved 2026-12-06)

Every desktop console state centres its right-column content on the action row's line (centre = `actionSlots.top`
+ half `actionSlots.height` = 100, level with your hole cards), so the controls never jump when the hand ends or the
state changes (second-review finding 3). Your turn and pre-actions use the action row itself; a single keyed action
button (Discard, Sit back in) sits on the action row's top; every other state's block (Sit in seat, Start game, Sit
out next hand with the next-hand row, Show cards, Open chat, Change buy-in) is centred on that line.
