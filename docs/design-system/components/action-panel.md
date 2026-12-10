# Action panel (your turn)

Raise sizing and Fold / Call / Raise.

## Anatomy

- Mid column top 22: overline 'RAISE TO' (+ ' · POT LIMIT · MAX N' in PLO); amount `num-hero` 46/50 + '35 BB' 15 `text2`; −/+ buttons 44x44 radius 10 secondary
- Curved slider at left 420 top 96, 360x76: quadratic path M12 66 Q180 6 348 66; under-stroke #050607 18px, track `#1d2126` 14px, highlight rgba(255,255,255,.09) 1.5, fill accent 14px from start to thumb; thumb r13 `text1` with 3px `bg` stroke; invisible range input over it
- Presets segmented (raise presets size) at top 180, 360 wide
- Action slots: grid 3 x 106.67x72 gap 8 at left 836 top 64 (the row is centred on the hole cards, console band 27-173), [action buttons](action-button.md): Fold (danger, key F), Call N (accent, C) or Check (accent, K) when there is nothing to call, Bet N / Raise N / All-in N (strong, R). Owner-approved 2026-12-06; top and height are derived layout tokens, pending designer confirmation
- Time bank: 336x52 radius 12 transparent border `lineStrong` at top 148 (12 under the action row), 'Time bank +30s' (mono value `text2`)
- Phone: slider box left 12 top 108 350x96 (path M14 66 Q175 4 336 66), −/+ at 96/210 top 52, amount mono 30 between; presets top 208, 52 high, so each item is at least 44x44 (13px; QA-12: 50 high left the items at 42); actions top 264, 3 x 56 [action buttons](action-button.md) (no key notch); time bank 72x44 at top right

## Variants

| Variant | Spec |
|---|---|
| NLH | Min · ½ pot · ¾ pot · Pot · All-in |
| PLO (pot limit) | Min · ½ pot · ¾ pot · Pot; slider max = pot raise |
| PLO short stack | when stack < max pot raise: Pot becomes All-in N, label 'max N', Raise button 'All-in N' |

## States

| State | Spec |
|---|---|
| check available | Call slot reads 'Check' |
| disabled | while not your turn the slots show pre-actions instead |

## Behaviour

- Slider thumb position t on the quadratic = (amount − min)/(max − min). Keyboard per foundations 7.3.

## Accessibility

- Range input `aria-label='Raise amount'`, value text 'Raise to 70, 35 big blinds'.

## Used in

V1, V1b; Counter round-2 frames.
