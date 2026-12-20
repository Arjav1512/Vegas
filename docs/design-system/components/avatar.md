# Avatar

Player identity (initials).

## Anatomy

- Circle, bg `avatarBg`, border `lineStrong` (1.5-2px), initials Geist 600 `avatarText` at ~1/3 size
- **A player's own colour** (owner, 2026-12-20): wherever the seat is known (seats, plates, your console, players list, action banner, chat), fill `color.player<seat>`, border `color.player<seat>Ring`, initials `playerInitials`. The colour follows the seat number, so everyone sees the same one; it is never the only sign (initials and name stay). Guests without a seat keep the grey avatar

## Sizes

| Size | Dimensions | Details | Use |
|---|---|---|---|
| seat desktop | 56 | border 2, initials 16, shadow `shadow.avatar` |  |
| you desktop | 72 | initials 20, accent ring |  |
| phone plate | 26 | border 1.5, initials 11 |  |
| list | 34-36 |  | Players, co-hosts |
| row | 26-28 |  | Ledger, chat |
| tiny | 22-24 |  | Banners |

## Variants

| Variant | Spec |
|---|---|
| in hand | border `seatBorderIn` |
| acting / you | border `theme.accent` over the player's colour |
| folded | border `lineStrong`, whole seat opacity .38 |
| away | dashed border, opacity .55, warning clock badge 22 (desktop) / 16 (phone) |
| pending | 2px dashed accent + accent clock badge |
| empty | dashed `lineDashed`, accent plus 22 |

## States

| State | Spec |
|---|---|
| none | avatar itself is not interactive; empty seat is a button |

## Behaviour

- Video tile later: the 56 circle is the slot a video tile replaces (same box).

## Accessibility

- Decorative; the seat carries the name.

## Used in

All table screens.
