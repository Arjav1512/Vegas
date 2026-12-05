# Pre-action toggle

Queue an action while someone else acts. Occupies the exact footprint of the action button it precedes, so nothing moves when your turn arrives.

## Anatomy

- Desktop: 1/3 of 336 minus gaps (106.67) x 120, radius 16, column flex, gap 8, padding 0 6; check icon 20 (selected only); label Geist 600 16; key hint `kbd`
- Phone: height 56, radius 28 (pill), row flex, gap 3, padding 0 2; check icon 16 (selected only); label Geist 600 14, tracking −0.01em
- Rule line under (desktop top 166) / above (phone top 226): Geist 14/20 `text2`, selected option name 600 `text1` + ': ' + rule

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| desktop | 106.67x120 | grid repeat(3, minmax(0,1fr)), slot left 836 top 26, width 336, gap 8 |  |
| phone | 111.33x56 | grid repeat(3, minmax(0,1fr)), row left 12 top 264, width 350, gap 8 |  |

## Variants

| Variant | Spec |
|---|---|
| no bet facing | Check / Fold (F) · Check (K) · Call any (A) |
| facing a bet | Fold (F) · Call N (C) · Call any (A) |

Keys: K is the only key that checks; C always calls a specific amount ("Call 20"); A always means "Call any" (owner, 2026-12-05).

## States

| State | Spec |
|---|---|
| off | bg `surface2`, border 1px `lineStrong`, text `text1` |
| on | bg `theme.accent`, border 1px accent, text `theme.onAccent`, check icon |
| hover (off) | bg `surface2Hover`, border `linePopover` |
| focus | `shadow.focus` (2px `color.bg` gap + 2px `theme.focusRing`) |
| disabled | opacity .4 (e.g. while paused or reconnecting the whole console dims to .4) |

## Behaviour

- Single selection; tapping the selected one clears it.
- Rules: **Check / Fold** checks if possible, folds if anyone bets. **Check** clears if anyone bets. **Call N** clears if the amount to call changes. **Call any** stays on and calls any bet including all-in. **Fold** folds on your turn.
- When your turn arrives the selected pre-action fires; otherwise the three boxes cross-fade (120 ms) into Fold / Call / Raise in place.

## Accessibility

- `role=group aria-label=Pre-actions`; buttons `aria-pressed`. Rule line is the description (`aria-describedby`).

## Used in

S6, S6b, S3, S7, S8, H7, all panel backgrounds.
