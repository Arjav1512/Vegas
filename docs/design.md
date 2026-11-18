# design.md — Vegas

> UI/UX design brief. Requirements live in `PRD.md` §16 (screens, interaction rules `UI-001`…`UI-010`) and §8 (user flows). This file holds design direction, layout proposals, and open design questions.
> Status: draft. Visual identity and client form factor are open (`OQ-12`). Design work starts with the minimal table UI in Phase 3.
> Tags follow `PRD.md` §0.1: `[C]` confirmed, `[D]` derived, `[A]` assumption awaiting the owner.

## 1. Design Principles

1. **A fair table.** The table shows only what a player could see at a real table. No analysis, equity, odds, coach content, or opponent stats appear during a hand (core design rule, `PRD.md` §16.1). `[C]`
2. **The server is the authority.** The UI renders state and action buttons only from what the server sends, and never decides legality itself (`UI-001`, `INV-1`). `[C]`
3. **Learn after, not during.** Coaching surfaces appear only after a hand is `COMPLETED`, and the table never waits for them (`INV-6`). `[C]`
4. **Grounded, humble coaching.** Every claim shows its numbers and confidence, in advisory wording, never absolute verdicts (`PRD.md` §13, `COACH-013`). `[C]`
5. **Accessible by default.** WCAG 2.1 AA contrast, text alternatives for cards, suit never conveyed by colour alone, 44 px touch targets, keyboard shortcuts (`UI-006`…`UI-008`). `[A]`
6. **Mobile first.** Every screen works from 360 px wide up to desktop (`UI-010`). `[A]`

## 2. Information Architecture `[A]`

```text
Lobby (home)
├── Create room → Room settings → Table
├── My rooms → Table
└── Recent coach reports → Coach report

Invite link → Invite preview → Sign in (if needed) → Seat picker → Table

History → Hand list → Replay → Coach report
Coach → Dashboard (style, leaks, strengths, trends, training)
Library → Theory · Terminology · History · Legendary players
Profile → Stats (per visibility setting)
```

Primary navigation: **Lobby · History · Coach · Library · Profile.** The table is a full-screen mode with its own minimal controls; it is entered from the Lobby or an invite link, never from the main navigation.

## 3. Key Flows

| Flow | Steps | Source |
|---|---|---|
| Host a game | Lobby → Create room (blinds, starting stack, seats, action timer) → Copy invite link → Share outside the app | `PRD.md` §8.1 |
| Join a game | Open link → Invite preview (room name, host, free seats) → Sign in if needed → Join → Pick a seat → Table | `PRD.md` §8.1, `OQ-8` for guests |
| Play a hand | Your turn → Act from server-provided buttons → Hand result → Next hand starts automatically after 5 s | `docs/mvp-plan.md` 3.2 |
| Get a report | Hand result shows "Report will be ready shortly" → Notification on `REPORT_READY` → Open report | `PRD.md` §8.2 |
| Review and improve | History → Hand → Replay with decision markers → Coach report → Learn link → Library entry | `PRD.md` §8.4 |
| Reconnect | Banner with retry status; table stays visible from the last snapshot; resume on reconnect | `PRD.md` §8.3, `UI-004` |

## 4. Table Screen `[A]`

### 4.1 Layout

- Seats are arranged around an oval. The viewing player's seat is always at the bottom centre, whatever their seat number.
- The board and pots sit in the centre. Side pots are shown separately, each labelled with its amount.
- The action bar is at the bottom, within thumb reach on phones.

### 4.2 Seat

Each seat shows: display name, avatar, stack, current street bet, dealer button (if applicable), and status — acting (with a timer ring), folded, all-in, sitting out, or disconnected.

### 4.3 Action Bar

- Buttons come only from the server's `legalActions` (`UI-001`): Fold, Check or Call *amount*, Bet or Raise.
- The bet slider is bounded by `minRaiseTo` and `maxRaiseTo`. Amounts are **raise-to totals**, matching the engine convention.
- Preset buttons (for example ½ pot, ¾ pot, pot, all-in) are clamped to the legal bounds.
- Buttons disable on click until `ACK` or `REJECT` arrives (`UI-002`).
- Keyboard shortcuts on desktop: F fold, C check/call, R raise (`UI-007`).
- Fold is never the most prominent button, and folding when a check is free asks for confirmation.

### 4.4 Table States

| State | What the player sees |
|---|---|
| Waiting for players | Seats with "Sit here", invite link shortcut |
| Your turn | Action bar enabled, timer from server `deadline` (`UI-003`) |
| Others acting | Action bar disabled; acting seat highlighted |
| All-in runout | Board deals with no action bar; revealed hands shown per reveal rules |
| Showdown / result | Winners per pot, amounts, hand names (for example "Flush, ace high") |
| Between hands | Countdown to the next hand |
| Disconnected | Non-blocking banner; last snapshot stays visible (`UI-004`) |
| Paused / closed | Clear message with the reason and next steps |

### 4.5 Must Never Appear on the Table

Equity, odds, hand-strength meters, coach notes, opponent stats or style labels, and any card the viewer is not entitled to see (`INV-2`).

## 5. Cards and Chips `[A]`

- Every card has a text alternative, for example "Ace of hearts" (`UI-006`).
- Suit symbols are always shown, so colour is never the only indicator. An optional four-colour deck setting can add a further cue.
- Face-down cards for opponents look identical regardless of what they hold.
- Mucked and folded hands are never revealed, including in results, replays, and reports (`INV-9`).
- Chips are whole numbers with thousands separators. A toggle switches to big blinds (`UI-005`); BB values are shown to one decimal place.

## 6. Post-Hand Screens

### 6.1 Replay

- Controls: start, back, forward, end, autoplay; street markers; decision markers flagged by the coach.
- Rendered from the viewer's perspective with the same redaction as live play.
- Opponent hands revealed at showdown are labelled as *outcome context* (`ANL-015`).

### 6.2 Coach Report

- At most three decision cards per hand, ordered by impact (`COACH-016`).
- Each card follows the coaching structure (`COACH-010`): what you did → likely reasoning → what the numbers say → better line → why it's better → your pattern → confidence.
- Classification badge: `GOOD`, `ACCEPTABLE`, `INACCURACY`, `MISTAKE`, `BLUNDER`, or `UNCLEAR` (`ANL-011`). Badges use an icon and text, not colour alone.
- Estimated numbers show their uncertainty, for example "equity ≈ 31% (±2%)".
- Confidence is always visible, with an uncertainty sentence when it is low or medium (`COACH-012`).
- Terms link to the library (`COACH-018`).

### 6.3 Coach Dashboard

- Style label shown only after 200 hands; below that, a progress indicator explains how many hands are needed (`PRD.md` §16.1).
- Top 3 leaks and top 3 strengths, each with its sample size.
- Metrics below their display threshold are hidden or badged as a small sample (`PRD.md` §14.3).
- Trend charts per window and personalized training drills (`COACH-019`).

## 7. Content and Tone `[A]`

- Plain English first; jargon is linked to the library (`UI-009`).
- Advisory, encouraging coaching voice. Praise good decisions briefly.
- Error codes map to friendly messages. Examples:

| Code | Message |
|---|---|
| `INVITE_EXPIRED` | This invite link has expired. Ask the host for a new one. |
| `ROOM_FULL` | All seats at this table are taken. |
| `NOT_YOUR_TURN` | Hold on — it's not your turn yet. |
| `HAND_NOT_COMPLETE` | The report will be available once this hand is over. |

## 8. Accessibility Checklist

- [ ] WCAG 2.1 AA contrast for all text (`UI-008`)
- [ ] Card and chip text alternatives (`UI-006`)
- [ ] Suit and badge meaning never conveyed by colour alone
- [ ] Touch targets ≥ 44 px; keyboard shortcuts and visible focus states (`UI-007`)
- [ ] Screen-reader announcements for turn changes, actions, and results
- [ ] Respects reduced-motion settings for dealing and chip animations
- [ ] Usable at 360 px width (`UI-010`)

## 9. Open Design Questions

| ID | Question | Design impact |
|---|---|---|
| `OQ-12` | Client form factor (web, PWA, native) and visual identity | Everything visual; blocks the Phase 4 friends beta look |
| `OQ-4` | Max seats (6-max, 9-max, both) | Table layout density, especially on phones |
| `OQ-6` | Showdown reveal rules, "show anyway" option | Result screen controls |
| `OQ-8` | Guest joins without an account | Join flow length |
| `OQ-11` | Can room members see each other's stats? | Profile and dashboard visibility controls |
| `OQ-18` | Provably-fair shuffle verification for players | Hand result or history detail |
| `OQ-23` | Spectators, and any delay on public actions | Spectator view and seat picker |

## 10. Deliverables by Phase `[A]`

| Phase | Design deliverable |
|---|---|
| 3 | Minimal, functional table UI (styling optional) |
| Before 4 | Visual identity and form factor (`OQ-12`) |
| 4 | Lobby, invite preview, history, replay, profile |
| 5–7 | Hand result report state, coach report, coach dashboard |
| 8 | Theory library |
