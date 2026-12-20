# design.md — Vegas

> **For anything visual, the Counter design system in [`docs/design-system/`](design-system/README.md) is the source of truth** (adopted 2026-12-04, built on `feat/counter-ui`). It specifies every screen, component, token and asset; where this brief and the design system differ, the design system wins.
>
> This brief keeps what the design system does not cover: the principles (§1), the information architecture (§2), the table states (§6), the visual QA matrix (§7) and the history behind earlier decisions. Sections §3 (layout), §4 (table anatomy), §5 (screens) and §8 (themes and tokens) describe the earlier classic-red design and are kept for history only.
>
> UI/UX design brief. Requirements: `PRD.md` §8.15 (`UI-*`) and the feature sections it links. Rules for what may appear on the table: `security.md` §1 (INV-8, INV-9) and §7.
> Tags: `[C]` confirmed by the owner, `[D]` derived, `[A]` assumption (a starting point for design iteration).

### Where things live now

| Need | Read |
|---|---|
| Developer rules (tokens only, never invent styles, `// SPEC-GAP:`) | [`design-system/README.md`](design-system/README.md) |
| Colour, type, spacing, radii, shadows, motion, stage geometry, accessibility | [`design-system/foundations.md`](design-system/foundations.md), [`design-system/tokens.json`](design-system/tokens.json) (generated into `apps/web/src/styles/tokens.css` / `tokens.ts` by `pnpm tokens`) |
| Components (anatomy, sizes, states, behaviour) | [`design-system/components/`](design-system/components/) |
| Screens: S (table), H (hand moments), V (variants), P (panels), E (entry) | [`design-system/screens/`](design-system/screens/) with the frame PNGs in [`design-system/reference/`](design-system/reference/) |
| Icons | [`design-system/icons/`](design-system/icons/) |
| What the design added, what is deferred | [`design-system/NEW-FUNCTIONALITY.md`](design-system/NEW-FUNCTIONALITY.md) |
| Fonts and emoji Vegas did not create | [`asset-licenses.md`](asset-licenses.md) |

In the code, Counter components live in `apps/web/src/ui/` and the table and pages in `apps/web/src/table/` and `apps/web/src/pages/`. Every screen with a reference frame has a Playwright visual snapshot (`apps/web/e2e/visual.spec.ts`, rendered by the dev harness at `/dev/screen/<Screen>?frame=desktop|phone`; baselines are generated on Linux CI).

## 1. Principles

1. **A real table, warm and atmospheric.** Classic casino realism, not flat or minimal (except the opt-in minimal theme). `[C]`
2. **A fair table.** Only what a player at a real table could see. No HUDs, equity, odds or opponent stats during a hand. Other players' hand names appear only after betting is over; your own made hand may show during the hand when the host setting is on (amended INV-8, RQ-51). `[C]` INV-8
3. **The server decides.** The UI renders state and actions only from server frames and never computes legality. `[C]` UI-001
4. **Cards first.** Nothing (theme, texture, animation, chat) may reduce card legibility. `[C]`
5. **Thumb-friendly.** Every control is reachable and ≥ 44 px on a phone. `[C]`
6. **Original.** Every texture, pattern, chip, avatar, card face, card back and sound is created for Vegas (§12). `[C]`

---

## 2. Information Architecture

```text
Landing
├── Create table → Table settings → Table (host)
├── Join with link → Invite preview → Nickname or Sign in → Seat picker → Table
├── My sessions (account) → Session summary → Ledger · Settlement · Verify · Hands
├── History (account) → Hand list → Replayer → Share / Export
├── Stats (account)
├── Clubs (account) → Club → Sessions · Leaderboard · Jackpot · Members · Defaults
└── Settings → Profile · Theme · Cards · Sound · Motion

Table (full-screen mode)
└── Menu: Lobby · Leave seat · Sit out/in · Ledger · Table info · Invite · Fairness · Settings · Host panel (host/co-host)
```

The table is a full-screen mode. Lobby, Leave and Settings live in the **Menu**, never beside the action buttons. `[C]`

---

## 3. Layout System `[C]`

> Superseded for visuals by the Counter design system (`design-system/`). Kept for history.

- **Landscape layout** when viewport width ≥ height × 1.1 (desktops, tablets in landscape, phones held sideways). `[C]` RQ-40, ratio `[A]`
- **Portrait layout** otherwise: vertical oval table, hero at the bottom, opponents along the sides and top, action bar full width below the table. `[C]`
- The table scales to fit the viewport with a fixed aspect ratio (landscape oval 2:1, portrait oval 1:1.55) `[A]`. UI chrome (menu button, chat, action bar) sits outside the oval.
- **Fit to window** (2026-12-03): the table is laid out at a generous size (never below 600 px wide in landscape, 340 px in portrait, so card and plate minimums keep their proportions), then the oval and every seat, card, plate, badge, bet and the dealer button are measured and the whole table is scaled down as one piece until it fits the space between the top bar and the status line. It is never scaled up. Nothing on the table can leave the window at any size (Playwright checks 360×640 to 1920×1080).
- **No jumping:** a fixed one-line status row sits under the table for messages ("Next hand in 4", "Pick an empty seat"); on narrow screens a band for the action panel is kept at the bottom whenever you are seated, so the table does not move when your turn comes or ends. In landscape the top bar floats over the room's empty corners so the table gets the full height.
- Minimum supported viewport: 360 × 640 portrait `[A]`.

### 3.1 Landscape wireframe

```text
┌──────────────────────────────────────────────────────────────────────┐
│ ☰ Menu                                   Blinds 1/2 · NLHE   💬 Chat │
│            (S4)  ●Ana        ●Ben (S5)                         ┌────┐│
│     (S3) ●Cat   ▯▯           ▯▯       ●Dan (S6)                │chat││
│            ▯▯   ╭──────────────────────────╮    ▯▯             │    ││
│               ╭─╯   ◖ chips 20     Pot 145  ╰─╮                │    ││
│  (S2) ●Eve ▯▯ │   [Ah][Kd][7c][ ░ ][ ░ ]  (D) │ ▯▯ ●Fay (S7)   │    ││
│   1,240       ╰─╮   ◖ 20      ◖ 40         ╭─╯   860           │    ││
│            ▯▯   ╰──────────────────────────╯   ▯▯              └────┘│
│      (S1) ●Gus          ┏━━━━━━━━━━━┓        ●Hal (S8)               │
│                         ┃ [Q♠] [Q♥] ┃  ← hero cards (larger)        │
│                         ┃  ● You    ┃  green glow on your turn      │
│                         ┃  1,980    ┃                               │
│                         ┃ ▬▬▬▬▬ 18s ┃  timer bar                    │
│                         ┗━━━━━━━━━━━┛                               │
│        [ Fold ]   [ Check ]   [ Raise ▸ 40 ] [−][+] Min ½ ¾ Pot All-in│
└──────────────────────────────────────────────────────────────────────┘
```

### 3.2 Portrait wireframe

```text
┌──────────────────────────────┐
│ ☰            1/2 NLHE     💬•│
│        ●Ana(S4) ●Ben(S5)     │
│   ●Cat(S3) ╭────────╮ ●Dan(S6)│
│           ╱   Pot 145 ╲       │
│  ●Eve(S2)│ [Ah][Kd][7c]│●Fay  │
│          │  [ ░ ][ ░ ] │(S7)  │
│  ●Gus(S1)│ ◖20     (D) │●Hal  │
│           ╲     ◖40   ╱  (S8) │
│            ╰─────────╯        │
│        [Q♠]   [Q♥]            │
│          ● You 1,980          │
│         ▬▬▬▬▬▬▬ 18s           │
├──────────────────────────────┤
│ [Fold] [Check] [Raise ▸ 40]   │
│ [−] [ 40 ] [+]  Min ½ ¾ Pot AI│
└──────────────────────────────┘
```

### 3.3 Seat slots `[A]`

Slots are positions on the table box (x %, y %), clockwise from the hero at slot 0. `T` is top centre.

| Slot | Landscape (x, y) | Portrait (x, y) |
|---|---|---|
| 0 (hero) | 50, 96 | 50, 97 |
| 1 | 18, 88 | 8, 80 |
| 2 | 3, 55 | 4, 58 |
| 3 | 12, 18 | 6, 34 |
| 4 | 36, 4 | 22, 8 |
| T | 50, 3 | 50, 3 |
| 5 | 64, 4 | 78, 8 |
| 6 | 88, 18 | 94, 34 |
| 7 | 97, 55 | 96, 58 |
| 8 | 82, 88 | 92, 80 |

Slots used by table size (`maxSeats`, not occupancy, so seats never jump):

| maxSeats | Slots |
|---|---|
| 2 | 0, T |
| 3 | 0, 3, 6 |
| 4 | 0, 2, T, 7 |
| 5 | 0, 2, 4, 5, 7 |
| 6 | 0, 2, 3, T, 6, 7 |
| 7 | 0, 2, 3, 4, 5, 6, 7 |
| 8 | 0, 1, 2, 3, T, 6, 7, 8 |
| 9 | 0–8 |

- A seated viewer's seat is always rotated to slot 0. `[C]`
- A viewer without a seat sees seat 1 at slot 0 and empty seats as "Sit here".
- Bets sit on the line from each seat toward the pot, at about 30% of the way.

---

## 4. Table Anatomy `[C]`

> Superseded for visuals by the Counter design system (`design-system/`). Kept for history.

### 4.0 Scale `[C]` (2026-12-02)
Everything on the table is sized relative to the table's own width (CSS container units), with readable minimums for phones and caps for large screens. Names, stacks, the pot, bets, buttons and cards are deliberately large: a stack must be readable at arm's length on a laptop and at a glance on a phone. Minimums: names 14 px, stacks 16 px, pot 20 px, bet amounts 15 px, action buttons 56 px tall.

### 4.1 Room background
Dark room with a low-contrast tonal pattern (original geometric or damask-like motif, ≤ 6% luminance difference) that never competes with the cards. A soft vignette darkens the corners.

### 4.2 Table
- Realistic oval with **deep red felt**, a soft radial light brighter at the centre, and subtle felt texture (original noise texture, not a photo).
- Thick dark leather rail with subtle highlights along the top edge and a soft drop shadow onto the felt.
- A faint inner betting line, an oval inset about 12% from the rail.
- A subtle wordmark in the felt ("VEGAS", or the club logo when one is set), at ≤ 10% opacity, below centre so it never sits under the board.

### 4.3 Seats
- Circular avatar on the rail (photo or initials on a theme-tinted disc).
- Name plate below: name (truncated with an ellipsis at 12 characters) and stack.
- Opponents' face-down cards fan above their avatar (2, 3 or 4 cards; fan angle narrows as count grows).
- Status badges on the plate: All-in, Sitting out, Away, Disconnected, Waiting for BB, Host, Co-host. Icon + text, never colour alone.
- **Empty seats are always visible** (2026-12-03): a large dashed circle with "+ Sit" for a viewer who can pick a seat, otherwise a dashed circle with the seat number.
- Folded, away and sitting-out players dim to about 40% opacity.
- The acting seat's plate gets a thin timer bar; the hero gets the green glow (§4.9).

### 4.4 Cards
- Hero's face-up cards are larger than opponents' (about 1.6×); board cards sit between the two. There is no "larger cards" option (removed 2026-12-17): the sizes are the largest that fit a full table.
- Card faces: large rank and suit index top-left, a big suit pip bottom-right; legible at 36 px wide.
- **Card back (original, classic red):** deep red gradient with a fine cream diamond lattice, a cream border inside a thin gold frame, and a round dark-red medallion with a gold serif "V". Drawn in CSS so it scales without assets. Opponents show two fanned backs over the avatar, large enough to read as "this player has cards".
- Folded cards slide down toward the table and fade out; a folded hero keeps seeing their own cards, dimmed.
- Two-colour deck by default; four-colour deck option (§9).
- Shown cards at showdown flip in place over the opponent's avatar.

### 4.5 Bets and chips
A chip stack in front of each player toward the pot with a large amount pill beside it. The hero's bet sits further in so it never touches their (bigger) cards; in portrait, side seats' bets sit further in so they clear the name plates. Bets are drawn above name plates, so one is never hidden. The number is always the source of truth.

**Chip graphics** (2026-12-03, original SVG): a short side-on stack of up to 5 chips, each with a coloured face, light edge inserts, an inner ring and a soft highlight. The chips shown are the bet broken into denominations, largest at the bottom: white 1, red 5, green 25, black 100, purple 500, gold 1000.

**Chip movement:** bets slide from the player to their bet spot; at the end of each street every bet sweeps into the pot; an uncalled bet slides back to its owner with "+50 back"; winnings slide from the pot to each winner with "+145" rising above the seat.

### 4.6 Pot
- "Pot 175" above the board is the **total**: everything collected plus every bet out on this street. While bets are out and something has already been collected, a small secondary detail beside it reads "in the middle 145".
- Side pots shown separately beside it: "Side pot 1 · 210", each with its own small chip stack.
- During split or run-it-twice awards, each portion animates to its winner(s) with a label ("Board 1", "Run 2").

### 4.7 Board
- Five centred slots. Empty slots are faint translucent placeholders.
- **Double board:** two boards stacked, each labelled ("Board 1", "Board 2"). The pot sits above both.
- **Run it twice:** the second run's cards appear in a second row labelled "Run 2"; shared cards are shown once, spanning both rows. With double board, four rows (Board 1 Run 1, Board 1 Run 2, …) shrink to fit; labels stay visible.
- **Rabbit hunt cards:** dashed outline and a "Rabbit" label, so they are never mistaken for the real board.

### 4.8 Dealer button
A white "D" disc on the felt, part way toward the pot and offset sideways, so it never sits under the name plate or on the bet line.

### 4.9 Hero
- Bottom centre on the rail. The hero's cards sit above the avatar and are never covered by it.
- **Own hand label** (RQ-51, host setting default on): the name of the hero's current made hand ("Pair of jacks", "High card, ace") in a pill directly under their cards. Never draws or odds; never shown for anyone else.
- On your turn: a soft green glow around the seat, plus a thin timer bar with seconds under the name plate.
- In the last 10 seconds the timer bar turns to the warning colour and the time-bank control appears.
- The screen reader announces "Your turn. To call 20. Pot 145." (no strength or odds).

### 4.10 Action panel `[C]` (redesigned 2026-12-03)

One panel, part of the table rather than a form. Docked bottom-right on wide landscape screens (≥ 1200 px wide); full width at the bottom everywhere else. Styled from the theme tokens: rich dark panel, a border in the rail colour, soft shadow, rounded corners. It is never wider than the window and never covers your own seat when idle.

```text
                                   ╭──────────────╮
                                   │ YOUR TURN 24s│            ← tag (a tab on the panel edge on narrow screens)
╭──────────────────────────────────┴──────────────┴─╮
│▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔                  │ ← turn timer, thin bar along the top edge
│ ( Min ) ( ½ Pot ) ( ¾ Pot ) ( Pot ) ( All-in )     │ ← raise panel, opens above the buttons
│ [−] ━━━━━━━●━━━━━━━━━ [+]  [ 60 ]  [×]             │
│ [  Fold   F ] [  Call 20   C ] [ Raise to 60   R ] │
╰────────────────────────────────────────────────────╯
```

| Rule | Detail |
|---|---|
| Buttons | Exactly three slots: **Fold** (deep red), **Check** / **Call 20** (green, the default), **Bet 4** / **Raise to 60** / **All-in 200** (gold, the strongest). Each shows its shortcut as a small badge. Built only from the server's legal actions; if raising is impossible the third slot stays empty. |
| Raise | The first tap (or R) opens the raise panel above the buttons; the Raise button then shows the chosen amount and a second tap (or Enter) confirms. × or Esc closes the panel. |
| Raise panel | Preset pills Min, ½ Pot, ¾ Pot, Pot, All-in (clamped to the legal range, duplicates collapse), a slider, −/+ (step = big blind `[A]`) and an amount field. Amounts are raise-to totals. On short landscape screens the presets and slider share one row. |
| Pot-limit | "Pot" equals the pot-limit maximum. All-in appears only when the stack is at or below the maximum. |
| Timer | A thin bar along the panel's top edge drains with the turn timer: green, the warning colour in the last 10 s, blue while the time bank runs. The "Your turn" tag shows the seconds and "Time bank". |
| Free check | Folding when a check is free asks first: the Fold button reads "Fold, not check?" until tapped again. |
| Pre-actions | When it is not your turn: toggle pills in the same three slots and size, so nothing moves when your turn comes. Facing a bet: "Check/Fold", "Call 20", "Call any"; otherwise "Check/Fold", "Check", "Call any". Labels stay on one line. Unselected pills are muted; a selected pill fills with the theme accent and shows a check icon. All reset on a new street or hand; "Check" and "Call 20" are dropped the moment anyone bets more. They contain no information beyond what is on the table. |
| States | Hover brightens, press sinks the button, focus shows a 3 px ring, disabled dims. Touch targets ≥ 44 px (buttons 64 px tall, 50 px on short landscape screens). Text contrast meets WCAG AA. |
| Pending | All buttons disable from tap until `ACK` or `REJECT`. |
| Placement | Menu, Lobby, Leave and Settings are never in or beside the panel. |
| Shortcuts | F fold, K check, C call, R raise (opens the panel), Enter confirm, Esc close. On by default; Preferences toggle. |

### 4.11 Chat `[C]`
- Desktop: a collapsible panel on the right; collapsed state shows an unread count.
- Mobile: a chat icon with an unread dot; opens a bottom sheet over the lower half of the table, never covering the action bar while it is your turn.
- Muted players see "You are muted by the host."

### 4.11a Winner moment `[C]`
- The cards that make each winning hand (hole and board) glow gold and lift slightly; shown losing hands dim.
- The winner's seat gets a pulsing gold ring and a gold hand-name badge ("Flush (A)").
- Split pots highlight every winner; side-pot and run awards each fly to their own winners.
- A result line under the board names who won which pot and with what.

### 4.11b Turn indicator
The acting seat's avatar pulses (gold); on your turn your seat glows green and pulses. The timer bar sits in the name plate.

### 4.13 Emoji reactions `[C]`
- A fixed set: 😂 😮 🔥 😡 👏 🙏 💀 🃏, opened from a round button at the bottom-left edge of the table, never over the action bar.
- Tapping one floats it above your seat for every player (about 2.4 s) with a soft "pop".
- Seated players only; one every 2 seconds (the server enforces it; the tray greys out meanwhile). Reactions are not logged.

### 4.12 Menu and rails (revised 2026-12-03)
**Left rail** (top-left; a column on desktop, a row on phones): Menu, Leave seat, Away / I'm back. **Top right:** table name and stakes, sound toggle (everyone), Pause/Resume and End session (host, with a confirmation). "Pausing after this hand" shows under the host controls while a pause is queued.

Menu (☰), current items: Preferences, Add chips, Share link, Lobby. Planned: Items: Lobby, Leave seat, Sit out / Sit in, Ledger, Table info (variant, stakes, rules on), Invite, Fairness (current commitment, how it works), Settings, Host panel (host and co-hosts).

---

## 5. Screens

> Superseded for visuals by the Counter design system (`design-system/`). Kept for history.

### 5.1 Landing and create table
- Landing: "Create a table" and "Join with a link".
- Create table: variant, blinds, ante, seats (2–9), minimum buy-in (no maximum, RQ-44), action timer, time bank, guests allowed, approve buy-ins; home-game rules section (Phase 6); presets (Phase 9). Sensible defaults pre-filled.
- Validation is inline and immediate: small blind ≤ big blind; minimum buy-in ≥ big blind; whole positive numbers only (no leading zeros, decimals or signs); timer 10–120 s. Each invalid field shows its message under it, and **Create** stays disabled until the form is valid. The server checks the same rules.
- Result: the table opens with the invite link and a Copy button.

### 5.2 Join and identity
- **The invite link opens the table straight away** (RQ-55) with public information only. The visitor taps an empty seat to open the **seat popover**: nickname (remembered in this browser), intended stack (at least the min buy-in), "Sit with away set", Request seat. No age checkbox anywhere in the app (RQ-61).
- While waiting: "Seat N requested. Waiting for the host to approve." with Cancel request. If rejected: "The host declined your seat request."
- **Host popup:** avatar, "<name> wants to join in seat N", editable stack, "Don't ask again (approve everyone automatically)", Reject / Accept. One request at a time, with "N more waiting".
- **Ready card** in the middle of the felt before the first hand: host sees "Your table is ready" with Start game, Shuffle seats and Copy link (or "Waiting for players" with Copy link until two are seated); others see "Waiting for others" with Copy link. Paused: "The host paused the game" (host gets Resume). Ended: "The session has ended" with final stacks.
- Sign in (Phase 7): sign-in method per `OQ-1`; non-allowlisted users see "Accounts are invite-only for now. You can still join as a guest."
- Fairness note on first join: "Every hand can be verified after the session ends. Verification also reveals folded and mucked cards." (`security.md` §5.7)
- Guest reclaim on a new device: "Reclaim my seat" → waiting for host approval.

### 5.3 Host panel
Sheet with tabs: **Requests** (buy-ins, rebuys, reclaims, with Approve/Deny), **Players** (stack, adjust with reason, remove, make co-host, mute), **Game** (blinds and ante for next hand, pause/resume, trigger bomb pot, end session), **Invites** (create, copy, revoke), **Audit** (all host actions, visible to every player in a read-only version).

### 5.4 Ledger and settlement
- Table per player: buy-ins, rebuys, adjustments, cash-out, stack, net (positive and negative shown with + / − signs and an icon, not colour alone).
- Settlement: "Ana pays Ben 340" rows; heading "Settle up outside the app". Chips only, no currency.
- Club jackpot line when relevant.

### 5.5 Session summary (after end)
Ledger, settlement, high hand of the night (Phase 9), number of hands, verify button, hands list (accounts).

### 5.6 History, replayer, share (Phase 8)
- Hand list with filters (table, club, variant, date).
- Replayer: the same table rendering, with transport controls (start, back, play/pause, forward, end), street markers, and a speed control. Rendered from the viewer's perspective.
- Share: creates a link; option to anonymize names; revoke.
- Shared hand page: the replayer, read-only, shown cards only.
- Export: PokerStars text (NLHE, PLO4) or Vegas JSON.

### 5.7 Stats (Phase 8)
Per variant: VPIP, PFR, 3-bet %, BB/100, hands played; session graph (net per session); all-in EV line alongside actual results. Clear note: "Only you can see these." Uses the shared charting rules in §8.6.

### 5.8 Clubs and jackpot (Phase 9)
Club home (logo, next/active table, recent sessions), leaderboard per season, jackpot balance and history, members and roles, default table settings.

### 5.9 Verify page
- Pick a session (ended) → list of hands with status chips: Verified ✓, Mismatch ✕, Server-only !, Seed missing ! (icon + text).
- Hand detail: commitments, seeds, recomputed deck, and which cards were checked against what the player saw.
- "How this works" explainer in plain language.
- Disclosure banner: "Verification reveals every card of the session, including folded and mucked hands."

### 5.10 Settings
**Personal settings (built, opened from Menu → Preferences; saved in this browser):** sound on/off (default **on at 70%**, RQ-58) with a Test button, volume, animations (Off / Normal / Fast; Off by default when the system asks for reduced motion), four-colour deck, large card index (rank and suit fill the face of your cards and the board), keyboard shortcuts (default on).
Later: theme (per viewer), card faces, card backs, chip set, table zoom.
**Table settings** (host and co-hosts) are specified with the home-game rules UI (Phase 6 pulled forward, `mvp-plan.md` §1b).

---

## 6. Table States `[C]`

Every state below has a design for both layouts and every theme (§7).

| State | What the player sees |
|---|---|
| Waiting for players | Empty seats as "Sit here"; invite shortcut; host sees Start (enabled at ≥ 2 eligible) |
| Seat picker / buy-in | Amount slider within range, with min/max; "Request" when approval is on |
| Buy-in pending | Own plate shows "Waiting for host"; host sees a request badge on the Menu |
| Waiting for BB | Plate badge "Waiting for BB" with "Post now" option |
| Hand starting | Fairness indicator (small lock icon pulses while seeds are exchanged), cards dealt |
| Your turn | Green glow, timer bar with seconds, action bar enabled |
| Others acting | Action bar shows advance actions; acting seat's plate shows its timer bar |
| Time bank | Timer bar switches to the time-bank colour (blue) and the action area says "Time bank activated" |
| Pineapple discard | Hero's three cards enlarged: "Choose a card to discard" → tap to lift → Discard. Others show "Choosing…" then "Discarded" |
| All-in | "All-in" badge on plate; stacks show 0 |
| Run-it-twice vote | Inline bar "Run it twice?" Yes / No with 10 s countdown; then "Running it twice" or "Running once" |
| Runout | No action bar; board deals with pauses between streets; all non-folded hands face up |
| Double board | Two labelled boards; awards labelled per board |
| Showdown | Cards flip in show order; hand name under each shown hand (first time hand names appear) |
| Winner / split | Pot portions move to winners with labels ("Board 2", "Run 1", "Split"); winning cards highlighted |
| Bomb pot | Banner "Bomb pot · 5 BB" at hand start; felt badge for the hand; "Double board" tag when set |
| 7-2 bounty | "7-2 bounty" toast; chips fly from each payer to the winner |
| Post-hand window | Show-cards toggles on hero's cards; Rabbit hunt button if available; countdown to next hand |
| Rabbit hunt | Rabbit cards appear in the empty slots with dashed outline and "Rabbit" label |
| Jackpot hit | Full-table celebration (respects reduced motion); payout breakdown |
| High hand | Small trophy badge on the plate for the session leader (Phase 9) |
| Between hands | Countdown "Next hand in 4"; last-hand summary available from a small chip (visual only) |
| Paused | Centre card "The host paused the game"; host has Resume. A pause asked for mid-hand shows "Pausing after this hand" first |
| Sitting out | Own plate dimmed with "Sit in" button; seat kept |
| Away / disconnected (others) | Dimmed plate with "Away" or "Disconnected" badge |
| Reconnecting (self) | Non-blocking banner "Reconnecting…" with retry; last snapshot visible; action bar disabled |
| Removed | Full-screen message "You were removed from this table by the host" with Lobby button |
| Muted | Chat input replaced with "You are muted by the host" |
| Session ended | Centre card "The session has ended" with final stacks (built); later summary, ledger, settlement, verify |
| Table full | Join shows "All seats are taken" |
| Error | Friendly copy (§13); never raw codes |

---

## 7. Visual QA Matrix

Visual regression snapshots cover: every state in §6 × {landscape, portrait} × {classic red, green, blue, minimal dark} × {2, 6, 9 seats} × {NLHE, PLO4, PIN, DBO} where the state applies. Phase 4 covers classic red and NLHE; later phases add their variants and themes.

---

## 8. Themes & Tokens `[C]`

> Superseded for visuals by the Counter design system (`design-system/`). Kept for history.

### 8.1 Model
- A theme is a set of **design tokens plus assets**, chosen **per viewer**. Swapping a theme never changes layout.
- Layers, each switchable independently: felt, rail, background, card faces, card backs, chips, sounds.
- Themes never affect card legibility: card face tokens are constrained (§8.4).
- Classic red is the default. `[C]` RQ-39
- The host cannot force a theme; a club may set the felt wordmark logo. `[C]` RQ-41

### 8.2 Token list

| Group | Tokens |
|---|---|
| Room | `room.bg`, `room.pattern.asset`, `room.pattern.opacity`, `room.vignette` |
| Felt | `felt.center`, `felt.edge`, `felt.light.intensity`, `felt.texture.asset`, `felt.line`, `felt.wordmark.opacity` |
| Rail | `rail.base`, `rail.highlight`, `rail.shadow`, `rail.width`, `rail.texture.asset` (none in minimal) |
| Surfaces | `plate.bg`, `plate.border` (none in minimal), `sheet.bg`, `overlay.bg` |
| Text | `text.primary`, `text.secondary`, `text.onFelt`, `text.disabled` |
| Accents | `accent.turnGlow`, `accent.timer`, `accent.timerWarn`, `accent.timeBank`, `accent.primary`, `accent.focus` |
| Actions | `action.primary.bg/fg`, `action.secondary.bg/fg`, `action.tertiary.border/fg` |
| Status | `status.allIn`, `status.away`, `status.win`, `status.error` (always paired with icon + text) |
| Cards | `card.face.bg`, `card.ink.spade/heart/diamond/club` (2- and 4-colour sets), `card.back.asset`, `card.radius`, `card.shadow` |
| Chips | `chip.set.asset`, denomination colours `chip.1/5/25/100/500/1k/5k` |
| Type | `font.ui`, `font.numeric` (tabular figures), `font.cardIndex`, size scale |
| Motion | `motion.deal`, `motion.chip`, `motion.flip`, `motion.glow` (all → 0 under reduced motion) |
| Sound | `sound.set` (deal, check, bet, fold, turn alert, win), `sound.volume` |

### 8.3 Theme values `[A]` (starting points; original palettes)

| Token | Classic red (default) | Green | Blue | Minimal dark |
|---|---|---|---|---|
| `room.bg` | `#141014` | `#0F1412` | `#0E1218` | `#0E0F11` |
| `felt.center` | `#9A1E26` | `#22744A` | `#22598A` | none (glow instead) |
| `felt.edge` | `#4C0B12` | `#0C3522` | `#0B2438` | — |
| `felt.line` | `#FFFFFF` @ 10% | `#FFFFFF` @ 10% | `#FFFFFF` @ 10% | — |
| `rail.base` | `#2B1A14` | `#2A2016` | `#1C1D22` | none |
| `rail.highlight` | `#6A4632` | `#6B5636` | `#4A4E58` | — |
| `plate.bg` | `#1B1416` @ 92% | `#121A16` @ 92% | `#111722` @ 92% | transparent |
| `text.primary` | `#F5EEE6` | `#F1F4EF` | `#EEF2F7` | `#E9EAEC` |
| `text.secondary` | `#BCB0A5` | `#AEB9B1` | `#A9B3C1` | `#9A9DA3` |
| `accent.turnGlow` | `#3FD27E` | `#9BE8B8` | `#4FE08E` | `#2EBF6B` |
| `accent.timer` | `#E8B04A` | `#E8B04A` | `#E8B04A` | `#F2A93B` (only accent) |
| `accent.timerWarn` | `#E85C40` | `#E85C40` | `#E85C40` | `#F2A93B` (pulses instead) |
| `action.primary.bg` | `#F2E6D4` | `#EAF2E8` | `#E6EEF8` | `#E9EAEC` |
| `action.secondary.bg` | `#C9963A` | `#C9963A` | `#4F8FD6` | `#2A2C30` |

**Minimal dark** `[C]`: no drawn table and no rail; the play area is suggested by a soft green radial glow (`accent.turnGlow` at about 12% opacity); no borders around text; one amber accent, used only for the timer.

Every theme must pass the checks in §11 before shipping.

### 8.4 Card face constraints
- `card.face.bg` luminance ≥ 0.85; every `card.ink.*` contrast ≥ 7:1 against it.
- Index size and layout are fixed across themes; themes change ink, face texture (subtle) and backs only.
- Card backs must look identical for every card (no information in backs).

### 8.5 Fonts `[A]`
One UI family and one numeric family with tabular figures, both under licences that allow self-hosting and redistribution in a web app (choice: `TD-017`).

### 8.6 Charts (stats, ledger graphs)
Theme-aware, text alternatives for every chart, values labelled directly, no colour-only distinctions.

---

## 9. Cards & Chips

- **Text alternatives:** every card has an accessible name ("Ace of hearts"); face-down cards are "Card, face down". Boards are announced in order.
- **Suits never by colour alone:** suit symbols are always visible; the four-colour deck adds a second cue. Four-colour default inks `[A]`: spades `#1A1A1A`, hearts `#C8102E`, diamonds `#1F5FBF`, clubs `#1E7B3A`.
- **Chips:** original designs, distinct by colour **and** edge pattern; amounts always shown as numbers with thousands separators.
- **Face-down cards** look identical regardless of what they hold; discards disappear face down.

---

## 10. Motion & Sound

### 10.1 Motion `[C]`
- **Deal:** card backs fly from the dealer button to each seat, one card at a time in deal order; hole cards pop in as they land.
- **Board:** new cards flip in one after another, after the previous street's bets have swept into the pot. An all-in runout deals each street with a pause, so it reads as a sequence.
- **Showdown:** shown hands flip in show order; then the winner moment (§4.11a).
- **Chips:** see §4.5. **Fold:** cards slide away. **Turn:** pulse (§4.11b).
- Timings are planned from the server's per-snapshot cues (`security.md` §7) by a pure, tested planner (`apps/web/src/lib/cuePlan.ts`). Normal speed: deal 85 ms per card, chips 360 ms, sweep 440 ms, board 160 ms per card, award 640 ms. "Fast" uses 55% of these.
- **Off** (personal setting; the default when the system asks for reduced motion): nothing moves; cards and chips appear in place; reactions appear and fade without travelling. Sounds still play.
- A hidden tab gets no animations or sounds; on return the player sees the current state at once.
- The server paces the hand (foundations §6.1): a rest after every action, street and shown hand, and the winner named only after the last card and hand are up.

### 10.2 Sound `[C]`
All sounds are synthesised at runtime with the Web Audio API: no audio files, so nothing to license (§12). On by default at 70% volume (RQ-58). Recorded CC0 sounds replace these after owner approval (RQ-57, `docs/asset-licenses.md`). Mute and volume in personal settings.

| Moment | Sound |
|---|---|
| Card dealt | short filtered "thwip" |
| Card flip (board, showdown) | two quick paper clicks |
| Check | double knuckle tap |
| Call / bet / blind | 3 ceramic chip clacks |
| Raise | 5 clacks with a small rising tone |
| All-in | chip cascade with a low swell |
| Fold | soft swish |
| Chips sweep into the pot | rising swish with many small clacks |
| Your turn | two-note chime |
| Timer running low | tick each second in your last 5 s |
| Win | short major arpeggio and chips |
| Emoji reaction | bubble pop |
| Run-it-twice prompt | two-tone question (Phase 6 UI) |
| 7-2 bounty, bomb pot, bad beat jackpot | three distinct short fanfares (Phase 6 UI) |

---

## 11. Accessibility Checklist `[C]`

- [ ] Four-colour deck option
- [ ] Text alternatives for cards, chips, badges and charts
- [ ] Suits and statuses never conveyed by colour alone
- [ ] Touch targets ≥ 44 × 44 px
- [ ] WCAG 2.1 AA contrast for all text in every theme (≥ 4.5:1 body, ≥ 3:1 large text and UI components)
- [ ] Reduced-motion support
- [ ] Keyboard operation of the whole table with visible focus; shortcuts in §4.10
- [ ] Screen-reader announcements for turn, actions, streets and results (never odds or strength)
- [ ] Usable at 360 px wide and at 200% zoom

Anti-HUD measures never remove accessible names (`security.md` §7).

---

## 12. Originality & Assets `[C]`

- All textures, patterns, chips, avatars, card designs and sounds are original to Vegas.
- Do not reproduce any reference image, competitor design, stock artwork or trademarked card design.
- Assets are stored with their source files and a short provenance note (who made it, how, licence).
- Default avatars are initials on tinted discs; no generated faces of real people.

---

## 13. Content & Copy

Plain, friendly, short. Error codes map to messages; raw codes never appear.

| Code | Message |
|---|---|
| `INVITE_EXPIRED` | This invite link has expired. Ask the host for a new one. |
| `INVITE_REVOKED` | This invite link was turned off by the host. |
| `GUESTS_NOT_ALLOWED` | This table is for signed-in players. Sign in to join. |
| `NOT_ALLOWLISTED` | Accounts are invite-only for now. You can still join tables as a guest. |
| `TABLE_FULL` | All seats are taken. |
| `NOT_YOUR_TURN` | Hold on, it's not your turn yet. |
| `BUY_IN_PENDING` | Waiting for the host to approve your buy-in. |
| `BUY_IN_TOO_SMALL` | That's below the table's minimum buy-in. |
| `SESSION_LIVE` | Hand history opens when the session ends. |
| `SESSION_ENDED` | This session has ended. |
| `RATE_LIMITED` | Slow down a little and try again. |

---

## 14. Deliverables by Phase

| Phase | Design deliverable |
|---|---|
| 3 | Minimal functional table (both layouts), join flow, host panel, ledger, chat |
| 4 | Full table in classic red, all NLHE states in §6, PWA icons and splash, verify page, accessibility pass |
| 5 | PLO4 (4-card fans), Pineapple discard step, double board |
| 6 | Run-it-twice, bomb pot, 7-2, rabbit hunt, show-cards states |
| 7 | Sign-in, account ledger, guest-to-account prompt |
| 8 | History, replayer, share page, stats |
| 9 | Clubs, leaderboards, jackpot, high hand, presets; green, blue and minimal dark themes |

---

## 15. Open Design Questions

| ID | Question | Interim |
|---|---|---|
| D-1 `[A]` | Exact seat slot coordinates and the portrait oval ratio | Values in §3.3, to be tuned with real devices |
| D-2 `[A]` | Advance actions (Check/Fold, Call) | Included as pre-action pills (§4.10) |
| D-3 `[A]` | Landscape threshold ratio | width ≥ height × 1.1 |
