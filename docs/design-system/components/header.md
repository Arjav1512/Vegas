# Header

Table identity, level and tools.

## Anatomy

- Desktop: 1440x60, padding 0 20 0 28, gap 16, bottom border 1px `lineHeader`: mark 24 + 'Vegas' 16/600 · divider 1x22 #22262c · table name 15/600 · game mono 14 `text2` · level pill · flex · extra pill · icon buttons
- Level pill: 13 `text2`, border 1px `linePill`, radius 999, padding 5 12: 'Level 2 · 2/4 in 8:12' (time mono `text1`)
- Phone: 390x56, padding 6 8, gap 6: menu ib · centred title 15/600 + sub mono 13 `text2` · reactions ib · chat ib

## Variants

| Variant | Spec |
|---|---|
| extra pills | Watching (user icon), Not started, Sitting out (warning), Bomb pot (accent tint), High hand (prize), Jackpot, N requests (accent fill) |
| phone badge | sub line replaced by accent pill '1 seat request ▾' (h20, 600 12) and the centre becomes a 44-high button |
| phone toast slot | toast 374x52 at left 8 top 2 replaces the header |

## Accessibility

- `header` landmark.

## Used in

All table screens.
