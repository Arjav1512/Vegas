# Seat (desktop)

A player around the table.

## Anatomy

- Box 128 wide at (centre.x − 64, centre.y − 28), column centred
- Avatar 56 (see Avatar) with card backs
- Name: `seat-name` 14/18 500 `text1`, margin-top 6
- Stack: `num-seat` mono 15/18 500
- Optional below: timer pill (acting) or amount pill, margin-top 4-6
- Dealer button 24 at left 24 top 36 (`dealerButton`, 600 12, ring 3px `bg`)

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| default | 128 x ~98 |  |  |

## Variants

| Variant | Spec |
|---|---|
| in | avatar border `seatBorderIn`, stack `text1` |
| acting | 72px timer ring around avatar (r33 stroke 3: track `lineStrong`, progress accent, round cap, starts at 12 o'clock), pill mono 13 accent fill 'M:SS' |
| folded | seat opacity .38 except the name and stack, which stay at full opacity in `text3` (6.1:1; Taste finding 3, owner-approved 2026-12-06), no label |
| away | dashed avatar .55, warning clock badge 22 at left 82 top −4, name/stack .55 |
| empty | button: dashed avatar + accent plus, 'Seat N' + 'Open' (accent 14) |
| pending | dashed accent avatar + accent clock badge, label 'Requested' accent 14 |
| wait | between hands, border `lineStrong` |
| show-down | two mini cards 44x62 (4 cards 30x50) replace the avatar spot, rising 8 when used in the winning hand; states win / show / lose (lose .6) |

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

- `aria-label` '{name}, {stack}, {state}'.

## Used in

All desktop table screens.
