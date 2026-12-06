# Pre-action toggle

Queue an action while someone else acts. Occupies the exact footprint of the action button it precedes, so nothing moves when your turn arrives.

## Anatomy

- Neutral [action buttons](action-button.md) in the same slots as Fold / Call / Raise (owner-approved 2026-12-06)
- Desktop: 106.67 x 72 at top 64, key in the notch; chosen: check icon 12 in the notch before the key
- Phone: 111.33 x 56, no key letters; chosen: the notch holds the check alone
- Rule line under the row (desktop: slot top + 72 + 12 = 148) / above it (phone top 226): Geist 14/20 `text2`, selected option name 600 `text1` + ': ' + rule

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| desktop | 106.67x72 | grid repeat(3, minmax(0,1fr)), slot left 836 top 64, width 336, gap 8 |  |
| phone | 111.33x56 | grid repeat(3, minmax(0,1fr)), row left 12 top 264, width 350, gap 8 |  |

## Variants

| Variant | Spec |
|---|---|
| no bet facing | Check/Fold (F) · Check (K) · Call any (A) |
| facing a bet | Fold (F) · Call N (C) · Call any (A) |

Keys: K is the only key that checks; C always calls a specific amount ("Call 20"); A always means "Call any" (owner, 2026-12-05).

## States

| State | Spec |
|---|---|
| off | neutral tone: border `text3`, label `text1`, no fill |
| on | border accent at 2, label accent, fill `accentTint14`, check in the notch (Fold facing a bet: the danger colours) |
| hover, pressed, focus, disabled | as [action-button.md](action-button.md) |

## Behaviour

- Single selection; tapping the selected one clears it.
- Rules: **Check/Fold** checks if possible, folds if anyone bets. **Check** clears if anyone bets. **Call N** clears if the amount to call changes. **Call any** stays on and calls any bet including all-in. **Fold** folds on your turn.
- When your turn arrives the selected pre-action fires; otherwise the three boxes cross-fade (120 ms) into Fold / Call / Raise in place.

## Accessibility

- `role=group aria-label=Pre-actions`; buttons `aria-pressed`. Rule line is the description (`aria-describedby`).

## Used in

S6, S6b, S3, S7, S8, H7, all panel backgrounds.
