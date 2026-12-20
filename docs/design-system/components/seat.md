# Seat (desktop)

A player around the table.

## Anatomy

- Box 128 wide at (centre.x − 64, centre.y − 28), column centred
- Avatar 56 (see Avatar) with card backs
- Name and stack stand on a small plate: `seatNameBg`, radius 10, padding 2 8, hugging the text (owner, 2026-12-20)
- Name: `seat-name` 14/18 500 `text1`, margin-top 6
- Stack: `num-seat` mono 15/18 500
- Optional below: timer pill (acting) or amount pill, margin-top 4-6
- **Last action** (owner, 2026-12-20): what the player last did stays in the label pill until the street ends: Check, Call, Bet, Raise ("All in" and "Disconnected" come first). The acting player shows their timer instead.
- **Lit** (pacing, foundations §6.1): while the table rests on what a player just did, their avatar keeps the acting border, without ring or timer.
- Dealer button 24 at left 18 top −18 (`dealerButton`, 600 12, ring 3px `bg`): above the avatar's left shoulder, outside its timer ring; it never covers the avatar (pilot feedback, 2026-12-21)

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| default | 128 x ~98 |  |  |

## Variants

| Variant | Spec |
|---|---|
| in | avatar border `seatBorderIn`, stack `text1` |
| acting | 72px timer ring around avatar (r33 stroke 3: track `lineStrong`, progress accent, round cap, starts at 12 o'clock), pill mono 13 accent fill 'M:SS'; a glow of `theme.seatGlow` behind the avatar, 34 past it |
| folded | seat opacity .38 except the name and stack, which stay at full opacity in `textSeatFolded` on their plate (Taste finding 3, owner-approved 2026-12-06), no label |
| away | dashed avatar .55, warning clock badge 22 at left 82 top −4, name/stack .55 |
| empty | button: dashed avatar + accent plus, 'Seat N' + 'Open' (accent 14) |
| pending | dashed accent avatar + accent clock badge, label 'Requested' accent 14 |
| wait | between hands, border `lineStrong` |
| show-down | shown cards 60x84 (4 cards 52x84), 4 apart, replace the avatar: they stand on its bottom edge and grow upward, so the name and stack stay put; the two top seats (and the heads-up seat) drop 20 to clear the header; the outer seats move their cards in to stay 8 from the stage edge. Rising 8 when used in the winning hand; states win / show / lose. The dealer button moves beside the name. Nothing covers a shown card (`e2e/card-layout.spec.ts`; pilot feedback 2026-12-17) |

## States

| State | Spec |
|---|---|
| timer warning | ≤ 5 s: ring and pill switch to `warning` / `warningInk` |
| reaction | 48 bubble at (centre.x+40, centre.y−34) |
| hover (empty) | dashed border `text2` |

## Behaviour

- Empty seat click opens the seat request popover (S2).
- Seat 1 is never drawn: it is the console.

## Accessibility

- `aria-label` '{name}, {stack}, {state}', with the last action: 'Maya, 176, in hand, raise'.

## Used in

All desktop table screens.
