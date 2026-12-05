# Ledger table, timeline row, settle row

Money records.

## Anatomy

- Stat tiles: 3 across, radius 12, bg `surface2`, border `line`, label 12 `text2`, value mono 20
- Balanced line: check 15 accent + 13 `text2`
- Table: grid `1fr 64 64 64`, header 32 (12 `text3`), rows 48 (avatar 28 + name 15; numbers mono 15; Net 600 with sign, + accent / − `dangerText` / 0 `text2`)
- Timeline row: time mono 13 `text3` w44 · icon 18 `text2` · text 14/20 · amount mono 14 `text2`; padding 12 0; filter chips (NEW)
- Settle row: 52 high '{A} pays {B}' (names 600, 'pays' `text3`) · amount mono 600 16 · 'Mark paid' chip 32 (NEW) / 'Paid' on-state with check (row .55)

## Behaviour

- Settle-up = greedy minimum transfers: largest debtor pays largest creditor until zero.

## Accessibility

- Real `<table>` semantics for the ledger.

## Used in

P7, P8, P9, E7.
