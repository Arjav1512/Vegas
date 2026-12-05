# Hand panel (your cards and made hand)

Your hole cards, stack and made-hand label.

## Anatomy

- Desktop 2 cards: 104x146 at left 28 top 26, gap 10; info at left 264 width 116-120: stack `num-stack`, optional amount pill row (22), made label 17/21 600, sub 15/19 `text2`
- Desktop 4 cards: 80x112 at left 28 top 24, gap 6; info below at top 148 (stack 28 mono + pill, then label lines)
- Phone 2 cards: 64x90 at left 12 top 12-14, gap 6; info at left 160
- Phone 4 cards: 54x76, gap 6; info at left 258 width 108; time bank button 72x44 at left 290 top 62

## Variants

| Variant | Spec |
|---|---|
| double board | two lines 'Board 1 · Pair of eights' / 'Board 2 · …' (desktop label 13 `text2` + value 15 600; phone 'B1 · …') |

## States

| State | Spec |
|---|---|
| lifted cards | winning cards lift −10 (phone −6) |
| folded | cards opacity .45, label 'Folded' |

## Behaviour

- Made-hand label is your own hand only. No odds, no equity, no outs.

## Accessibility

- `aria-label='Your cards: …'`.

## Used in

All.
