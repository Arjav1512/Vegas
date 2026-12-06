# Empty and error states

When there is nothing to show or something failed.

## Anatomy

- Icon tile 56 radius 16 (`surface2`, border `lineStrong`) or disc 44
- Title 26-30/600 (page) or 16/600 (panel)
- Body 16/24 (page) or 14/20 (panel) `text2`
- Primary next step + secondary path

## Variants

| Variant | Spec |
|---|---|
| link doesn't work | E5 |
| table full | E6 (console) |
| live log off | P10 |
| no finished hands | hand log (P10): log icon, "No finished hands yet", "Each hand is listed here when it ends." |
| nobody seated | ledger, players tab (P7): user icon, "Nobody has sat down yet" |
| empty timeline | ledger, timeline tab (P8): clock icon, "Nothing here yet" |
| nothing to settle | ledger, settle up (P9): check icon, "Everyone is square", "Nothing to settle." |
| no messages | chat (P11): chat icon, "No messages yet", "Chat is not saved: it is deleted when the session ends." |

## Used in

E5, E6, P7, P8, P9, P10, P11 (panel empties added by Taste finding 9, owner-approved 2026-12-06).

## Loading

A panel still loading its data shows the spinner (20) and one line in 14/20 `text2`, centred ("Loading the ledger…"), as the table's own connecting screen does (Taste finding 10).
