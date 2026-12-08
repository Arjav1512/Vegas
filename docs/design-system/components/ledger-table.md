# Ledger table, timeline row, settle row

Money records.

## Anatomy

- Stat tiles: 3 across, radius 12, bg `surface2`, border `line`, label 12 `text2`, value mono 20
- Balanced line: check 15 accent + 13 `text2`
- Table: grid `1fr 64 64 64`, header 32 (12 `text3`), rows 48 (avatar 28 + name 15; numbers mono 15; Net 600 with sign, + accent / − `dangerText` / 0 `text2`)
- Timeline row: time mono 13 `text3` w44 · icon 18 `text2` · text 14/20 · amount mono 14 `text2`; padding 12 0; filter chips (NEW)
- Settle row: 52 high '{A} pays {B}' (names 600, 'pays' `text3`) · amount mono 600 16 · trailing (P4, 2026-12-07):
  - rows you may act on: 'Record payment' chip 32 (opens L3) until completed;
  - completed: the accent Tag 'Paid' (row .55, the tag stays full strength);
  - partly paid rows you can't act on: the neutral Tag 'Partly paid'; outstanding rows you can't act on: nothing;
  - a live preview (P9 while the session runs): no trailing element at all.
  - Optional second line (Row's sub style: `type-caption`, `text2`): the place and date (L2) and '60 paid · 80 left'; the row's vertical padding becomes `space-4` (`space-3` in E7's divided rows).
  - The names are a button that opens the payments (L4).

## Behaviour

- Settle-up = the fewest transfers (LEDG-003). Fixed when the session ends; payments against each transfer are append-only (P4).

## Accessibility

- Real `<table>` semantics for the ledger.

## Used in

P7, P8, P9, E7, L1 (the table, with a session in the first column), L2, L4.
