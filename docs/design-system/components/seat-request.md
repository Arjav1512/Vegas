# Seat request popover / sheet

Ask the host for a seat.

## Anatomy

- Desktop popover 340 wide anchored to the seat (arrow 14 on the left edge), radius 16, padding 20, gap 16
- Name field, buy-in field (large numeric 52) with 'Min 100 · no maximum', presets Min 100 / 200 / 500 (40 high), 'Maya, the host, approves seats.', Cancel + Request seat
- Phone: sheet at top 396 over scrim, Request seat 52 full width

## States

| State | Spec |
|---|---|
| selected seat | accent ring 64 + 6px tint halo (desktop) |

## Behaviour

- No maximum buy-in.

## Accessibility

- Dialog labelled 'Sit in seat 4' (one verb with the console's 'Sit in seat N'; Taste finding 12).

## Used in

S2.
