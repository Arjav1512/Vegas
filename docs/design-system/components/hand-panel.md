# Hand panel (your cards and made hand)

Your hole cards, stack and made-hand label.

## Anatomy

- Desktop 2 cards: 104x146 at left 28 top 26, gap 10; info at left 264 width 116-120: stack `num-stack`, optional amount pill row (22), made label 17/21 600, sub 15/19 `text2`
- Desktop 4 cards: 80x112 at left 28 top 24, gap 6; info below at top 148 (stack 28 mono + pill, then label lines)
- Desktop 3 cards (Pineapple): 92x129 at left 28 top 24, gap 10; info below at top 163, as with 4 cards
- Phone 3 cards: 64x90, gap 6; info at left 228
- Phone 2 cards: 64x90 at left 12 top 12-14, gap 6; info at left 160
- Phone 4 cards: 54x76, gap 6; info at left 258 width 108; time bank button 72x44 at left 290 top 62

## Variants

| Variant | Spec |
|---|---|
| double board | two lines 'Board 1 · Pair of eights' / 'Board 2 · …' (desktop label 13 `text2` + value 15 600; phone 'B1 · …') |
| best hand (during play) | Owner-approved 2026-12-06 (option B). Your made hand as a solid ranking badge: bg `theme.accent`, text `theme.onAccent`, radius pill, padding 2 12. Desktop 2 cards: `title-m`, 12 under the cards (top 184); the stack is centred vertically against the cards in the info column (second-review finding 7). Desktop 4 cards: `title-s`, one badge per board at top 148, the stack at the right. Two boards under two cards: `title-s`, the two badges side by side on one row (second-review finding 6). Phone: `title-xs` badge at the top of the info column, above the stack (padding 0 8); 4 cards: caption 13 semibold, wraps inside the badge (radius 12) when the 108 px column is too narrow. Two boards: one badge per board with its tag ('B1', overline). The cards that make the ranking take the playing card's **best** state on the board and in your hand: the pair, both pairs, the trips or the quads, never the kickers; all five for a straight, flush, full house or straight flush; the top card alone for a high card (owner, 2026-12-06, second-review finding 2). Never draws, odds or anyone else's hand; after the hand the showdown highlight and labels take over. The badge names the hand in short with its ranks (foundations §8.3); the separate detail line is gone (2026-12-17). |

## States

| State | Spec |
|---|---|
| lifted cards | winning cards lift −10 (phone −6) |
| best cards | during play, your hole cards that make the ranking (not kickers) take the playing card's **best** state (lift −10, phone −6) |
| folded | cards opacity .45, label 'Folded' |

## Behaviour

- Made-hand label is your own hand only. No odds, no equity, no outs.

## Accessibility

- `aria-label='Your cards: …'`. The best-hand badges are a `role=status` group named 'Your hand: Two pair, kings and nines' (per board: 'Board 1: …').

## Used in

All.
