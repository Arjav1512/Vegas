# Notice card (seat request, paused, high hand)

Contextual cards over the table.

## Anatomy

- Desktop slot: top-right 274 wide at left 1146 top 72 (seat approval, high hand), radius 16, padding 16, `shadow.popover`
- Paused: 380 (phone 326) centred, radius 20, padding 24, pause disc 52, title 22/600, Resume primary 52 (host only)
- Phone approval: docked over the console bottom 374x130 at top 690 (bg `surface2`, border #3a4048), collapse chevron; collapsed = header badge
- High hand: bg `prizeSurface`, border `prizeBorder`, trophy disc 40 `prize`

## States

| State | Spec |
|---|---|
| collapsed (phone approval) | header badge '1 seat request'; auto-collapses when it's your turn |

## Behaviour

- High hand: session best, recognition only, stays in the header until beaten or the session ends.

## Accessibility

- `role=alertdialog` for approvals, `status` for others.

## Used in

S3, S3b, S7, H10.
