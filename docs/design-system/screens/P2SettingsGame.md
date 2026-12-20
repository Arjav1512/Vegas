# P2SettingsGame · Game settings · Game tab

**When:** Menu → Game settings (host).

**References:** `reference/P2SettingsGameDesktop.png` (1440x900), `reference/P2SettingsGameDesktop@2x.png`, `reference/P2SettingsGamePhone.png` (390x844), `reference/P2SettingsGamePhone@2x.png`

## Behaviour and states

- Presets (already built: saved in the host's browser), variant, blinds, rising blinds, action timer, time bank, house rules. Changed rows get an accent dot; footer '● N changes · Reset · Update on next hand' ('Reset', not 'Discard', so it never reads like the Pineapple discard; Taste finding 14).
- **Pace** (owner, 2026-12-20; not in the reference): a segmented control under the action timer and time bank, across both columns: Relaxed / **Normal** / Fast, with the line "How long the table rests after each action, card and shown hand. Never taken from the action timer." Applies from the next hand (foundations §6.1).

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `P2SettingsGameDesktop`

_Game settings, Game tab · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 60 |
| panel:dialog | Game settings | 1000 | 0 | 440 | 900 |
| icon-button | Ledger | 1136 | 8 | 44 | 44 |
| icon-button | Hand log | 1196 | 8 | 44 | 44 |
| icon-button | Reactions | 1256 | 8 | 44 | 44 |
| icon-button | Chat | 1316 | 8 | 44 | 44 |
| icon-button | Menu | 1376 | 8 | 44 | 44 |
| icon-button | Close | 1384 | 14 | 44 | 44 |
| segmented/radio | [Game] of 3 | 1025 | 72 | 391 | 44 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Maya, 356, acting, 18 seconds left | 779 | 81 | 128 | 121 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| toggle:on | Classic NLH | 1025 | 156 | 99 | 32 |
| toggle:off | Omaha night | 1130 | 156 | 103 | 32 |
| toggle:off | Action | 1240 | 156 | 65 | 32 |
| toggle:off | + Save current | 1025 | 194 | 114 | 32 |
| segmented/radio | [NLH] of 4 | 1025 | 270 | 391 | 40 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| field | 1 | 1293 | 327 | 19 | 19 |
| field | 2 | 1363 | 327 | 18 | 19 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 490 | 356 | 460 | 118 |
| segmented/radio | [20m] of 3 | 1220 | 371 | 142 | 36 |
| switch:on |  | 1372 | 376 | 44 | 26 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| segmented/radio | [30s] of 3 | 1227 | 482 | 190 | 40 |
| segmented/radio | [20s] of 3 | 1025 | 484 | 190 | 40 |
| switch:on |  | 1372 | 580 | 44 | 26 |
| console |  | 120 | 628 | 1200 | 248 |
| switch:on |  | 1372 | 628 | 44 | 26 |
| hand | Your cards | 149 | 655 | 218 | 146 |
| group | Pre-actions | 957 | 655 | 336 | 120 |
| toggle:on | Check/Fold F | 957 | 655 | 107 | 120 |
| toggle:off | Check K | 1072 | 655 | 107 | 120 |
| toggle:off | Call any C | 1186 | 655 | 107 | 120 |
| switch:on |  | 1372 | 678 | 44 | 26 |
| field | 5 | 1301 | 681 | 15 | 19 |
| switch:on |  | 1372 | 731 | 44 | 26 |
| switch:on |  | 1372 | 783 | 44 | 26 |
| switch:on |  | 1372 | 834 | 44 | 26 |
| button:ghost | Reset | 1137 | 839 | 89 | 44 |
| button:primary | Update on next hand | 1234 | 839 | 182 | 44 |

## Phone · 390x844 · `P2SettingsGamePhone`

_Game settings, Game tab · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 56 |
| icon-button | Menu | 8 | 6 | 44 | 44 |
| icon-button | Reactions | 288 | 6 | 44 | 44 |
| icon-button | Chat | 338 | 6 | 44 | 44 |
| panel:dialog | Game settings | 0 | 44 | 390 | 800 |
| icon-button | Close | 340 | 61 | 44 | 44 |
| seat-plate | Sam, 240, away | 10 | 90 | 80 | 72 |
| seat-plate | Priya, 96, folded | 108 | 90 | 80 | 72 |
| seat-plate | Maya, 356, acting, 18 seconds left | 202 | 90 | 80 | 72 |
| seat-plate | Raj, 702, folded | 300 | 90 | 80 | 72 |
| segmented/radio | [Game] of 3 | 16 | 109 | 358 | 44 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, in hand | 300 | 182 | 80 | 72 |
| toggle:on | Classic NLH | 16 | 189 | 99 | 32 |
| toggle:off | Omaha night | 121 | 189 | 103 | 32 |
| toggle:off | Action | 231 | 189 | 65 | 32 |
| toggle:off | + Save current | 16 | 227 | 114 | 32 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| segmented/radio | [NLH] of 4 | 16 | 303 | 358 | 40 |
| board | Board | 33 | 356 | 324 | 86 |
| field | 1 | 251 | 360 | 19 | 19 |
| field | 2 | 321 | 360 | 18 | 19 |
| segmented/radio | [20m] of 3 | 178 | 404 | 142 | 36 |
| switch:on |  | 330 | 409 | 44 | 26 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 503 | 134 | 90 |
| segmented/radio | [20s] of 3 | 16 | 517 | 358 | 40 |
| segmented/radio | [30s] of 3 | 16 | 592 | 358 | 40 |
| switch:on |  | 330 | 688 | 44 | 26 |
| switch:on |  | 330 | 736 | 44 | 26 |
| group | Pre-actions | 21 | 755 | 350 | 56 |
| toggle:on | Check/Fold | 21 | 755 | 111 | 56 |
| toggle:off | Check | 140 | 755 | 111 | 56 |
| toggle:off | Call any | 260 | 755 | 111 | 56 |
| button:secondary | Reset | 16 | 771 | 128 | 52 |
| button:primary | Update on next hand | 152 | 771 | 222 | 52 |
| switch:on |  | 330 | 786 | 44 | 26 |
| field | 5 | 259 | 789 | 15 | 19 |
| switch:on |  | 330 | 839 | 44 | 26 |
| switch:on |  | 330 | 891 | 44 | 26 |
| switch:on |  | 330 | 942 | 44 | 26 |
