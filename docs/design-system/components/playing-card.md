# Playing card

Face-up card for board and your hand.

## Anatomy

- Face `linear-gradient(180deg, cardFaceTop, cardFaceBottom)`, border 1px `cardFaceBorder`, `shadow.card`, column flex space-between
- Index top-left: rank (600, tracking −0.02em) over suit
- Pip bottom-right (suit, large)

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| you desktop | 104x146 | rank 38 · suit 25 · pip 50 · pad 10 11 · r10 |  |
| board desktop | 84x118 | 30 · 20 · 40 · pad 8 9 · r9 |  |
| board double desktop | 72x100 | 26 · 17 · 32 · pad 7 8 · r8 |  |
| PLO you desktop | 80x112 | 30 · 20 · 38 · r9 |  |
| you phone | 64x90 | 24 · 16 · 30 · pad 6 7 · r7 |  |
| board phone | 60x86 | 22 · 15 · 28 · pad 6 7 · r7 |  |
| PLO you phone | 54x76 | 20 · 14 · 24 · pad 5 6 · r7 |  |
| verify grid | 40x54 / 24x34 | mini variant |  |

## Variants

| Variant | Spec |
|---|---|
| two-colour | ♥♦ `suitRed`, ♠♣ `suitBlack` |
| four-colour | ♦ `suitDiamond4`, ♣ `suitClub4` |
| large index | rank 0.373 x height 700, suit stacked, no pip |
| mini | rank + suit centred, no pip (seat show-down 44x62 fs20, 30x50 fs17, phone 26x34 fs14, 19x32 fs13, double-board phone 53x60 rank 24 + suit 19 side by side) |

## States

| State | Spec |
|---|---|
| lifted (winning) | translateY −12 (−10 console, −8 seat/phone), `box-shadow: 0 0 0 2px accent, 0 16px 26px rgba(0,0,0,.55)` |
| used, no lift | outline 2px accent only (double boards) |
| best (makes the ranking of your hand, during play; kickers stay flat) | the lifted state (translateY −12 board, −10 console, −8 default; ring 2px accent and the deep shadow) plus a second 2px accent outline 2px out (`outline-offset` `space-1`); owner-approved 2026-12-06. Cards not in use stay flat. |
| unused | solid card darkened: `filter: brightness(.42) saturate(.55)`, no shadow (was opacity .32, which turned the card into a translucent green slab over the felt; second-review finding 1, owner-approved 2026-12-06) |
| rabbit | opacity .55, outline 1.5px dashed `theme.potLabel`, offset 3 |
| selected to discard | translateY −10, ring 2px `text1`, badge '✕ Discard' (bg `text1`, text `bg`, 600 12, h22) 36-40 above |
| folded mine | opacity .45 |

## Behaviour

- Deal and flip per Motion table.

## Accessibility

- `aria-label` full name: 'Ace of hearts'.

## Used in

All.
