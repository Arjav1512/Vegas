# Board

Community cards with empty slots.

## Anatomy

- Row of 5: cards or slots (`slotBorder` 1px dashed, same radius)

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| desktop | left 490 top 356, 84x118, gap 10 |  |  |
| phone | left 33 top 356, 60x86, gap 6 |  |  |
| double desktop | rows top 340/452, left 524, 72x100 gap 8; labels left 372 w136 right-aligned (overline + 14 500 winner line) |  |  |
| double phone | rows top 348/412, cards from left 70, 53x60 gap 5; tag 'B1/B2/R1/R2' left 36 (12 600, tracking .06em, `potLabel`) |  |  |

## Variants

| Variant | Spec |
|---|---|
| single |  |
| double (bomb pot double board, Double Board Omaha, run it twice) | winning cards outline only, no lift |

## States

During play, from the flop on, the board cards that make the ranking of your own hand (the pair, both pairs, trips or quads; all five for a straight, flush, full house or straight flush) take the playing card's **best** state, per board; after a showdown the winner highlight (lifted / unused) replaces it.

| State | Spec |
|---|---|
| dealing | slots fill via flip |
| showdown | lift/dim |
| rabbit | ghost cards + 'Rabbit' label (overline + eye 14) above (desktop) / below (phone top 448) |

## Accessibility

- `aria-label='Board: …'` listing cards.

## Used in

All table screens.
