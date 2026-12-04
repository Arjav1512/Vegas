# P4SettingsPrefs · Game settings · Preferences tab

**When:** Anyone.

**References:** `reference/P4SettingsPrefsDesktop.png` (1440x900), `reference/P4SettingsPrefsDesktop@2x.png`, `reference/P4SettingsPrefsPhone.png` (390x844), `reference/P4SettingsPrefsPhone@2x.png`

## Behaviour and states

- Personal, applies instantly: theme cards, Match deck to table (on), deck (disabled while matched), large card index, animation speed (Off follows system), sounds, your-turn alert (NEW).

## New functionality

- Your-turn alert: NEW.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `P4SettingsPrefsDesktop`

_Game settings, Preferences tab · desktop_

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
| segmented/radio | [Preferences] of 3 | 1025 | 72 | 391 | 44 |
| seat | Priya, 96, folded | 533 | 81 | 128 | 98 |
| seat | Maya, 356, acting, 18 seconds left | 779 | 81 | 128 | 121 |
| seat | Sam, 240, away | 303 | 155 | 128 | 98 |
| seat | Raj, 702, folded | 1009 | 155 | 128 | 98 |
| segmented/radio | [Jade] of 4 | 1025 | 216 | 391 | 99 |
| seat | Theo, 530, folded | 127 | 290 | 128 | 98 |
| seat | Leo, 265, in hand | 1185 | 290 | 128 | 98 |
| switch:on |  | 1372 | 328 | 44 | 26 |
| board | Board: King of hearts, 9 of spades, 4 of diamonds | 490 | 356 | 460 | 118 |
| segmented/radio | [Two-colour] of 2 | 1025 | 416 | 226 | 40 |
| seat | Nina, 188, folded | 30 | 468 | 128 | 98 |
| seat | Ollie, 150, folded | 1282 | 468 | 128 | 98 |
| switch:off |  | 1372 | 497 | 44 | 26 |
| segmented/radio | [Normal] of 3 | 1253 | 588 | 163 | 36 |
| console |  | 120 | 628 | 1200 | 248 |
| switch:on |  | 1372 | 645 | 44 | 26 |
| hand | Your cards | 149 | 655 | 218 | 146 |
| group | Pre-actions | 957 | 655 | 336 | 120 |
| toggle:on | Check / Fold F | 957 | 655 | 107 | 120 |
| toggle:off | Check K | 1072 | 655 | 107 | 120 |
| toggle:off | Call any C | 1186 | 655 | 107 | 120 |
| switch:on |  | 1372 | 697 | 44 | 26 |

## Phone · 390x844 · `P4SettingsPrefsPhone`

_Game settings, Preferences tab · phone_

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
| segmented/radio | [Preferences] of 3 | 16 | 109 | 358 | 44 |
| seat-plate | Theo, 530, folded | 10 | 182 | 80 | 72 |
| seat-plate | Leo, 265, in hand | 300 | 182 | 80 | 72 |
| segmented/radio | [Jade] of 4 | 16 | 249 | 358 | 93 |
| seat-plate | Nina, 188, folded | 10 | 274 | 80 | 72 |
| seat-plate | Ollie, 150, folded | 300 | 274 | 80 | 72 |
| switch:on |  | 330 | 355 | 44 | 26 |
| board | Board | 33 | 356 | 324 | 86 |
| segmented/radio | [Two-colour] of 2 | 16 | 443 | 193 | 40 |
| console |  | 8 | 490 | 374 | 330 |
| hand | Your cards | 21 | 503 | 134 | 90 |
| switch:off |  | 330 | 524 | 44 | 26 |
| segmented/radio | [Normal] of 3 | 211 | 623 | 163 | 36 |
| switch:on |  | 330 | 688 | 44 | 26 |
| switch:on |  | 330 | 740 | 44 | 26 |
| group | Pre-actions | 21 | 755 | 350 | 56 |
| toggle:on | Check / Fold | 21 | 755 | 111 | 56 |
| toggle:off | Check | 140 | 755 | 111 | 56 |
| toggle:off | Call any | 260 | 755 | 111 | 56 |
