# Foundations

All values are tokens in `tokens.json`. Token paths are given in `code`.

## 1. Colour

### 1.1 Neutral roles

| Token | Value | Use |
|---|---|---|
| `color.bg` | `#0a0b0d` | App background, field background, focus-ring gap |
| `color.surface1` | `#0f1114` | Console, cards on pages (stat sections) |
| `color.panel` | `#101215` | Drawers, sheets, dialogs, popovers, seat plates |
| `color.surface2` | `#15181c` | Secondary button, segmented track, chips (off), stat tiles, tray items |
| `color.surface2Hover` | `#1b1f24` | Secondary button hover, avatar background |
| `color.surface3` | `#2a2f36` | Pressed / selected segment, neutral amount pill, selected icon button |
| `color.popover` | `#171a1f` | Row action menu (raised above a drawer) |
| `color.line` | `#1f2328` | Hairline dividers, section borders |
| `color.lineStrong` | `#2c3138` | Control borders (buttons, fields, seg items) |
| `color.lineHeader` | `#16191d` | Header bottom border |
| `color.lineDivider` | `#1c2025` | Console column dividers |
| `color.linePill` | `#262a30` | Header pills (level, watching) |
| `color.lineDashed` | `#4a515a` | Empty seat / open slot / dashed avatar |
| `color.linePopover` | `#3a4048` | Popover-on-drawer border, hover border |
| `color.text1` | `#ededef` | Primary text, numbers |
| `color.text2` | `#b4b8bf` | Secondary text, labels, inactive tabs |
| `color.text3` | `#999ea8` | Tertiary text, timestamps, kickers in panels (was `#8b9099`; QA-09, 2026-12-09: 4.5:1 on every felt) |
| `color.textSeatStack` | `#c9cdd3` | Stack text on folded/inactive seats |
| `color.avatarBg` | `#1b1f24` | Avatar fill |
| `color.avatarText` | `#d4d7dc` | Avatar initials |
| `color.seatBorderIn` | `#6b727c` | Desktop avatar border when in the hand |
| `color.seatBorderInPhone` | `#4a515a` | Phone avatar border when in the hand |
| `color.seatPlateBg` | `#101215` | Phone seat plate fill |
| `color.seatPlateBorder` | `#22262c` | Phone seat plate border |
| `color.scrim` | `rgba(5,6,8,0.62)` | Behind dialogs and the paused card |
| `color.scrimMedium` | `rgba(5,6,8,0.55)` | Behind phone sheets |
| `color.scrimLight` | `rgba(5,6,8,0.45)` | Behind desktop drawers |

### 1.2 Status, prize and table

| Token | Value | Use |
|---|---|---|
| `color.warning` | `#e8b45c` | Time pressure (timer <= 5 s), away badge, sitting out, reconnecting |
| `color.warningInk` | `#1a1206` | Text/icon on warning fill |
| `color.warningSurface` | `#241d10` | Reconnecting banner fill |
| `color.warningBorder` | `#5c4a24` | Reconnecting banner border |
| `color.warningText` | `#f5d9a4` | Text on warning surface |
| `color.warningTint` | `rgba(232,180,92,0.08)` | Sitting-out pill fill |
| `color.warningBorderTint` | `rgba(232,180,92,0.40)` | Sitting-out pill border |
| `color.danger` | `#ff6b6b` | Error field border |
| `color.dangerText` | `#ff8a8a` | Destructive text, negative nets, error copy |
| `color.dangerSurface` | `rgba(255,107,107,0.12)` | Danger button fill |
| `color.dangerSurfaceHover` | `rgba(255,107,107,0.18)` | Danger button hover |
| `color.dangerBorder` | `rgba(255,107,107,0.45)` | Danger button border |
| `color.info` | `#8ab4ff` | Info toast icon |
| `color.infoTint` | `rgba(138,180,255,0.14)` | Info toast icon disc |
| `color.prize` | `#f0c86e` | Prize fill (bad beat jackpot, 7-2 bounty, high hand) in every theme |
| `color.prizeInk` | `#1f1704` | Text on prize fill |
| `color.prizeSurface` | `#13110c` | Prize dialog / notice fill |
| `color.prizeBorder` | `rgba(240,200,110,0.45)` | Prize dialog / notice border |
| `color.prizeTint` | `rgba(240,200,110,0.12)` | Bounty pill fill |
| `color.prizeText` | `#f7e3b5` | Text on prize surfaces |
| `color.prizeText2` | `#d9c79c` | Secondary text on prize surfaces |
| `color.prizeNumber` | `#fbf3df` | Jackpot amount |
| `color.cardFaceTop` | `#fbfaf7` | Card face gradient top |
| `color.cardFaceBottom` | `#eeece6` | Card face gradient bottom |
| `color.cardFaceBorder` | `rgba(0,0,0,0.08)` | Card edge |
| `color.suitRed` | `#c8233a` | Hearts (and diamonds in two-colour) |
| `color.suitBlack` | `#15171a` | Spades (and clubs in two-colour) |
| `color.suitDiamond4` | `#1f5fd1` | Diamonds, four-colour deck |
| `color.suitClub4` | `#127a42` | Clubs, four-colour deck |
| `color.suitRedOnDark` | `#ff7a8a` | Red suit glyph in text on dark (logs) |
| `color.slotBorder` | `rgba(255,255,255,0.22)` | Empty board slot (1px dashed) |
| `color.chip` | `#e9e7e1` | Bet chip disc |
| `color.chipRing` | `#15171a` | Bet chip dashed ring |
| `color.betPillBg` | `#0a0b0d` | Bet amount pill on felt: solid (owner, 2026-12-20; it was 28% black) |
| `color.dealerButton` | `#ededef` | Dealer button |
| `color.railGradient` | `linear-gradient(180deg, #4a515a 0%, #262b31 26%, #16191d 100%)` | Table rail |
| `color.frontEdgeGradient` | `linear-gradient(180deg, #656d78, #23272d)` | Raised front-edge bar |
| `color.feltInnerLine` | `rgba(255,255,255,0.13)` | Inner felt arc line |
| `color.consoleGradient` | `linear-gradient(180deg, #171b20, #0f1114)` | Console fill (it was flat `surface1`) |
| `color.seatNameBg` | `rgba(9,11,13,0.72)` | Desktop: the plate under a seat's name and stack, so the rail never runs under the text |
| `color.textSeatFolded` | `#b9bec6` | A folded player's name and stack on that plate |
| `color.player1` to `color.player9` (`...Ring`) | per seat, in `tokens.json` | A colour per player, by seat number: avatar fill and border. White initials (`color.playerInitials`) read at 5:1 on each |

### 1.3 Themes

A theme bundles felt, accent and deck. `data-theme` on the root switches every `theme.*` value. Jade is the default. Accent tints are the accent at fixed alphas.

| Token | jade | oxblood | ink | carbon |
|---|---|---|---|---|
| `theme.*.felt` | `#1a6a50 / #125039 / #0a3024` | `#812a38 / #621d2a / #3a0f18` | `#27559c / #1b3f78 / #0f2549` | `#4a4f59 / #363a42 / #202329` |
| `theme.*.accent` | `#5ee3a1` | `#e8b45c` | `#8ab4ff` | `#ededef` |
| `theme.*.onAccent` | `#04130c` | `#1a1206` | `#061226` | `#0a0b0d` |
| `theme.*.accentHover` | `#7ae9b3` | `#eec27a` | `#a3c4ff` | `#ffffff` |
| `theme.*.accentPressed` | `#4fd093` | `#d9a24a` | `#73a2f5` | `#d4d7dc` |
| `theme.*.accentTint08` | `rgba(94,227,161,0.08)` | `rgba(232,180,92,0.08)` | `rgba(138,180,255,0.08)` | `rgba(237,237,239,0.08)` |
| `theme.*.accentTint10` | `rgba(94,227,161,0.1)` | `rgba(232,180,92,0.1)` | `rgba(138,180,255,0.1)` | `rgba(237,237,239,0.1)` |
| `theme.*.accentTint18` | `rgba(94,227,161,0.18)` | `rgba(232,180,92,0.18)` | `rgba(138,180,255,0.18)` | `rgba(237,237,239,0.18)` |
| `theme.*.accentBorder35` | `rgba(94,227,161,0.35)` | `rgba(232,180,92,0.35)` | `rgba(138,180,255,0.35)` | `rgba(237,237,239,0.35)` |
| `theme.*.accentBorder50` | `rgba(94,227,161,0.5)` | `rgba(232,180,92,0.5)` | `rgba(138,180,255,0.5)` | `rgba(237,237,239,0.5)` |
| `theme.*.focusRing` | `#5ee3a1` | `#e8b45c` | `#8ab4ff` | `#ededef` |
| `theme.*.cardBack` | `#123b30` | `#5a1a24` | `#13284a` | `#1b1d21` |
| `theme.*.cardBackBorder` | `#3f8a70` | `#b0606b` | `#5e84c4` | `#6b727c` |
| `theme.*.potLabel` | `#cfe9dd` | `#f6d3d6` | `#d3e2fb` | `#dfe2e7` |
| `theme.*.winLabel` | `#a5efca` | `#e9b763` | `#bdd5ff` | `#ededef` |
| `theme.*.seatGlow` | `rgba(94,227,161,0.42)` | `rgba(232,180,92,0.42)` | `rgba(138,180,255,0.42)` | `rgba(237,237,239,0.42)` |
| `theme.*.plateActing` | `#203c31` | `#3b3223` | `#283244` | `#3c3e41` |
| `theme.*.roomGradient` | the room behind the table: a tint of the theme fading into `bg` at 78% | | | |
| `theme.*.deck` | `two-colour` | `two-colour` | `four-colour` | `four-colour` |

**Table light (direction 1 of pilot feedback batch 2, owner-approved 2026-12-20):** the felt is lit where the cards lie. Desktop `radial-gradient(ellipse 56% 78% at 50% 66%, felt[0] 0%, felt[1] 52%, felt[2] 100%)`; phone `ellipse 74% 62% at 50% 58%`, felt[1] at 56%. The theme's accent draws a thin line round the felt and inside the metal rail. The acting seat glows (`seatGlow`), and every text on the table keeps 4.5:1 in every theme (`apps/web/e2e/contrast.spec.ts`, measured on the pixels). Accent marks: primary buttons, selected pre-actions, acting seat ring and timer, winner outline, lifted winning cards, links in-focus ring. In Oxblood the accent is amber like `warning`: warning states always carry the clock icon and text, so meaning never depends on hue.

Carbon card-back border is `#6b727c` (the themes board in round 2 showed `#5c626b`, which fails 3:1 against the felt; the token is the corrected value).

### 1.4 Decks

| Deck | Spades | Hearts | Diamonds | Clubs |
|---|---|---|---|---|
| Two-colour | `#15171a` | `#c8233a` | `#c8233a` | `#15171a` |
| Four-colour | `#15171a` | `#c8233a` | `#1f5fd1` | `#127a42` |

Card face: `linear-gradient(180deg, #fbfaf7, #eeece6)`, border 1px `rgba(0,0,0,.08)`, shadow `shadow.card`. Index: rank above suit, top-left; large pip bottom-right. Large index (preference): rank 44/40 700 and suit 34/34 stacked top-left on an 84x118 card, no pip; scale proportionally for other sizes (rank = 0.373 x card height). Back: theme `cardBack` fill, 2px `cardBackBorder`, pattern `repeating-linear-gradient(45deg, transparent 0 6px, rgba(255,255,255,.06) 6px 9px)`.

## 2. Typography

Families: `font.family.sans` = Geist, `font.family.mono` = Geist Mono (SIL OFL 1.1). Root `font-feature-settings: "tnum" 1`. Every number (stacks, pots, bets, timers, blinds, times, hashes) is mono. Minimum size 11px (phone tag only), body never below 13px.

| Style | Family | Size / line | Weight | Tracking | Use |
|---|---|---|---|---|---|
| `display-xl` | sans | 60 / 64 | 600 | -0.03em | Landing h1 desktop |
| `display-l` | sans | 40 / 44 | 600 | -0.03em | Landing h1 phone |
| `title-xl` | sans | 36 / 40 | 600 | -0.02em | Session ended h1 |
| `title-l` | sans | 32 / 38 | 600 | -0.02em | Create table h1 desktop |
| `title-l-phone` | sans | 26 / 32 | 600 | -0.02em | Entry page h1 phone (E2, E5, E7). Derived, pending designer confirmation |
| `title-m` | sans | 22 / 28 | 600 | -0.01em | Console mid-column title, center notes |
| `title-s` | sans | 19 / 24 | 600 | -0.01em | Drawer and dialog titles |
| `title-xs` | sans | 17 / 22 | 600 | 0 | Float panel titles, made-hand label |
| `body-l` | sans | 18 / 28 | 400 | 0 | Landing lead |
| `body` | sans | 15 / 22 | 400 | 0 | Default body, rows, buttons(600) |
| `body-s` | sans | 14 / 20 | 400 | 0 | Secondary text, captions, rule lines |
| `caption` | sans | 13 / 18 | 400 | 0 | Sub-labels, labels(500) |
| `micro` | sans | 12 / 16 | 500 | 0 | Tags, chips small |
| `overline` | sans | 12 / 16 | 600 | 0.14em uppercase | Kickers, POT label, section headers (0.12em) |
| `seat-name` | sans | 14 / 18 | 500 | 0 | Desktop seat name |
| `seat-name-phone` | sans | 13 / 15 | 500 | 0 | Phone plate name |
| `num-hero` | mono | 46 / 50 | 500 | -0.03em | Raise amount |
| `num-pot` | mono | 34 / 38 | 500 | 0 | Pot / result amount desktop |
| `num-pot-phone` | mono | 30 / 34 | 500 | 0 | Pot phone (result 28/32) |
| `num-stack` | mono | 32 / 36 | 500 | -0.02em | Your stack desktop |
| `num-stack-phone` | mono | 26 / 30 | 500 | 0 | Your stack phone |
| `num-l` | mono | 20 / 24 | 500 | 0 | Stat tiles |
| `num-seat` | mono | 15 / 18 | 500 | 0 | Desktop seat stack, table numbers |
| `num-seat-phone` | mono | 14 / 17 | 600 | 0 | Phone plate stack |
| `num-bet` | mono | 22 / 28 | 700 | -0.02em | Bet pill desktop |
| `num-bet-phone` | mono | 18 / 20 | 700 | -0.05em | Bet pill phone (17 / 18 where it hangs from an edge) |
| `num-s` | mono | 13 / 18 | 500 | 0 | Timer pill, times, hashes |
| `kbd` | mono | 12 / 18 | 500 | 0 | Key hints (border 1px currentColor, radius 4, padding 0 6, opacity .7) |
| `card-rank-xl` | sans | 38 / 34 | 600 | -0.02em | Your cards desktop 104x146 (suit 25, pip 50) |
| `card-rank-l` | sans | 30 / 27 | 600 | -0.02em | Board desktop 84x118 (suit 20, pip 40) |
| `card-rank-m` | sans | 24 / 21 | 600 | -0.02em | Your cards phone 64x90 (suit 16, pip 30) |
| `card-rank-s` | sans | 22 / 19 | 600 | -0.02em | Board phone 60x86 (suit 15, pip 28) |

## 3. Spacing, layout and breakpoints

### 3.1 Spacing scale

| Token | px |
|---|---|
| `space.0` | 0 |
| `space.1` | 2 |
| `space.2` | 4 |
| `space.3` | 6 |
| `space.4` | 8 |
| `space.5` | 10 |
| `space.6` | 12 |
| `space.7` | 14 |
| `space.8` | 16 |
| `space.10` | 20 |
| `space.12` | 24 |
| `space.14` | 28 |
| `space.16` | 32 |
| `space.20` | 40 |
| `space.24` | 48 |
| `space.28` | 56 |
| `space.32` | 64 |

Inside panels: 24px horizontal padding desktop drawers, 16px phone sheets, 20px docked panel, 16px float panel. Rows: min-height 52 with 6px vertical padding and a 1px `line` bottom border. Section headers: overline 12/600, tracking .12em, `text3`, 20px above, 8px below.

### 3.2 Breakpoints

| Name | Viewport width | Layout |
|---|---|---|
| phone | 0-767 |  |
| tablet | 768-1279 | use phone layout scaled to width, max 600 centered |
| desktop | 1280-1655 | chat/log overlay |
| desktopWide | >=1656 | chat/log docked, panel 360 |

**Stage scaling.** The table is designed on fixed stages: desktop 1440x900, phone 390x844. Desktop 1280-1655: scale the whole stage by `min(vw/1440, vh/900)` (minimum 0.889 at 1280) and centre it; chat and hand log float (400x548, right 20, top 72) and never cover the console; if the acting seat lies under the float panel it collapses to the rail (56x168, left 1372, top 72) until the action moves on. Desktop >= 1656: the panel docks right at 360px full height under the header; the 1440x900 stage is centred in the remaining `vw-360` at scale `min(1, (vw-360)/1440, (vh)/900)`. Phone 360-767: scale the 390x844 stage by `vw/390` (0.923 at 360), letterbox vertically. **Short and narrow phone screens (QA-12, owner 2026-12-10):** every console target stays at least 44x44 pt. When the stage would scale below 1, the header and console become their own layer and never scale below their designed size (the console's smallest targets are 44, so it doesn't scale at all); as the window gets shorter: (1) the gap under the console shrinks from 24 to 8 (SPEC-GAP); (2) the console compresses by up to 30 px: the hero cards shrink (88 to 58 tall) with the hand info beside them, the time bank rises to the info row, and every block below moves up (SPEC-GAP); (3) only then does the table area shrink, and it only needs y 80 to 481 (from just above the rail), fitted and centred between the header and the console. Narrower than 390, the console takes the window width less 4 px each side and reflows: rows are edge-anchored, the −/+ and amount stay centred, the slider curve is redrawn for its box, and the presets and action buttons get narrower (no target below 44). Sheets and notices sit on the header-and-console layer, docked to its bottom and as wide as the console. Animations to and from your seat fly to your cards in the console. If the table area would fall below 0.4 (a phone held sideways), the whole stage scales as before. Tablet 768-1279: phone stage, max scale 1.54, centred.

### 3.3 Desktop stage geometry (1440x900)

| Element | Geometry |
|---|---|
| header | `{"height": 60, "padX": [28, 20], "gap": 16}` |
| rail | `{"left": 120, "top": 120, "width": 1200, "height": 480, "radius": "600px 600px 0 0 / 480px 480px 0 0"}` |
| felt | `{"left": 136, "top": 136, "width": 1168, "height": 464, "radius": "584px 584px 0 0 / 464px 464px 0 0"}` |
| feltInnerLine | `{"left": 320, "top": 290, "width": 800, "height": 310}` |
| frontEdge | `{"left": 96, "top": 596, "width": 1248, "height": 12, "radius": 6}` |
| pot | `{"centerX": 720, "centerY": 296}` |
| board | `{"left": 490, "top": 356, "card": [84, 118], "gap": 10}` |
| doubleBoard | `{"left": 524, "rows": [340, 452], "card": [72, 100], "gap": 8, "labelLeft": 372, "labelWidth": 136}` |
| seatCenters | `{"2": [94, 496], "3": [191, 318], "4": [367, 183], "5": [597, 109], "6": [843, 109], "7": [1073, 183], "8": [1249, 318], "9": [1346, 496]}` |
| seatBox | `{"width": 128, "offsetX": -64, "offsetY": -28}` |
| console | `{"left": 120, "top": 628, "width": 1200, "height": 248, "radius": 20, "columns": {"left": [28, 364], "mid": [420, 780], "right": [836, 1172]}, "dividersX": [392, 808]}` |
| actionSlots | `{"left": 836, "top": 64, "width": 336, "count": 3, "gap": 8, "height": 72}` (was top 26, height 120: the outlined action buttons, owner-approved 2026-12-06, centred on the hole cards; derived, pending designer confirmation) |
| timeBank | `{"left": 836, "top": 148, "width": 336, "height": 52}` (was top 166: 12 under the action row; derived, pending designer confirmation) |
| drawer | `{"width": 440}` |
| float | `{"width": 400, "height": 548, "right": 20, "top": 72}` |
| docked | `{"width": 360}` |
| rail-collapsed | `{"left": 1372, "top": 72, "width": 56, "height": 168}` |

Seat centres are avatar centres; the seat box is 128 wide starting at `x-64, y-28`. Seat 1 is always you, rendered as the console.

### 3.4 Phone stage geometry (390x844)

| Element | Geometry |
|---|---|
| header | `{"height": 56}` |
| rail | `{"left": 16, "top": 84, "width": 358, "height": 392, "radius": "120px 120px 0 0"}` |
| felt | `{"left": 26, "top": 94, "width": 338, "height": 382, "radius": "110px 110px 0 0"}` |
| frontEdge | `{"left": 8, "top": 472, "width": 374, "height": 9, "radius": 5}` |
| pot | `{"centerX": 195, "centerY": 276}` |
| board | `{"left": 33, "top": 356, "card": [60, 86], "gap": 6}` |
| doubleBoard | `{"left": 70, "rows": [348, 412], "card": [53, 60], "gap": 5, "tagLeft": 36}` |
| plateCenters | `{"4": [50, 126], "5": [148, 126], "6": [242, 126], "7": [340, 126], "3": [50, 218], "2": [50, 310], "8": [340, 218], "9": [340, 310]}` |
| plate | `{"width": 80, "height": 72, "radius": 14}` |
| console | `{"left": 8, "top": 490, "width": 374, "height": 330, "radius": 20}` |
| actionRow | `{"left": 12, "top": 264, "width": 350, "count": 3, "gap": 8, "height": 56}` |
| sheet | `{"top": 44, "radius": 24, "handle": [36, 4]}` |

## 4. Radius, border, shadow, elevation, z-index

| Token | px | Used by |
|---|---|---|
| `radius.kbd` | 4 | kbd hint |
| `radius.tag` | 6 | tags |
| `radius.slot-phone` | 7 | phone empty slot, phone cards |
| `radius.seg-item` | 8 | segment item |
| `radius.card` | 9 | board and hole cards |
| `radius.control` | 10 | buttons, fields, icon buttons |
| `radius.seg-track` | 11 | segmented track |
| `radius.panel-s` | 12 | toasts, list cards, settle rows |
| `radius.button-l` | 14 | large buttons (phone actions), plates |
| `radius.plate` | 14 | phone seat plate |
| `radius.card-l` | 16 | pre-action desktop, float panel, popovers, cards on pages |
| `radius.dialog` | 20 | dialogs, console |
| `radius.sheet` | 24 | sheets (top corners) |
| `radius.pill` | 999 | pills, chips, avatars |

Borders: `border.hairline` 1px (default), `border.medium` 1.5px (selected pre-action legacy, phone dashed plate, theme card off is 1px / on 2px), `border.strong` 2px (selected cards, avatar ring, card back).

| Token | Value |
|---|---|
| `shadow.card` | `inset 0 1px 0 #fff, 0 8px 18px rgba(0,0,0,0.45)` |
| `shadow.cardLift` | `0 0 0 2px var(--accent), 0 16px 26px rgba(0,0,0,0.55)` |
| `shadow.avatar` | `0 8px 18px rgba(0,0,0,0.45)` |
| `shadow.plate` | `0 6px 14px rgba(0,0,0,0.4)` |
| `shadow.plateActing` | `0 0 0 3px var(--accent-tint-18), 0 6px 14px rgba(0,0,0,0.4)` |
| `shadow.rail` | `inset 0 1px 0 rgba(255,255,255,0.15), 0 28px 70px rgba(0,0,0,0.55)` |
| `shadow.felt` | `inset 0 3px 12px rgba(0,0,0,0.6)` |
| `shadow.console` | `inset 0 1px 0 rgba(255,255,255,0.04)` |
| `shadow.popover` | `0 24px 60px rgba(0,0,0,0.6)` |
| `shadow.dialog` | `0 30px 80px rgba(0,0,0,0.7)` |
| `shadow.drawer` | `-24px 0 60px rgba(0,0,0,0.5)` |
| `shadow.sheet` | `0 -20px 50px rgba(0,0,0,0.5)` |
| `shadow.toast` | `0 16px 40px rgba(0,0,0,0.5)` |
| `shadow.float` | `0 24px 60px rgba(0,0,0,0.55)` |
| `shadow.reaction` | `0 10px 24px rgba(0,0,0,0.5)` |
| `shadow.focus` | `0 0 0 2px #0a0b0d, 0 0 0 4px var(--focus-ring)` |

| Elevation | Layers |
|---|---|
| 0 | table and felt |
| 1 | seats, board, pot, console |
| 2 | bets, chips in flight, reactions |
| 3 | banners, toasts, float panels |
| 4 | popover, menu |
| 5 | drawer, sheet (with scrim) |
| 6 | dialog (with scrim) |

| z token | z-index |
|---|---|
| `z.table` | 0 |
| `z.felt` | 1 |
| `z.board` | 10 |
| `z.seat` | 20 |
| `z.bet` | 30 |
| `z.chipFlight` | 35 |
| `z.reaction` | 40 |
| `z.console` | 50 |
| `z.banner` | 60 |
| `z.float` | 65 |
| `z.dockedPanel` | 65 |
| `z.popover` | 70 |
| `z.scrim` | 75 |
| `z.drawer` | 80 |
| `z.sheet` | 80 |
| `z.dialog` | 90 |
| `z.toast` | 100 |

## 5. Iconography

24x24 viewBox, `fill: none`, `stroke: currentColor`, stroke-width 1.7 (2-3 inside small filled discs), round caps and joins. Sizes: 13, 15, 16, 18, 20 (default), 22, 24, 26. Icons inherit text colour; never colour an icon as the only signal. The mark (Hole Cards) is in `icons/`.

| Name | SVG (inside `<svg viewBox="0 0 24 24">`) |
|---|---|
| `ledger` | `<rect x="4" y="3" width="16" height="18" rx="2.5"></rect><path d="M8 8h8M8 12h8M8 16h5"></path>` |
| `log` | `<path d="M4 6h16M4 12h16M4 18h10"></path>` |
| `chat` | `<path d="M4 5h16v11H9l-5 4z"></path>` |
| `more` | `<circle cx="5" cy="12" r="1.3"></circle><circle cx="12" cy="12" r="1.3"></circle><circle cx="19" cy="12" r="1.3"></circle>` |
| `menu` | `<path d="M4 7h16M4 12h16M4 17h16"></path>` |
| `plus` | `<path d="M12 5v14M5 12h14"></path>` |
| `check` | `<path d="M5 12.5l4.5 4.5L19 7.5"></path>` |
| `x` | `<path d="M6 6l12 12M18 6L6 18"></path>` |
| `copy` | `<rect x="8" y="8" width="12" height="12" rx="2.5"></rect><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"></path>` |
| `link` | `<path d="M10 14a4 4 0 005.66 0l3-3a4 4 0 00-5.66-5.66l-1 1"></path><path d="M14 10a4 4 0 00-5.66 0l-3 3a4 4 0 005.66 5.66l1-1"></path>` |
| `clock` | `<circle cx="12" cy="12" r="8.5"></circle><path d="M12 7.5v5l3 2"></path>` |
| `pause` | `<path d="M9 6v12M15 6v12"></path>` |
| `play` | `<path d="M8 5.5v13l10.5-6.5z"></path>` |
| `shuffle` | `<path d="M4 7h3.5c2 0 3 1 4.5 3.5S15 15 17 15h3M4 17h3.5c1.4 0 2.3-.5 3.1-1.5M14.4 8.5C15.2 7.5 16 7 17 7h3M17.5 4.5L20 7l-2.5 2.5M17.5 12.5L20 15l-2.5 2.5"></path>` |
| `settings` | `<circle cx="12" cy="12" r="3"></circle><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"></path>` |
| `wifi` | `<path d="M4 9.5a12 12 0 0116 0M7 13a7.5 7.5 0 0110 0M10 16.5a3 3 0 014 0"></path><circle cx="12" cy="19.5" r=".8"></circle>` |
| `user` | `<circle cx="12" cy="8.5" r="3.5"></circle><path d="M5 20c1-3.5 3.8-5 7-5s6 1.5 7 5"></path>` |
| `door` | `<path d="M14 4h4v16h-4M10 8l-4 4 4 4M6 12h9"></path>` |
| `chevdown` | `<path d="M6 9.5l6 6 6-6"></path>` |
| `chevup` | `<path d="M6 14.5l6-6 6 6"></path>` |
| `eye` | `<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"></path><circle cx="12" cy="12" r="3"></circle>` |
| `bomb` | `<circle cx="11" cy="14" r="6.5"></circle><path d="M15.5 9.5l2-2M17.5 4v1.5M20 6.5h-1.5"></path>` |
| `trophy` | `<path d="M8 4h8v5a4 4 0 01-8 0zM8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8.5 20h7M10 17h4"></path>` |
| `shield` | `<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"></path><path d="M9 12l2 2 4-4"></path>` |
| `power` | `<path d="M12 3v8"></path><path d="M6.5 7a7.5 7.5 0 1011 0"></path>` |
| `send` | `<path d="M4.5 12L20 4.5 15 20l-3.2-6.3z"></path><path d="M11.8 13.7L20 4.5"></path>` |
| `smile` | `<circle cx="12" cy="12" r="8.5"></circle><path d="M8.5 14c.8 1.3 2 2 3.5 2s2.7-.7 3.5-2"></path><circle cx="9.5" cy="10" r=".9" fill="currentColor"></circle><circle cx="14.5" cy="10" r=".9" fill="currentColor"></circle>` |
| `download` | `<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14"></path>` |
| `edit` | `<path d="M4 20h4L19 9l-4-4L4 16z"></path><path d="M13.5 6.5l4 4"></path>` |
| `mute` | `<path d="M4 5h16v11H9l-5 4z"></path><path d="M3 3l18 18"></path>` |
| `crown` | `<path d="M4 18h16M5 15l-1-8 5 4 3-6 3 6 5-4-1 8z"></path>` |
| `trash` | `<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"></path>` |
| `lock` | `<rect x="5" y="11" width="14" height="9" rx="2"></rect><path d="M8 11V8a4 4 0 018 0v3"></path>` |
| `spark` | `<path d="M12 3v4M12 17v4M3 12h4M17 12h4"></path>` |

## 6. Motion

| Duration token | ms |
|---|---|
| `motion.duration.instant` | 0 |
| `motion.duration.xs` | 80 |
| `motion.duration.s` | 120 |
| `motion.duration.m` | 200 |
| `motion.duration.l` | 320 |
| `motion.duration.xl` | 480 |
| `motion.duration.deal` | 260 |
| `motion.duration.flip` | 300 |
| `motion.duration.chips` | 420 |
| `motion.duration.toastHold` | 4000 |
| `motion.duration.reactionHold` | 2600 |
| `motion.duration.bannerHold` | 2000 |
| `motion.duration.rittPause` | 800 |
| `motion.duration.runoutPause` | 2500 (owner, 2026-12-20; §6.1) |

| Easing token | Curve |
|---|---|
| `motion.easing.standard` | `cubic-bezier(0.2, 0, 0, 1)` |
| `motion.easing.enter` | `cubic-bezier(0, 0, 0.2, 1)` |
| `motion.easing.exit` | `cubic-bezier(0.4, 0, 1, 1)` |
| `motion.easing.spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` |
| `motion.easing.linear` | `linear` |

Animation speed preference multiplies every duration: Off = reduced-motion behaviour, Normal x1, Fast x0.6. `prefers-reduced-motion: reduce` forces Off. Timers are information, not decoration: their progress always updates.

Table moments are planned from each server snapshot (`lib/cuePlan.ts`) and played by `lib/motion.ts` (GSAP with the token curves, ADR 0004): the board deal and flip, the hole-card deal, bets and the gather with the pot counting up, chips to the winner with the stack counting up, the showdown order, your hand improving, folds, your turn and the dealer button (owner-approved animations 1-9, 2026-12-06). Nothing waits on an animation: buttons are live from the first frame (a Playwright test acts mid-animation). What gives players time to follow the hand is the pace (§6.1), not the animations.

| Animation | Trigger | Property | Duration (ms) | Easing | Delay / stagger | Reduced motion |
|---|---|---|---|---|---|---|
| Deal hole card | hand start | transform translate from dealer button to seat (+ rotate 0) | 260 deal | enter | 60 ms per card, clockwise from small blind | Appear in place, opacity 0→1 120 ms |
| Your hole cards | deal reaches you | translateY 24→0, opacity 0→1 | 260 | enter | 60 ms between your cards | Opacity 120 ms |
| Board flop / turn / river | street dealt | drops 16 px into its slot (260 deal, enter), then turns face up: narrows to its edge over a card back and widens face up | 260 deal + 300 flip | enter / standard | flop 90 ms per card | Opacity 120 ms |
| Bet chip to bet spot | bet/call/raise | translate seat → bet pill position, pill amount counts up | 200 m | standard | - | Pill appears |
| Bet lands | chips reach the bet spot | the pill settles from 108% (116% for a raise or an all in); an all in sends three chips, 40 ms apart | 200 m | standard | as the chips land | None |
| Seat lit | a turn starts, or the table rests on an action | the glow behind the seat fades in | 200 m | standard | - | Instant |
| Winner named | result | the pot's amount glows once, then keeps a quiet glow | 480 xl | standard | - | Glow without the pulse |
| Gather to pot | street ends | bet pills translate to pot centre, pot number counts up | 320 l | standard | 40 ms per seat | Pot updates |
| Chips to winner | pot awarded | 3 chips translate pot → winner stack along a straight line; the stack counts up over the flight and the +amount pill appears as they land | 420 chips | standard | 40 ms per chip; split pots run in parallel | Stack + pill update |
| Winning cards lift | showdown result | translateY 0→-12 (board/console), -8 (seat), outline 2px accent | 200 m | standard | after result label, 0 | Outline only |
| Unused cards dim | showdown result | darken: filter brightness 1→0.42, saturate 1→0.55 (solid card; second-review finding 1) | 200 m | standard | with lift | Instant |
| Fold | player folds | seat opacity 1→0.38; card backs fly to muck (centre) 200 ms; your own cards slide down 24 and fade, then settle back dimmed (120) | 200 m | exit | - | Opacity only |
| Your hand improves | your ranking changes during a hand | the ranking badge settles in from scale 0.96 with its new text; newly highlighted cards lift | 120 s | standard | - | Instant swap |
| Dealer button | new hand | glides from the last dealer's seat to the new one (to or from your own seat it appears) | 200 m | standard | - | Moves instantly |
| Timer ring | turn starts | stroke-dasharray 207→0 over action time | = action time | linear | - | Same (information) |
| Timer warning | <= 5 s left | ring + pill colour accent→warning, pill pulse scale 1→1.06→1 | 200 + 1000 loop | standard | - | Colour change only |
| Pre-action toggle | tap/press | background + border colour, check icon scale 0.6→1 | 120 s | standard | - | Colour only |
| Your turn | action reaches you | pre-action slots cross-fade into Fold/Call/Raise in the same boxes; top timer bar starts | 120 s | standard | - | Instant swap |
| Segment / tab switch | select | selected background slides to new item | 120 s | standard | - | Instant |
| Toast | event | enter translateY -8→0 + opacity; exit opacity | 200 / 120 | enter / exit | hold 4000 (errors persist) | Opacity only |
| Action banner | every action | opacity + translateY -4→0, hold, fade | 200 | enter | hold 2000; new action replaces | Opacity only |
| Popover / menu | open | opacity 0→1, translateY -4→0 | 120 s | enter | - | Opacity |
| Drawer | open / close | translateX 100%→0 / back; scrim opacity | 320 / 200 | enter / exit | - | Opacity 120 ms |
| Sheet (phone) | open / close | translateY 100%→0 / back; scrim opacity | 320 / 200 | enter / exit | drag to dismiss past 30% height | Opacity 120 ms |
| Dialog | open / close | opacity + scale 0.96→1 | 200 / 120 | enter / exit | - | Opacity |
| Float panel ↔ rail | acting seat under panel | width 400→56, content fades | 200 m | standard | - | Instant |
| Reaction bubble | reaction received | scale 0.6→1 + opacity; hold; fade | 320 l | spring | hold 2600 | Opacity, no scale |
| Seat request pending | request open | dashed ring opacity 1→0.5→1 | 1600 loop | standard | - | Static |
| Reconnecting spinner | disconnected | rotate 360 | 900 loop | linear | - | Static icon |
| All-in runout | betting closed, streets to come | the server deals one street at a time (flop together, then turn, then river), each with the board deal and flip; everyone sees each street at the same moment | 260 deal + 300 flip | standard | §6.1 | Instant reveal with a short fade |
| Run it twice second board | after run 1 dealt | run 2 board deals with flip | 300 flip | standard | §6.1, as run 1 | Opacity |
| Rabbit cards | rabbit hunt | flip at 0.55 opacity with dashed outline | 300 flip | standard | 90 ms between | Opacity |
| Prize moment (jackpot / high hand) | trigger | dialog scale 0.9→1 + gold glow ring 0→6px | 480 xl | spring | - | Opacity 200 |
| Reconnect / paused card | state change | opacity + scale 0.96→1; scrim | 200 | enter | - | Opacity |

### 6.1 Pace (owner, 2026-12-20)

How long the table rests on each moment, kept by the server and the same for everyone (`PACE_TIMES`,
`packages/protocol/src/pace.ts`). A player's clock starts only after the rest, and after the cards are face up. Reduced
motion and the personal animation speed never shorten these times: they are for understanding, not decoration.

| Moment | Relaxed | Normal | Fast |
|---|---|---|---|
| After a fold / check / call | 0.75 / 0.9 / 1.2 s | 0.5 / 0.6 / 0.8 s | 0.3 / 0.35 / 0.5 s |
| After a bet, a raise or any all in | 1.5 s | 1.0 s | 0.6 s |
| All in: the bets in, before the first street; then street to street | 2.5 / 3.5 s | 1.5 / 2.5 s | 1.0 / 1.5 s |
| The runout's last card face up, before the hands or the winner | 2.0 s | 1.5 s | 0.9 s |
| Between two shown hands; after the last one, before the winner | 0.7 / 0.9 s | 0.5 / 0.6 s | 0.3 / 0.4 s |
| The winner named, before the next deal: showdown / everyone folded | 7 / 5.5 s | 5 / 4 s | 3.5 / 2.5 s |

During the rest after an action, the player who acted stays lit (the acting ring or plate, without a timer) and the
console says what they did ("Maya raises to 60"). Bets stay out until the rest is over, then they are gathered.

## 7. Accessibility

### 7.1 Contrast (WCAG 2.2 AA: 4.5 text, 3.0 large text and non-text)

| Pair | Foreground | Background | Ratio | Pass |
|---|---|---|---|---|
| text1 on bg | `#ededef` | `#0a0b0d` | 16.84 | AA |
| text2 on bg | `#b4b8bf` | `#0a0b0d` | 9.89 | AA |
| text3 on bg | `#999ea8` | `#0a0b0d` | 7.32 | AA |
| text1 on surface2 | `#ededef` | `#15181c` | 15.23 | AA |
| text2 on surface2 | `#b4b8bf` | `#15181c` | 8.95 | AA |
| text3 on surface2 | `#999ea8` | `#15181c` | 6.62 | AA |
| text2 on panel | `#b4b8bf` | `#101215` | 9.42 | AA |
| text3 on panel | `#999ea8` | `#101215` | 6.98 | AA |
| suitRed on card | `#c8233a` | `#eeece6` | 4.73 | AA |
| suitBlack on card | `#15171a` | `#eeece6` | 15.2 | AA |
| suitDiamond4 on card | `#1f5fd1` | `#eeece6` | 4.92 | AA |
| suitClub4 on card | `#127a42` | `#eeece6` | 4.57 | AA |
| warning on bg | `#e8b45c` | `#0a0b0d` | 10.42 | AA |
| warningText on warningSurface | `#f5d9a4` | `#241d10` | 12.19 | AA |
| dangerText on bg | `#ff8a8a` | `#0a0b0d` | 8.68 | AA |
| prizeInk on prize | `#1f1704` | `#f0c86e` | 11.16 | AA |
| prize on prizeSurface | `#f0c86e` | `#13110c` | 11.85 | AA |
| suitRedOnDark on surface2 | `#ff7a8a` | `#15181c` | 7.13 | AA |
| text1 on felt jade | `#ededef` | `#0e2a22` | 13.08 | AA |
| onAccent on accent (jade) | `#04130c` | `#5ee3a1` | 11.76 | AA |
| accent on bg (jade) | `#5ee3a1` | `#0a0b0d` | 12.17 | AA |
| potLabel on felt (jade) | `#9fbfb2` | `#0e2a22` | 7.7 | AA |
| text1 on felt (jade) | `#ededef` | `#0e2a22` | 13.08 | AA |
| cardBackBorder vs felt (jade, non-text 3:1) | `#3f8a70` | `#0e2a22` | 3.7 | 3:1 non-text |
| onAccent on accent (oxblood) | `#1a1206` | `#e8b45c` | 9.81 | AA |
| accent on bg (oxblood) | `#e8b45c` | `#0a0b0d` | 10.42 | AA |
| potLabel on felt (oxblood) | `#d2a9ae` | `#34111a` | 8.08 | AA |
| text1 on felt (oxblood) | `#ededef` | `#34111a` | 14.47 | AA |
| cardBackBorder vs felt (oxblood, non-text 3:1) | `#b0606b` | `#34111a` | 3.81 | 3:1 non-text |
| onAccent on accent (ink) | `#061226` | `#8ab4ff` | 8.96 | AA |
| accent on bg (ink) | `#8ab4ff` | `#0a0b0d` | 9.43 | AA |
| potLabel on felt (ink) | `#a8bcdc` | `#122544` | 7.93 | AA |
| text1 on felt (ink) | `#ededef` | `#122544` | 13.07 | AA |
| cardBackBorder vs felt (ink, non-text 3:1) | `#5e84c4` | `#122544` | 4.06 | 3:1 non-text |
| onAccent on accent (carbon) | `#0a0b0d` | `#ededef` | 16.84 | AA |
| accent on bg (carbon) | `#ededef` | `#0a0b0d` | 16.84 | AA |
| potLabel on felt (carbon) | `#a9adb4` | `#17181c` | 7.88 | AA |
| text1 on felt (carbon) | `#ededef` | `#17181c` | 15.17 | AA |
| cardBackBorder vs felt (carbon, non-text 3:1) | `#6b727c` | `#17181c` | 3.65 | 3:1 non-text |

Inactive (by design, exempt as inactive UI): folded seats at opacity 0.38, unused board cards at 0.32, disabled controls at 0.4. Each still carries its state in the accessible name.

### 7.2 Rules

- **Targets:** every interactive element has a 44x44 hit area. Visual sizes below 44 (chips 32, Record payment 30-32, close in toasts 36, phone tags) extend their hit area with a transparent `::after { inset: -6px }` (or equivalent) without changing layout. Controls that sit side by side (segmented options and tabs 32-36, switches 26, the entry logo link 28) extend only vertically, to 44, so a hit area never overlaps a neighbour (Taste finding 4, owner-approved 2026-12-06).
- **Focus:** `:focus-visible` uses `shadow.focus` (2px `bg` gap + 2px theme accent) on every control; never remove outlines without this replacement. Focus order follows visual order: header, table (seats in seat order), console, panels.
- **Suits:** glyph always present; colour reinforces. Four-colour deck and large index are user preferences.
- **Colour never alone:** nets carry +/− signs; warning states carry the clock icon; selected toggles carry a check; folded seats carry "folded" in their name; winner seats carry the +amount pill.
- **Timers:** always shown as text (0:18) as well as the ring/bar. Your-turn alert (NEW) adds sound and tab-title change; screen readers get an assertive live message "Your turn, 20 seconds".
- **Live regions:** action banner and pot changes `role=status` polite; toasts polite (errors `role=alert`); seat requests for hosts polite; your turn assertive. One message per event, no duplicates.
- **Names:** seats `"{name}, {stack}, {state}"` (e.g. "Maya, 356, acting, 18 seconds left"); cards `"Ace of hearts"`; board `"Board: King of hearts, 9 of spades, 4 of diamonds"`; empty seat `"Seat 4, open. Sit here"`.
- **Reduced motion:** see the Motion table; no parallax, no looping pulses, no flips.
- **Zoom:** layouts hold to 200% browser zoom via stage scaling; text in panels reflows (panels are not scaled).

### 7.3 Keyboard

| Context | Keys |
|---|---|
| Your turn | F fold · K check · C call · R bet or raise (focus moves to amount) · Enter confirm · Esc cancel. K is the only key that checks; C never checks. Pre-actions: A always means "Call any". The middle button's key label follows its label: Check shows K, Call shows C. |
| Raise amount | ←/→ or −/+ ±1 BB · PageDown/PageUp previous/next preset · Home min · End max (pot in PLO, all-in in NLH) |
| Pre-actions (no bet) | F Check/Fold · K Check · A Call any |
| Pre-actions (facing bet) | F Fold · C Call N · A Call any |
| Run it twice vote | 2 twice · 1 once |
| Pineapple discard | 1 / 2 / 3 select card · D discard |
| Show cards | (buttons) Tab / Enter |
| Sitting out | Enter sit back in |
| Anywhere | Esc closes the top panel/dialog · ? opens the shortcut sheet (SPEC-GAP: sheet not designed) |
| Segmented / tabs / radio cards | ←/→ moves selection |

## 8. Wording

### 8.1 The same words on both layouts (Taste findings 13, 15, 16; owner rule 2026-12-08)

- **One label everywhere:** a control, title or message says the same words on desktop and phone.
- **Check at 390 px:** if the full label doesn't fit at the phone frame's 390 px, shorten it on both layouts,
  never on one.
- **Locked by tests:** the key labels are pinned by exact text checks (`apps/web/e2e/labels.spec.ts`). A wording
  change updates that list in the same PR.
- **Aligned on 2026-12-08:** these used to be shortened on phones, and each full label fits at 390 px:

  | Screen | Label on both layouts |
  |---|---|
  | S3 | Edit buy-in |
  | S4 | Shuffle seats |
  | H3 | Run it twice / Run it once |
  | H6 | Show both (Show all with more cards); the single cards "A♥" on both (accessible name "Show Ace of hearts") |
  | V1 | ½ pot 70, ¾ pot 95 |
  | E1 | The lede: "Play money, real friends. Create a table, send the link, deal. No download. Friends join with just a link." (owner, 2026-12-09: hosting needs an account, joining doesn't) |
- **Not a wording difference:** S4's invite link has a text button "Copy" beside it on desktop and an icon button
  on phones. The icon's accessible name is "Copy invite link".

### 8.2 Exceptions

| Screen | Desktop | Phone | Why |
|---|---|---|---|
| E2 Create table (and A2) | "Create table" | "Create table · NLH 1/2" | The phone button carries the summary (game and blinds) that desktop shows in its side panel (owner, 2026-12-08). |
| V1, V1b and every action panel: the time bank | "Time bank +30s" | "+30s" | The phone's 72 px button can't hold the full label at 390 px (it wraps and clips). Accessible name "Use time bank, +30s" on both (owner, 2026-12-09). |

### 8.3 Hand names (owner, table approved 2026-12-17)
Wherever a made hand is drawn (your own hand, the showdown, the hand log and live log, the high hand, the jackpot, chat
notices, the ledger timeline), its name is short and its ranks are written as on the cards, ten as 10 (owner, 2026-12-20; it was T):

| Hand | Drawn | Spoken (accessible name) |
|---|---|---|
| High card | High Card (K) | High card, king |
| Pair | Pair of A | Pair of aces |
| Two pair (the higher first) | Two Pair (A, 8) | Two pair, aces and eights |
| Three of a kind | Three of a Kind (Q) | Three of a kind, queens |
| Straight (its top card; A-2-3-4-5 is **Straight (5)**) | Straight (10) | Straight, ten high |
| Flush | Flush (A) | Flush, ace high |
| Full house (the three first) | Full House (K, 5) | Full house, kings full of fives |
| Four of a kind | Four of a Kind (9) | Four of a kind, nines |
| Straight flush | Straight Flush (9) | Straight flush, nine high |
| Royal flush | Royal Flush | Royal flush |
| Kicker | A kicker | Ace kicker |
| Two boards | Board 1 · Pair of 8 (phone: B1 · Pair of 8) | Board 1: Pair of eights |
| Two runs | Run 2 · Straight (K) | Run 2: Straight, king high |
| In a sentence | Flush (A) beats your Pair of K. | Flush, ace high beats your pair of kings. |

The engine, the event log and the server keep the full words; `ui/HandText.tsx` draws the short ones (`shortHandText`,
`packages/engine/src/handText.ts`) and leaves the full ones to screen readers. A name never breaks before its brackets.
Where a screen's spec quotes the full words, this table wins.
