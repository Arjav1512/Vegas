# P11cChatDocked · Chat docked (wide desktop)

**When:** Viewport >= 1656.

**References:** `reference/P11cChatDockedDesktop.png` (1920x1080), `reference/P11cChatDockedDesktop@2x.png`

## Behaviour and states

- Panel docked right 360 full height; stage centred in the remaining width at scale <= 1.

## New functionality

- Docked panel: NEW.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Wide desktop · 1920x1080 · `P11cChatDockedDesktop`

_Chat docked · wide desktop 1920_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1920 | 60 |
| icon-button | Ledger | 1616 | 8 | 44 | 44 |
| icon-button | Hand log | 1676 | 8 | 44 | 44 |
| icon-button | Reactions | 1736 | 8 | 44 | 44 |
| icon-button | Chat | 1796 | 8 | 44 | 44 |
| icon-button | Menu | 1856 | 8 | 44 | 44 |
| panel:complementary | Chat | 1560 | 60 | 360 | 1020 |
| icon-button | Undock | 1868 | 70 | 44 | 44 |
| seat | Priya, 96, folded | 593 | 171 | 128 | 98 |
| seat | Maya, 356, acting, 18 seconds left | 839 | 171 | 128 | 121 |
| seat | Sam, 240, away | 363 | 245 | 128 | 98 |
| seat | Raj, 702, folded | 1069 | 245 | 128 | 98 |
| seat | Theo, 530, folded | 187 | 380 | 128 | 98 |
| seat | Leo, 265, in hand | 1245 | 380 | 128 | 98 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 550 | 446 | 460 | 118 |
| seat | Nina, 188, folded | 90 | 558 | 128 | 98 |
| seat | Ollie, 150, folded | 1342 | 558 | 128 | 98 |
| console |  | 180 | 718 | 1200 | 248 |
| hand | Your cards | 209 | 745 | 218 | 146 |
| group | Pre-actions | 1017 | 745 | 336 | 120 |
| toggle:on | Check / Fold F | 1017 | 745 | 107 | 120 |
| toggle:off | Check K | 1132 | 745 | 107 | 120 |
| toggle:off | Call any C | 1246 | 745 | 107 | 120 |
| button:primary | Send | 1870 | 1019 | 30 | 48 |
| icon-button | Emoji | 1813 | 1021 | 44 | 44 |
| field | Message the table | 1596 | 1032 | 213 | 21 |
