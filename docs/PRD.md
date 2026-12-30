# PRD — Vegas

> Product requirements for Vegas: private online poker for a friend group's home games.
> Read with: `game-rules.md` (engine rules), `security.md` (invariants, identity, provably fair), `design.md` (UI), `architecture.md` (components), `technical-decisions.md` (stack), `mvp-plan.md` (phases).

## 0. Document Control

| Field | Value |
|---|---|
| Version | 1.0 (replaces the v0.1 AI-coach plan, archived at git tag `archive/old-plan-v0.1`) |
| Date | 2026-12-02 |
| Owner | Repository owner (sole approver of scope and stack) |
| Status | Draft for owner review |

### 0.1 Source tags

| Tag | Meaning | Agent rule |
|---|---|---|
| `[C]` | Confirmed by the owner (brief, or resolved question `RQ-n` in §16) | Implement as written |
| `[D]` | Derived from a confirmed item or standard poker rules | Implement; flag conflicts |
| `[A]` | Assumption, not yet approved | Implement behind config; list in PR |
| `OQ-n` | Open question (§17) | Do not decide; keep configurable |

### 0.2 Requirement language
MUST / MUST NOT = mandatory. SHOULD = expected unless a reason is documented. MAY = optional.

### 0.3 Requirement IDs
`<AREA>-<NNN>`. Areas: `TBL` tables and sessions, `INV` invites, `SEAT` seating and timers, `HOST` host controls, `ID` identity, `ENG` engine, `HOME` home-game rules, `FAIR` provably fair, `EVT` event log, `LEDG` ledger, `CLUB` clubs, `JACK` jackpot and high hand, `HIST` history, `STAT` stats, `CHAT` chat, `UI` interface, `NFR` non-functional. Invariants are `INV-n` in `security.md` §1.

---

## 1. Product Overview

### 1.1 Problem
Friend groups who play home games online want a table that feels like a real one, runs the games they actually play (Omaha, Pineapple, double board, bomb pots, run it twice), keeps an honest ledger so settling up is easy, and is provably fair. Existing free tools cover the basics but are thin on variants, records and trust.

### 1.2 Vision `[C]`
A host creates a table, shares a link, and friends join from phones, tablets or laptops, with or without an account. The game looks and sounds like a warm casino table. The ledger, history and stats take care of themselves for anyone who signs in. Nobody, including the operator, can rig the deck, and everyone can check.

Positioning: a better home-game tool than PokerNow.club, with more variants, home-game rules, records and provable fairness. Vegas must not copy any competitor's visual design, names or assets (`design.md` §12).

### 1.3 Product rules `[C]`
- Play money only, permanently. Real money is out of scope.
- Private tables only. No public lobbies, no bots.
- Web app, installable as a PWA. No native apps.
- No AI coaching or analysis product. No in-hand assistance of any kind (INV-8).

---

## 2. Goals & Success Metrics

| Goal | Metric `[A]` |
|---|---|
| Fast to start | Host creates a table and shares a link in ≤ 60 s; guest seated ≤ 30 s after opening the link |
| Reliable live play | Zero invariant violations; reconnect restores the seat in ≤ 5 s on a normal connection |
| Trustworthy | 100% of hands in ended sessions verify on the verify page |
| Easy settle-up | Settlement view used in ≥ 80% of sessions with ≥ 3 players |
| Repeat use | ≥ 50% of friends-beta groups play again within 14 days |

---

## 3. Users & Stories

### 3.1 Personas `[A]`
| Persona | Need |
|---|---|
| **Host** | Runs the weekly game; wants control (approvals, blinds, pauses) and a clean ledger |
| **Regular** | Plays most weeks; wants history, stats and lifetime results without effort |
| **Drop-in guest** | Joins once from a link on their phone; wants zero friction |
| **Skeptic** | Wants proof the deck is fair |

### 3.2 Stories
- As a host, I create a table, choose the variant and stakes, and share an invite link.
- As a guest, I open the link, type a nickname, and play without an account.
- As a host, I approve buy-ins and rebuys, pause, change blinds for the next hand, and remove a disruptive player.
- As a player, I close the tab by accident and get my seat back when I return. (Today only signed-in players do; a guest's seat lives in the tab, `security.md` §4.3, until QA-02 is fixed.)
- As a player, I see at the end of the night who pays whom, in the fewest transfers.
- As a regular, my results, hands and stats are saved across sessions.
- As a skeptic, I verify every hand of the session after it ends.
- As a player, I choose my own theme and a four-colour deck.
- As a club admin, I see season leaderboards and our session history.

---

## 4. Scope

### 4.1 v1 in scope `[C]`
Four variants (NLHE, PLO4, Pineapple, DBO); home-game rules (run it twice, bomb pots including double-board, 7-2 bounty, rabbit hunting, show cards); provably fair shuffle with a verify page; guest and account play; host controls; action timer and time bank; reconnect; sit out and sit in; session ledger and settlement; lifetime ledger for accounts; clubs and season leaderboards; bad beat jackpot and high hand; hand history, replayer, share links, PokerStars-format export; private personal stats; chat; themes; accessibility; PWA.

### 4.2 Non-goals `[C]`
Real money; public lobbies; bots; native apps; AI coaching or analysis; HUDs or any in-hand stats or odds; spectators (RQ-14); straddles (RQ-14); multi-table tournaments `[A]`.

### 4.3 MVP `[C]`
**MVP = Phases 0–6** (`mvp-plan.md`): NLHE playable first, then the full table UI, then PLO4, Pineapple and DBO, then home-game rules. All MVP play is guest-style; accounts arrive in Phase 7.

---

## 5. Invariants

Hard gates: `security.md` §1 (`INV-1`…`INV-13`). Summary: server authoritative; hidden information stays hidden; `viewFor` is the only producer of client state; append-only, versioned event log from which history, ledger and stats are derived; pure deterministic engine; table access by invite or seat; no in-hand assistance; no machine-readable hand log during play; no single party controls the deck; integer chips conserved; play money only; live play never blocks on other work.

---

## 6. Feature Inventory & Phases `[C]`

| Feature | Phase |
|---|---|
| Variant framework + NLHE engine | 1 |
| Event log, replay, provably fair module, verifier core | 2 |
| Live NLHE: tables, invites, guests, WebSocket, timers, time bank, reconnect, host controls, buy-in approval, session ledger and settlement, chat, minimal UI | 3 |
| Full table UI, classic red theme, PWA, accessibility, verify page | 4 |
| PLO4, Pineapple, DBO | 5 |
| Run it twice, bomb pots, 7-2, rabbit hunt, show cards | 6 |
| Accounts (allowlist sign-up), lifetime ledger, guest → account | 7 |
| History, replayer, share links, export, personal stats | 8 |
| Clubs, leaderboards, jackpot, high hand, presets, remaining themes | 9 |

---

## 7. Core Concepts

| Term | Meaning |
|---|---|
| **Table** | A configured game (variant, stakes, seats, rules) created by a host |
| **Session** | One continuous run of a table from first hand to end (host ends it, or 30 min with no hands). Ledger, reveal and verify are per session `[C]` RQ-5 |
| **Hand** | One deal, from `HAND_STARTED` to `HAND_CLOSED` |
| **Seat** | One of 2–9 positions; a player holds at most one seat per table |
| **Host / co-host** | The table creator and their delegates (§8.4) |
| **Guest** | A player without an account; identity lives for one session |
| **Account** | A signed-in player; records persist |
| **Alias** | A per-session opaque player ID used in frames (`sp_…`) |
| **Club** | A persistent friend group with tables, seasons and defaults (accounts only) |
| **Ledger** | Buy-ins, rebuys, cash-outs, adjustments and nets, derived from the event log |

---

## 8. Functional Requirements

### 8.1 Tables & Sessions (`TBL`)

| ID | Requirement | Source |
|---|---|---|
| TBL-001 | A host MUST be able to create a table with variant, blinds, ante, seats (2–9), buy-in range, action timer, time bank, guest policy and home-game rules. | `[C]` |
| TBL-002 | Guests MAY create tables when guest hosting is enabled; it is a platform setting (`OQ-2`, default on per RQ-6). | `[C]` |
| TBL-003 | Table states: `OPEN` (waiting) → `RUNNING` → `PAUSED` → `RUNNING` … → `ENDED`. | `[A]` |
| TBL-004 | The first hand starts when the host presses Start with ≥ 2 eligible players; later hands auto-start after `betweenHandsSec`. | `[A]` |
| TBL-005 | Settings changes (blinds, ante, timers, rules) take effect from the next hand. | `[C]` |
| TBL-006 | A session ends when the host ends it or after 2 hours with nobody connected (owner, 2026-12-09; SEC-12), with the results saved as usual. Ending mid-hand finishes the hand first. On end: all seated players are cashed out, the ledger is final, and the seed reveal is produced. | `[C]` RQ-5 |
| TBL-007 | A table MAY start a new session after one ends (same settings, new ledger). | `[A]` |
| TBL-008 | The Table service is the single source of truth for live play; clients send intents only. | `[C]` INV-1 |
| TBL-009 | Server restart MUST NOT lose an in-progress hand; state is recoverable from the live snapshot plus the event log. | `[C]` |

### 8.2 Invites (`INV`)

| ID | Requirement | Source |
|---|---|---|
| INV-001 | Host and co-hosts can create invite links with an opaque token (`security.md` §6). | `[C]` |
| INV-002 | Tokens expire (default 24 h) and can be revoked. | `[C]` |
| INV-003 | The invite preview shows table name, host name, variant, stakes, free seats and guest policy, and nothing else. | `[C]` |
| INV-004 | Joining requires a valid token or an existing seat or membership (INV-7). Club members MAY join club tables without a token. | `[C]` / `[A]` |
| INV-005 | A table that disallows guests requires sign-in on join. | `[C]` |

### 8.3 Seating, Timer, Reconnect (`SEAT`)

| ID | Requirement | Source |
|---|---|---|
| SEAT-001 | A participant asks for any empty seat with a nickname, an intended stack of at least the table's minimum and at most 10,000,000 (owner, 2026-12-09; SEC-04), and an optional "sit with away set" (no age confirmation, RQ-61). The host's own request is approved at once; others wait for the host (HOST-001). A player has at most one waiting request and can cancel it. | `[C]` RQ-44, RQ-55 |
| SEAT-002 | New or returning players choose "wait for big blind" or "post big blind now". | `[C]` RQ-14 |
| SEAT-003 | The action timer is enforced server-side. On expiry the time bank is used automatically if any remains, then `TIMEOUT` (check if legal, else fold). | `[C]` |
| SEAT-004 | Time bank: 60 s per session, +5 s every 10 hands played, capped at the table's `timeBankSec` max `[A]` (60 s). When the action timer runs out the bank starts automatically and every player sees "Time bank activated"; seconds used are deducted. | `[C]` RQ-31 |
| SEAT-005 | A player who times out 2 consecutive times is set to sitting out. | `[C]` RQ-32 |
| SEAT-006 | Sit out takes effect after the current hand; sit in takes effect next hand (subject to SEAT-002). | `[D]` |
| SEAT-007 | **Reconnect:** a disconnected player keeps their seat; their timer runs; on return the server sends a full snapshot and `seq`. | `[C]` |
| SEAT-008 | Guests reconnect via their browser token; on another device they request a reclaim that the host approves (`security.md` §4.3). | `[C]` RQ-8 |
| SEAT-009 | Leaving a seat cashes the player out with their stack (`CASH_OUT`) after the current hand. | `[C]` |
| SEAT-010 | Presence (online, away, disconnected) is visible to everyone at the table. | `[C]` |
| SEAT-011 | The same player in two tabs gets one seat; actions are de-duplicated by `intentId`. | `[D]` |

### 8.4 Host Controls (`HOST`)

| ID | Requirement | Source |
|---|---|---|
| HOST-001 | Approve or reject seat requests in a popup ("<name> wants to join"), with the stack editable (at least the min buy-in). "Don't ask again" turns on auto-approve, which seats every waiting and later request at once. A rejected player is told. Rebuys are not approved (HOST-002). | `[C]` RQ-55 |
| HOST-002 | Rebuys: any time between hands, each at least the min buy-in and at most 10,000,000; a stack can't go over 100,000,000, nor one player's buy-ins in a session over 1,000,000,000 (owner, 2026-12-09; SEC-04). A rebuy requested during a hand is added when the hand ends. (Host approval of buy-ins, HOST-001, still applies once built.) | `[C]` RQ-44 |
| HOST-003 | Pause and resume, between hands only: pausing during a hand shows "Pausing after this hand" and takes effect when it ends; everyone then sees "The host paused the game". Before the first hand the host may also shuffle seats (random re-seating among the occupied seats, server CSPRNG). | `[C]` RQ-30 |
| HOST-004 | Change blinds and ante, effective next hand. | `[C]` |
| HOST-005 | Adjust a player's stack with a mandatory reason (3–80 characters). Every adjustment is an event (`STACK_ADJUSTED`: who, by whom, from, to, reason) shown to all players as a notice and in the ledger timeline. It counts as a buy-in correction so the ledger stays zero-sum `[A]`. The host sets the new stack; for a player in the running hand the same change in chips is applied when the hand closes (E32). | `[C]` RQ-28 |
| HOST-006 | Remove a player: the removal takes effect after the current hand. While that hand runs the player keeps their seat, their cards and their normal action timer and may act and reconnect — a host cannot fold them or otherwise end their hand (owner, 2026-12-28). When the hand ends they are cashed out, their tab is disconnected and can no longer connect. (Marking a player away is the same: it takes effect after the current hand, per SEAT-006.) The host cannot be removed; nobody removes themselves (that is Leave seat). Until invite management exists (INV-001 revoke and new links), a removed player could follow the same invite link again as a new participant, still subject to seat approval `[A]`. | `[C]` |
| HOST-007 | Appoint co-hosts. Co-hosts have every host power except removing the host, appointing co-hosts, transferring host or ending the session (and ending a club). | `[C]` RQ-27 |
| HOST-008 | Transfer host to another signed-in participant ("Make host"); guests can't be host (RQ-83). A host disconnected for 5 minutes hands the table to the co-host who has been one longest, else the signed-in player seated longest, else another signed-in participant who is connected; with nobody eligible, host-only actions wait. When the original host returns nothing changes automatically: the current host can hand it back (owner, 2026-12-09; QA-06). | `[C]` |
| HOST-009 | Saved table presets (accounts only, Phase 9). | `[C]` |
| HOST-010 | Trigger a bomb pot for the next hand (Phase 6). | `[C]` |
| HOST-011 | Mute a player in chat (host and co-hosts; the host cannot be muted). | `[C]` RQ-33 |
| HOST-012 | Players tab (2026-12-04, host and co-hosts): every participant with seat, stack, status (playing, away, out of chips, asked for a seat, watching) and connection; Edit stack (HOST-005), Make/Remove co-host (host only), Mute/Unmute, Remove (with confirmation). | `[C]` |

### 8.5 Identity (`ID`)

Full rules: `security.md` §4.

| ID | Requirement | Source |
|---|---|---|
| ID-001 | Guests play with a nickname (2–20 chars) and no account. | `[C]` |
| ID-002 | Accounts are created only through `SignupPolicy`: `ALLOWLIST` now, `OPEN` later by configuration. | `[C]` |
| ID-003 | Sign-in method(s): `OQ-1`. | `OQ-1` |
| ID-004 | Guest → account mid-session moves that session's records to the account after confirmation. | `[C]` RQ-7 |
| ID-005 | ~~Age confirmation (18+, self-declared) at sign-up and guest join.~~ Removed: no age confirmation anywhere (create table, seat request, sign-up). | `[C]` RQ-61 (supersedes RQ-11) |
| ID-006 | Profile: display name, avatar (upload or initials), four-colour deck and theme preferences. | `[A]` |
| ID-007 | Account deletion: `OQ-5` (default: anonymize, hands keep a pseudonym). | `OQ-5` |

### 8.6 Engine (`ENG`)

All rules: `game-rules.md`. Summary requirements:

| ID | Requirement | Source |
|---|---|---|
| ENG-001 | Pure, deterministic engine with the contract in `game-rules.md` §1. | `[C]` |
| ENG-002 | Variant framework (`game-rules.md` §2) designed for all four variants, multiple boards and discards from Phase 1. | `[C]` |
| ENG-003 | NLHE (Phase 1); PLO4, Pineapple, DBO (Phase 5, pulled forward and built 2026-12-04: chosen at table creation, changeable in Game settings for the next hand; four hole cards laid out readably, the Pineapple discard prompt with a timer, two labelled boards with each board's winner; the own-hand label follows each variant's hand-use rule, one label per board). | `[C]` |
| ENG-004 | Integer chips, raise-to amounts, chip conservation. | `[C]` |
| ENG-005 | `viewFor` is the only producer of client-visible hand state. | `[C]` |
| ENG-006 | `game-rules.md` §19 test matrix is the acceptance gate for each phase's engine work. | `[C]` |

### 8.7 Home-Game Rules (`HOME`)

Rules: `game-rules.md` §15. Phase 6. All host-toggled, off by default.

| ID | Requirement | Source |
|---|---|---|
| HOME-001 | Run it twice (up to 2 runs, unanimous, 10 s prompt); not in Double Board Omaha (owner, 2026-12-21). | `[C]` RQ-18 |
| HOME-002 | Bomb pots: manual or every N hands, amount in BB, any variant, optional double board. | `[C]` RQ-19 |
| HOME-003 | 7-2 bounty (NLHE only; Pineapple until 2026-12-21, owner). | `[C]` RQ-20 |
| HOME-004 | Rabbit hunting. | `[C]` RQ-21 |
| HOME-005 | Show any subset of hole cards after a hand. | `[C]` RQ-22 |
| HOME-006 | Built 2026-12-04 (engine first): run it twice, rabbit hunting, show cards, 7-2 bounty, bomb pots (with double board), session bad beat jackpot, high hand, reveal hands at an all-in, rising blind levels, deal to away players, allow rebuys, plus decision time and time bank length and refill. All in the settings window (Players / Game / Preferences) with large segmented toggles; game settings use "Update on next hand"; presets are saved in the host's browser (RQ-54). Every setting is tested to change the game. | `[C]` |

### 8.8 Provably Fair (`FAIR`)

Protocol: `security.md` §5.

| ID | Requirement | Source |
|---|---|---|
| FAIR-001 | Always on: per-hand server commit, client seed commit-then-reveal, keyed shuffle. | `[C]` RQ-3, RQ-4 |
| FAIR-002 | Clients store commitments and their own seeds locally for later verification. | `[C]` |
| FAIR-003 | Seeds are revealed at session end, to participants only, with the disclosure shown before the session and on the verify page. | `[C]` RQ-2 |
| FAIR-004 | Verify page: runs the verifier in the browser for any hand of an ended session and reports verified, mismatch, server-only or seed missing. | `[C]` |
| FAIR-005 | A plain-language explanation of the protocol and the published verifier algorithm. | `[C]` |

### 8.9 Ledger & Settlement (`LEDG`)

| ID | Requirement | Source |
|---|---|---|
| LEDG-001 | The session ledger lists per player: buy-ins, rebuys, adjustments, cash-out, current stack, net. Visible to all participants during and after the session. | `[C]` |
| LEDG-002 | `net = cashOut + currentStack − (buyIns + rebuys + buyInAdjustments)`. Σ nets = 0 for every session, except chips held by a club jackpot (LEDG-006). | `[D]` |
| LEDG-003 | **Settlement view:** a list of transfers "A pays B n chips" that squares everyone up with the fewest transfers. Exact minimum for up to 12 non-zero players (zero-sum subgroup partition); deterministic greedy (largest debtor to largest creditor) beyond that, which needs at most n − 1 transfers. Ties broken by seat then join order. | `[C]` / `[A]` |
| LEDG-004 | Chips only. No currency anywhere; the view states that players settle outside the app. | `[C]` RQ-12 |
| LEDG-005 | Accounts get a lifetime ledger across sessions: per-session nets and lifetime totals, plus per-club totals. | `[C]` |
| LEDG-006 | A club jackpot appears in the session ledger as a separate "Club jackpot" line (drops in, payouts out). An ad-hoc table's session jackpot is returned pro rata to contributors at session end. | `[C]` RQ-23 |
| LEDG-007 | The ledger is a projection of table and hand events; it can be rebuilt from the log. | `[C]` INV-4 |
| LEDG-008 | Live ledger (2026-12-04): opened from the Menu by every participant, seated or not, and updated live (a `LEDGER` frame after every money event). Per player: total buy-in, rebuys (count and chips), host adjustments, cash-out, stack and net, plus a total row that sums to zero (the session jackpot is its own line, counted as chips held). Stacks are as of the end of the last hand: chips in a running hand count when it closes. A money timeline lists buy-ins, rebuys, adjustments (with who made them and why), jackpot payouts and cash-outs. CSV download (spreadsheet-safe: text that could run as a formula is prefixed with an apostrophe). After End session: the final ledger and the settlement (LEDG-003). | `[C]` |
| LEDG-009 | Payments against settlements (P4, 2026-12-07): after the session ends the settle-up list is fixed; payments are whole or partial, never more than what is left; a mistake is fixed by a reversal entry, never an edit; status outstanding / partly paid / completed; no notes. The live settle-up is a read-only preview. Who may record: `docs/ledger.md` §2. Accounts see their settlements across sessions in the lifetime ledger (LEDG-005). | `[C]` |

### 8.10 Clubs (`CLUB`) — Phase 9

| ID | Requirement | Source |
|---|---|---|
| CLUB-001 | An account can create a club: name, logo, default table settings. | `[C]` |
| CLUB-002 | Roles: owner, admin, member. Members are accounts; joining is by club invite link. | `[A]` |
| CLUB-003 | Club tables use club defaults and the club logo in the felt. | `[C]` RQ-41 |
| CLUB-004 | Session history for the club. | `[C]` |
| CLUB-005 | Seasons (start and end dates set by admins) with leaderboards: net chips, sessions played, hands played; minimum sessions to rank `[A]`. Guests never appear. | `[C]` / `[A]` |
| CLUB-006 | Club bad beat jackpot and high hand of the night (§8.11). | `[C]` |

### 8.11 Jackpot & High Hand (`JACK`) — Phase 9

| ID | Requirement | Source |
|---|---|---|
| JACK-001 | Host or club admin configures: qualifier per variant family, drop per pot, drop cap, payout split, minimum dealt in. | `[C]`, values `OQ-6` |
| JACK-002 | Drop and qualification follow `game-rules.md` §16. | `[C]` |
| JACK-003 | The jackpot balance is visible at the table between hands. | `[A]` |
| JACK-004 | Club jackpots carry over between sessions; ad-hoc table jackpots end with the session (LEDG-006). | `[C]` RQ-23 |
| JACK-005 | High hand of the night: shown in the session summary; recognition only. | `[C]` RQ-25 |

### 8.12 History, Replayer, Share, Export (`HIST`) — Phase 8

| ID | Requirement | Source |
|---|---|---|
| HIST-001 | Accounts can list their hands across sessions, filtered by table, club, variant and date. | `[C]` |
| HIST-002 | A hand's replay is available to its participants only after the session ends (INV-9). | `[C]` |
| HIST-003 | Visual replayer: step forward and back through every event, rendered from the viewer's perspective with the same redaction as live play. | `[C]` |
| HIST-004 | Share links: a participant creates a revocable link (≥ 128-bit token); anyone with it can view the replay with only shown cards. Names shown as at the table; the creator may anonymize names `[A]`. | `[C]` RQ-34 |
| HIST-005 | Export: NLHE and PLO4 in PokerStars hand-history text format; all variants in Vegas JSON; best-effort text for Pineapple and DBO. | `[C]` RQ-38 |
| HIST-006 | Last-hand summary during play, visual only, cleared next hand. | `[C]` RQ-35 |
| HIST-007 | History is a projection of the event log. | `[C]` |

### 8.13 Personal Stats (`STAT`) — Phase 8

| ID | Requirement | Source |
|---|---|---|
| STAT-001 | Accounts see their own VPIP, PFR, 3-bet %, BB/100, session graph and all-in EV line, per variant. | `[C]` |
| STAT-002 | Stats are visible only to the account itself, never to other users, and never on the table. | `[C]` INV-8 |
| STAT-003 | Stats include a session only after it ends. | `[C]` RQ-36 |
| STAT-004 | All-in EV uses equity at the moment of all-in (exact enumeration where cheap, seeded Monte Carlo otherwise), computed after the session, off the live path. It is a stat, not coaching. | `[C]` RQ-37 |
| STAT-005 | Stats are a rebuildable projection; definitions are versioned (`statsVersion`). | `[D]` |

Definitions `[D]`: VPIP = hands where the player voluntarily put chips in preflop / hands dealt (bomb pots excluded). PFR = hands with a preflop raise / hands dealt. 3-bet % = 3-bets / opportunities to 3-bet. BB/100 = net chips in big blinds per 100 hands. All-in EV = Σ (equity × pot at all-in − amount invested) instead of actual results.

### 8.14 Chat (`CHAT`)

| ID | Requirement | Source |
|---|---|---|
| CHAT-001 | Table chat for all participants, guests included. | `[C]` RQ-33 |
| CHAT-002 | Host and co-hosts can mute a player. | `[C]` |
| CHAT-003 | Rate-limited (a burst of 5, then one message every 2 s per player `[A]`), max 280 chars, plain text (line breaks become spaces), no links rendered as clickable. Chat needs a nickname (chosen with the seat request). Host settings: chat on/off, and "guests can chat" (off: only the host and co-hosts write). | `[A]` |
| CHAT-004 | Chat lives in live state only (the last 100 lines) and its player messages are deleted at session end; it is never in the event log. System notices about the table (settings, stack adjustments, co-hosts, mutes, removals) share the feed and stay after the end (RQ-48). | `[C]` |
| CHAT-005 | The server never posts hand information into chat (anti-HUD). | `[C]` INV-9 |

### 8.15 Interface & PWA (`UI`)

Full design: `design.md`.

| ID | Requirement | Source |
|---|---|---|
| UI-001 | Clients render only server-provided state and legal actions. | `[C]` |
| UI-002 | Buttons disable on click until `ACK` or `REJECT`. | `[A]` |
| UI-003 | Timers use the server deadline corrected by measured clock offset. | `[A]` |
| UI-004 | Disconnection shows a non-blocking banner; the last snapshot stays visible. | `[A]` |
| UI-005 | Landscape layout for wide viewports, portrait for tall ones, by aspect ratio. | `[C]` RQ-40 |
| UI-006 | Per-viewer themes as tokens plus assets (`design.md` §8). | `[C]` |
| UI-007 | Accessibility: four-colour deck, text alternatives, suits never by colour alone, 44 px targets, WCAG AA, reduced motion. | `[C]` |
| UI-008 | Installable PWA (manifest, icons, app shell cached). Play requires a connection. | `[C]` |
| UI-009 | Desktop keyboard shortcuts: F fold, K check, C call (a specific amount), A "Call any" (pre-action), R bet/raise, Enter confirm, Esc cancel. K is the only key that checks; C never checks; A always means "Call any" (owner, 2026-12-05). | `[C]` |
| UI-010 | Large, readable table: names, stacks, pot, bets, buttons and cards sized to the table and readable on laptop and phone (`design.md` §4.0). | `[C]` |
| UI-011 | Motion: dealing, board and showdown flips, chip movement (bets, sweep into pot, uncalled return, winnings with "+N"), fold, turn indicator, winner moment; scalable and switchable off; respects reduced motion (`design.md` §10.1). | `[C]` |
| UI-012 | Original synthesised sounds for every table moment in `design.md` §10.2, with mute and volume. | `[C]` |
| UI-013 | Emoji reactions from a fixed set, floating above the sender's seat for everyone, rate-limited server-side, not logged. | `[C]` |
| UI-014 | Personal settings (sound, volume, animations, four-colour deck, large card index), saved per browser. | `[C]` |

---

## 9. User Flows

### 9.1 Host creates a table and a guest joins

```mermaid
sequenceDiagram
    actor Host
    actor Guest
    participant C as Client (PWA)
    participant API as API + Identity
    participant T as Table Service
    Host->>C: Create table (variant, stakes, seats, rules)
    C->>API: POST /tables
    API->>T: initialize table (OPEN)
    API-->>C: tableId + invite URL
    Host-->>Guest: share link (outside the app)
    Guest->>C: open /join/{token}
    C->>API: GET /invites/{token} (preview)
    C->>API: POST /invites/{token}/join {} (nickname comes with the seat request, RQ-55)
    API-->>C: guest token + tableId (kept in localStorage)
    C->>T: WS HELLO
    T-->>C: TABLE_SNAPSHOT (viewFor NONE)
    Guest->>C: take seat 4, buy in 200
    C->>T: SIT {seat 4}, BUY_IN {200}
    T-->>Host: BUY_IN_REQUEST
    Host->>T: APPROVE_BUY_IN
    T-->>C: SEATS (broadcast), LEDGER_UPDATE
```

### 9.2 One hand with the fairness protocol

```mermaid
sequenceDiagram
    participant Cs as Clients
    participant T as Table Service
    participant F as Fairness module
    participant E as Engine
    participant L as Event Log
    Note over Cs,T: during previous hand / countdown
    T->>F: new serverSeed(h)
    T-->>Cs: FAIRNESS_COMMIT C_h
    Cs->>T: SEED_COMMIT c_i,h
    Note over T: hand start: fix dealt-in set and commits
    T-->>Cs: COMMITS_CLOSED (C_h + all commits)
    Cs->>T: SEED_REVEAL clientSeed_i,h
    T->>F: derive K_h, build Rng
    T->>E: newHand(config, modifiers, seats, button, Rng)
    E-->>T: state + events
    T->>L: append HAND_STARTED … (persist before ACK)
    T-->>Cs: per-seat viewFor frames
    Cs->>T: ACTION intents
    T->>E: apply
    T->>L: append events
    T-->>Cs: ACTION_APPLIED / STREET / HAND_RESULT
```

### 9.3 Reconnect
1. Client detects a dropped socket → reconnects with backoff (1, 2, 4 … 30 s cap). `[A]`
2. Sends `HELLO {tableId}` with its guest token or account access token.
3. Server checks the seat or membership → `SNAPSHOT` (current `viewFor`) + `seq`.
4. If it is the player's turn, the timer shows the remaining server time.
5. If the player was auto-folded or set to sitting out, the snapshot shows it with a notice.
6. Different device, guest: reclaim request → host approval → seat restored.

### 9.4 Session end and verify
1. Host ends the session (or 30 min idle) → current hand finishes.
2. Everyone seated is cashed out; ledger final; settlement computed.
3. Reveal bundle produced (`security.md` §5.7), available to participants.
4. Session summary page: ledger, settlement, high hand, verify link.
5. Verify page runs in the browser against locally stored commitments.

### 9.5 Guest signs in mid-session (Phase 7)
Guest taps Sign in → completes sign-in → confirms "Move tonight's seat and results to this account?" → server appends `GUEST_LINKED_ACCOUNT` → ledger and hands for this session now belong to the account.

---

## 10. Event Log & Data Model

### 10.1 Streams `[C]`
Two kinds of append-only stream, both versioned (INV-4, INV-5):

| Stream | Key | Contents |
|---|---|---|
| Table-session stream | `sessionId` | Session lifecycle, seats, buy-ins, rebuys, cash-outs, adjustments, host actions, settings changes, fairness commits, reveal, guest links |
| Hand stream | `handId` | Engine domain events (`game-rules.md` §18) |

Chat is not logged (CHAT-004). Presence is live state only.

### 10.2 Envelope `[A]`

```json
{
  "eventId": "evt_01J…",
  "stream": "hand",
  "streamId": "hand_01J…",
  "sessionId": "ses_01J…",
  "seq": 7,
  "type": "ACTION_TAKEN",
  "schemaVersion": 1,
  "occurredAt": "2026-12-02T20:21:33.512Z",
  "visibility": "PUBLIC",
  "payload": { "seat": 3, "alias": "sp_9f…", "action": "RAISE", "raiseTo": 60, "allIn": false,
               "context": { "street": "FLOP", "potBefore": 45, "amountToCall": 20, "stackBefore": 180,
                            "boards": [["Kh","7d","2c"]], "activeSeats": [3,5] } }
}
```

- `seq` is gapless per stream, starting at 1; duplicate `(streamId, seq)` is rejected.
- Corrections are `CORRECTION` events referencing `eventId` (admin only).
- Upcasters read every past `schemaVersion` into the current model.
- An event is persisted before its `ACK` (NFR-005).

### 10.3 Table-session events `[A]`
`SESSION_STARTED`, `TABLE_SETTINGS_CHANGED`, `PLAYER_JOINED`, `SEAT_TAKEN`, `SEAT_LEFT`, `BUY_IN_REQUESTED`, `BUY_IN_APPROVED`, `BUY_IN_DENIED`, `REBUY_APPROVED`, `CASH_OUT`, `STACK_ADJUSTED`, `SAT_OUT`, `SAT_IN`, `TIME_BANK_CHANGED`, `HOST_TRANSFERRED`, `COHOST_SET`, `PLAYER_REMOVED`, `TABLE_PAUSED`, `TABLE_RESUMED`, `BOMB_POT_SCHEDULED`, `SERVER_SEED_COMMITTED`, `CLIENT_SEED_COMMITTED`, `CLIENT_SEED_REVEALED` (restricted), `GUEST_SEAT_RECLAIMED`, `GUEST_LINKED_ACCOUNT`, `JACKPOT_PAID`, `SESSION_ENDED`, `SEEDS_REVEALED`.

### 10.4 Projections (derived, rebuildable) `[C]`

| Projection | Built from | Used by |
|---|---|---|
| Live table snapshot | Both streams | Table service recovery |
| Session ledger + settlement | Table-session stream + `HAND_CLOSED` (the session stream's `HAND_ENDED {handNumber}` marks where each hand closed, so a rebuild folds both streams in the original order) | Ledger screen, summary |
| Lifetime ledger | Session ledgers of accounts | Account ledger |
| Hand history index | Hand streams | History list, replayer |
| Personal stats | Hand streams (ended sessions) | Stats page |
| Club leaderboards | Session ledgers | Club pages |
| Jackpot balance | `JACKPOT_DROP`, `JACKPOT_PAID` | Table, ledger |

Projections run asynchronously and never block live play (INV-13). Each carries the version of its logic; a version change triggers a rebuild.

### 10.5 Relational entities `[A]`
Field-level detail is decided per phase; entities and key fields:

| Entity | Key fields |
|---|---|
| `User` | id, displayName, avatar, status, signInIdentifier (restricted), createdAt |
| `AllowlistEntry` | identifierNormalized (restricted), addedBy, addedAt |
| `GuestSession` | id, sessionId, nickname, tokenHash, expiresAt, linkedUserId? |
| `Table` | id, hostRef, clubId?, name, config (versioned), guestPolicy, status |
| `Session` | id, tableId, startedAt, endedAt?, revealReadyAt? |
| `Participant` | sessionId, alias, userId? or guestSessionId?, role (`HOST`,`COHOST`,`PLAYER`) |
| `Invite` | id, tableId, tokenHash, createdBy, expiresAt, revokedAt? |
| `HandMeta` | id, sessionId, handNumber, variant, startedAt, closedAt, participantAliases, schemaVersion, engineVersion |
| `ShareLink` | id, handId, tokenHash, createdBy, anonymized, revokedAt? |
| `Club`, `ClubMember`, `Season` | club settings, roles, dates |
| `Preset` | userId, name, config |

---

## 11. API (Proposed) `[A]`

> **This section is the original proposal, not the API as built.** Most of these paths and message names were never
> built. What exists: the HTTP routes in `apps/server/src/app.ts` (`/api/health`, `/api/tables`, `/api/invites/…`,
> `/api/tables/{id}/fairness`, and the ledger under `/api/v1/`), and the WebSocket messages, typed and validated in
> `packages/protocol/src/index.ts` (`HELLO`, `SNAPSHOT`, `SNAPSHOT_DIFF`, …). `docs/feature-inventory.md` §13 lists
> them with their tests.

Transport: HTTPS JSON API + WebSocket `[C]`. Exact framework: `TD-009`, `TD-010`.

### 11.1 Conventions
- Base path `/api/v1`; JSON; opaque type-prefixed IDs; ISO-8601 UTC.
- Cursor pagination: `?cursor=&limit=1..100` → `{items, nextCursor}`.
- Mutating requests accept `Idempotency-Key`.
- Error envelope: `{ "error": { "code": "INVITE_EXPIRED", "message": "…", "details": {} } }`.
- Auth (as built): the guest token or the account's access token, sent in the WebSocket's `HELLO`, in the body or as a Bearer header; no cookies (`docs/security.md` §4.3).

### 11.2 REST

| Method | Path | Purpose | Who |
|---|---|---|---|
| POST | `/auth/*` | Sign-in endpoints (`OQ-1`) | public |
| GET / PATCH / DELETE | `/me` | Profile, preferences, delete (`OQ-5`) | account |
| POST | `/tables` | Create table | account or guest (`OQ-2`) |
| GET | `/tables/{id}` | Table metadata and public seat view | participant |
| PATCH | `/tables/{id}` | Settings (next hand) | host, co-host |
| POST / GET | `/tables/{id}/invites` | Create / list invites | host, co-host |
| DELETE | `/tables/{id}/invites/{inviteId}` | Revoke | host, co-host |
| GET | `/invites/{token}` | Preview | public |
| POST | `/invites/{token}/join` | Join as guest `{nickname}` or account | public / account |
| GET | `/sessions/{id}/ledger` | Ledger + settlement | participant |
| GET | `/sessions/{id}/summary` | Summary (ended only) | participant |
| GET | `/sessions/{id}/reveal` | Reveal bundle; `409 SESSION_LIVE` until ended | participant |
| GET | `/sessions/{id}/hands` | Hand list; `409 SESSION_LIVE` until ended | participant |
| GET | `/hands/{id}/replay` | Redacted replay; `409 SESSION_LIVE` until ended | hand participant |
| GET | `/hands/{id}/export?format=pokerstars\|json` | Export (Phase 8) | hand participant (account) |
| POST / DELETE | `/hands/{id}/share` | Create / revoke share link | hand participant |
| GET | `/share/{token}` | Shared replay (shown cards only) | public |
| GET | `/me/hands`, `/me/ledger`, `/me/stats` | History, lifetime ledger, stats | account |
| POST | `/settlements/{id}/payments`, `/payments/{id}/reverse` | Record a payment (chips, all or part of what is left) / reverse one (P4, `docs/ledger.md`) | payer or payee (account) |
| CRUD | `/clubs`, `/clubs/{id}/members`, `/clubs/{id}/seasons`, `/clubs/{id}/leaderboard`, `/clubs/{id}/jackpot` | Clubs (Phase 9) | club roles |
| CRUD | `/presets` | Table presets | account |
| CRUD | `/admin/allowlist` | Sign-up allowlist | platform admin |

**Hard rule:** no endpoint returns history, replays, exports, stats or seeds for a session that has not ended (INV-8, INV-9).

### 11.3 WebSocket protocol

Endpoint `/ws`, authenticated on upgrade. Frames: `{ "type", "tableId", "intentId"?, "payload" }`. Every state-bearing server frame carries `seq`.

**Client → server**

| Type | Payload | Notes |
|---|---|---|
| `JOIN_TABLE` / `RESUME` | `{tableId}` / `{tableId, lastSeq}` | Access re-checked |
| `SIT` / `LEAVE_SEAT` | `{seat}` / `{}` | Leave = cash out after hand |
| `BUY_IN` / `REBUY` | `{amount}` | Host approval if required |
| `SIT_OUT` / `SIT_IN` | `{}` | |
| `BLIND_CHOICE` | `{choice: WAIT_FOR_BB \| POST_BB}` | |
| `SEED_COMMIT` / `SEED_REVEAL` | `{handNo, commit}` / `{handNo, seed}` | §5.3 of `security.md` |
| `ACTION` | `{handId, action, amount?}` | `amount` = raise-to |
| `DISCARD` | `{handId, card}` | Pineapple |
| `RIT_VOTE` | `{handId, vote}` | |
| `SHOW_CARDS` | `{handId, cards[]}` | Post-hand or at showdown |
| `RABBIT_HUNT` | `{handId}` | |
| `USE_TIME_BANK` | `{handId}` | Optional manual use |
| `CHAT` | `{text}` | |
| `RECLAIM_SEAT` | `{nickname}` | Guest on new device |
| Host: `START`, `APPROVE_BUY_IN`, `DENY_BUY_IN`, `ADJUST_STACK`, `PAUSE`, `RESUME_TABLE`, `SET_BLINDS`, `REMOVE_PLAYER`, `SET_COHOST`, `TRANSFER_HOST`, `TRIGGER_BOMB_POT`, `MUTE`, `APPROVE_RECLAIM`, `END_SESSION` | various | Role-checked |
| `PING` | `{t}` | Every 15 s |

**Server → client**

| Type | Notes |
|---|---|
| `TABLE_SNAPSHOT` | Full `viewFor` + table state + `seq` |
| `SEATS`, `PRESENCE`, `LEDGER_UPDATE` | Broadcast |
| `FAIRNESS_COMMIT`, `COMMITS_CLOSED`, `SEED_REVEAL_REQUEST` | Fairness protocol |
| `HAND_STARTED` | Button, blinds, own hole cards only |
| `TURN` | To acting seat only: legal actions, `minRaiseTo`, `maxRaiseTo`, presets bounds, `deadline`, time bank |
| `ACTING` | To others: which seat is acting and its deadline |
| `DISCARD_REQUEST`, `RIT_REQUEST` | To the seats that must answer |
| `ACTION_APPLIED`, `STREET`, `SHOWDOWN`, `HAND_RESULT` | Broadcast, redacted |
| `POST_HAND` | Show-cards, rabbit-hunt and bounty availability |
| `CARDS_SHOWN`, `RABBIT`, `BOUNTY` | Broadcast |
| `BUY_IN_REQUEST`, `RECLAIM_REQUEST` | To host and co-hosts |
| `CHAT` | Broadcast |
| `ACK` / `REJECT` | `{intentId}` / `{intentId, code}` |
| `SESSION_ENDED` | With summary link |
| `PONG` | `{t, serverTime}` clock sync |
| `ERROR` | `{code, message}` |

Frames identify players by alias only (`security.md` §7).

### 11.4 Error codes `[A]`
`UNAUTHENTICATED`, `NOT_ALLOWLISTED`, `NOT_PARTICIPANT`, `NOT_HOST`, `GUESTS_NOT_ALLOWED`, `INVITE_INVALID`, `INVITE_EXPIRED`, `INVITE_REVOKED`, `SESSION_ENDED`, `SESSION_LIVE`, `TABLE_FULL`, `SEAT_TAKEN`, `ALREADY_SEATED`, `BUY_IN_OUT_OF_RANGE`, `BUY_IN_PENDING`, `REBUY_LIMIT`, `NOT_YOUR_TURN`, `ILLEGAL_ACTION`, `BAD_AMOUNT`, `BAD_CARD`, `NOT_OFFERED`, `STALE_HAND`, `HAND_IN_PROGRESS`, `SEED_MISMATCH`, `MUTED`, `RATE_LIMITED`, `VALIDATION`, `INTERNAL`.

---

## 12. Non-Functional Requirements

| ID | Category | Requirement | Source |
|---|---|---|---|
| NFR-001 | Latency | Intent → broadcast p95 ≤ 250 ms, p99 ≤ 500 ms (same region) | `[A]` |
| NFR-002 | Latency | Engine `apply()` p99 ≤ 2 ms | `[A]` |
| NFR-003 | Latency | Fairness steps add ≤ 300 ms at hand start, hidden inside the between-hands countdown | `[A]` |
| NFR-004 | Scale (v1) | 100 concurrent tables, 900 concurrent connections | `[C]` RQ-15 |
| NFR-005 | Durability | An acknowledged action is never lost: event persisted before `ACK` | `[C]` |
| NFR-006 | Recovery | Table service restart: in-progress hands resume within 10 s | `[C]` |
| NFR-007 | Availability | 99.5% monthly for live play | `[A]` |
| NFR-008 | Isolation | Projection, stats or export outages have zero effect on live play (INV-13) | `[C]` |
| NFR-009 | Observability | Traces and metrics with `tableId`/`handId` correlation; no private data in telemetry | `[C]` |
| NFR-010 | Reproducibility | Any hand replayable bit-for-bit given its `engineVersion` and seeds | `[C]` |
| NFR-011 | Client | First load on a mid-range phone over 4G ≤ 3 s to interactive; 60 fps table animations, degraded gracefully | `[A]` |
| NFR-012 | Testability | Engine ≥ 95% branch coverage; every rule change tested | `[C]` |
| NFR-013 | Backups | Relational store and event log daily; restore tested quarterly | `[C]` |

---

## 13. Edge Cases

| # | Case | Expected behaviour | Ref |
|---|---|---|---|
| E1 | Player disconnects on their turn | Timer runs; time bank, then check if legal else fold | SEAT-003 |
| E2 | Guest closes tab, returns on same browser | The token in `localStorage` restores the seat | SEAT-008 |
| E3 | Guest returns on a new device | Reclaim request; host approves; old token revoked | SEAT-008 |
| E4 | Duplicate intent (retry) | Same `intentId` → same `ACK`, applied once | §11.3 |
| E5 | Action arrives after timeout | `REJECT STALE_HAND` or `NOT_YOUR_TURN` | SEAT-003 |
| E6 | Bet below minimum but not all-in | `REJECT BAD_AMOUNT` | `game-rules.md` §8.3 |
| E7 | Pot-limit all-in above pot maximum | `REJECT BAD_AMOUNT` | `game-rules.md` §8.4 |
| E8 | Pineapple discard timeout | Third card dealt is discarded | `game-rules.md` §9 |
| E9 | 9-handed DBO all-in, RIT enabled | RIT not offered (deck capacity) | `game-rules.md` §4.4 |
| E10 | One player votes no on RIT | One run | HOME-001 |
| E11 | 7-2 winner wins uncontested | Must show both cards in the post-hand window to collect | HOME-003 |
| E12 | Bounty payer has fewer chips than bounty | Pays their whole stack | HOME-003 |
| E13 | Rabbit hunt requested after showdown | Not offered | HOME-004 |
| E14 | Host changes blinds mid-hand | Applies next hand | TBL-005 |
| E15 | Host ends session mid-hand | Hand finishes, then session ends | TBL-006 |
| E16 | Host disconnects | Co-hosts act; otherwise host-only actions wait | HOST-008 |
| E17 | Rebuy requested mid-hand | Queued for between hands | HOST-002 |
| E18 | Player busts | Seat stays as "Out of chips" until they buy in again (any amount ≥ min) or leave | HOST-002 |
| E19 | Only two players and one busts | Table returns to `OPEN`; no hand starts | TBL-004 |
| E20 | 3-handed → heads-up | Heads-up blinds and order next hand | `game-rules.md` §5.3 |
| E21 | Client commits seed but never reveals | Seat excluded from key; "seed missing" | `security.md` §5.4 |
| E22 | No client reveals | Server-only hand, flagged on verify page | `security.md` §5.4 |
| E23 | Verifier mismatch | Shown as mismatch with detail; incident process | `security.md` §12 |
| E24 | Player asks for hand history mid-session | `409 SESSION_LIVE`; last-hand summary only | INV-9 |
| E25 | Opponent mucked at showdown | Never rendered by any Vegas screen; computable from seeds after session end (disclosed) | `security.md` §5.7 |
| E26 | Same player in two tabs | One seat; both tabs show the same view | SEAT-011 |
| E27 | Expired invite | `410 INVITE_EXPIRED` with friendly message | INV-002 |
| E28 | Guest opens link to a no-guest table | Prompted to sign in; `403 GUESTS_NOT_ALLOWED` if they decline | INV-005 |
| E29 | Non-allowlisted person tries to sign up | `403 NOT_ALLOWLISTED`; can still play as guest where allowed | ID-002 |
| E30 | Guest signs in mid-hand | Link applies at hand end | ID-004 |
| E31 | Server restart mid-hand | Hand resumes from snapshot + log | TBL-009 |
| E32 | Stack adjustment by host | Applied between hands, visible in audit log, ledger stays zero-sum | HOST-005 |
| E33 | Schema v1 event read after v2 deploy | Upcaster reads it; replay identical | §10.2 |
| E34 | Client clock skew | Timer uses server deadline + offset | UI-003 |
| E35 | Settlement with 13+ non-zero players | Greedy algorithm, ≤ n − 1 transfers | LEDG-003 |

---

## 14. Testing Strategy

| Layer | What | Gate |
|---|---|---|
| Engine unit + fixtures | `game-rules.md` §19 per phase | 100% of listed tests; ≥ 95% branches |
| Engine properties | Conservation, determinism, replay per variant and modifier | 100k hands each |
| Fairness | Commit order, derivation vectors, verifier against fixtures, missing-seed cases | Published test vectors |
| Event log | Append-only, gapless `seq`, upcasters, rebuild projections | EVT tests |
| Projections | Ledger zero-sum, settlement minimality (exhaustive for small n), stats against fixtures | Fixture values match |
| Protocol | WS contract tests, de-dup, `seq` gaps, redaction snapshots per recipient | No leaks |
| Authorization | Endpoint × role matrix | All green |
| Integration | 6 clients × 100 hands with forced disconnects | Zero invariant violations |
| UI | Visual regression per theme and state (`design.md` §7), accessibility audit | WCAG AA |
| Chaos | Projection workers down, restart mid-hand | Live play unaffected |
| Log scrub | Card, seed and token patterns absent from logs | Build fails otherwise |

---

## 15. Roadmap

Phases, tasks and exit criteria: `mvp-plan.md`. MVP = Phases 0–6 `[C]`.

---

## 16. Resolved Questions

Answered by the owner on 2026-12-02. Tagged `[C]` wherever used.

| ID | Question | Answer |
|---|---|---|
| RQ-1 | Sign-up model | Invite-only allowlist managed by the owner; designed so open sign-up is a configuration change |
| RQ-2 | Seed reveal | At session end, to participants only, with the disclosure in the UI |
| RQ-3 | Provably fair mode | Always on |
| RQ-4 | Client seeds | Commit-then-reveal |
| RQ-5 | Session end | Host ends it, or 30 min with no hands |
| RQ-6 | Guest hosting | Allowed; presets, clubs and jackpot carryover need an account |
| RQ-7 | Guest signs in mid-session | Current session's ledger and hands move to the account after confirmation; nothing earlier |
| RQ-8 | Guest reconnect | Browser token; other device → host-approved reclaim |
| RQ-9 | Ledger after session | Host and logged-in players keep it; guests shown by nickname; guests cannot retrieve it later (see `OQ-3` for the access window) |
| RQ-10 | Guests in stored hands | Per-session pseudonym, never linked across sessions |
| RQ-11 | Age gate | ~~Self-declared 18+ at sign-up and guest join~~ Superseded by RQ-61 |
| RQ-12 | Ledger units | Chips only; no currency anywhere |
| RQ-13 | MVP | Phases 0–6 (owner's phase order) |
| RQ-14 | Straddle, missed blinds, spectators | No straddle; wait for BB or post; no spectators |
| RQ-15 | Scale | 100 concurrent tables, 900 connections |
| RQ-16 | Pineapple discard | After preflop betting, simultaneous; timeout discards the third card dealt |
| RQ-17 | DBO odd chip | Board 1 half first, then clockwise from the button |
| RQ-18 | Run it twice | Up to 2 runs, unanimous, 10 s prompt, default once |
| RQ-19 | Bomb pots | Manual or every N hands; amount in BB; any variant; host toggle for double board |
| RQ-20 | 7-2 bounty | Any 7-2, must be shown; Hold'em and Pineapple (after discard); every other dealt-in player pays, capped by stack |
| RQ-21 | Rabbit hunt | Any player may request; shown to all; real deal order with burns |
| RQ-22 | Show cards in Omaha | Any subset |
| RQ-23 | Jackpot scope | Per club, carries over; ad-hoc tables have a session jackpot returned pro rata at end |
| RQ-24 | Jackpot rules | Separate qualifiers for Hold'em and Omaha; no flop, no drop; ≥ 4 dealt in; both hole cards must play |
| RQ-25 | High hand | Recognition only |
| RQ-26 | Odd chip, button | Odd chip clockwise from the button; simple moving button |
| RQ-27 | Co-host powers | Everything except removing the host or ending the club (also: appointing co-hosts, transferring host, ending the session `[A]`) |
| RQ-28 | Stack adjustments | Visible to all players in the audit log |
| RQ-29 | Rebuys | *Superseded by RQ-44* |
| RQ-30 | Pause | Between hands only |
| RQ-31 | Time bank | 60 s per session, +5 s every 10 hands |
| RQ-32 | Auto sit-out | After 2 consecutive timeouts |
| RQ-33 | Chat | Everyone incl. guests; host can mute; deleted at session end |
| RQ-34 | Share links | Anyone with the link; shown cards only |
| RQ-35 | Last hand during play | Visual summary only, no structured log |
| RQ-36 | Own stats timing | Updated only after the session ends |
| RQ-37 | All-in EV | Allowed: a stat, not coaching |
| RQ-38 | Export | PokerStars format for NLHE and PLO; Vegas JSON for all; best-effort text for Pineapple and DBO |
| RQ-39 | Default theme | Classic red. *Superseded by RQ-62: Jade* |
| RQ-40 | Layout selection | By aspect ratio |
| RQ-41 | Host theme control | Club logo yes; theme is each viewer's choice |
| RQ-42 | CODEOWNERS | `@Arjav1512` |
| RQ-43 | Numbering | Requirements and questions restart for the new plan |
| RQ-44 | Buy-ins and rebuys (2026-12-02) | No maximum buy-in. Rebuys unlimited, any time between hands, each at least the min buy-in |
| RQ-45 | Run-it-twice votes (2026-12-02) | Shown live as players agree ("<name> wants to run it twice"); asked of every player in the pot every time (no "always" setting); 10 s, no answer = decline. The first "no" decides at once (2026-12-04) |
| RQ-46 | Ending a session (2026-12-02) | Minimal host "End session" now: finish the hand, return the session jackpot pro rata, show final stacks, stop dealing (no ledger yet) |
| RQ-47 | Co-hosts (2026-12-02) | Host-only "Make co-host" now, so co-hosts can change table settings |
| RQ-48 | Player chat (2026-12-02) | ~~Not now~~ Superseded by RQ-60 (chat in scope). Settings changes and table events go to a system-only notices feed |
| RQ-49 | Home-game rules timing (2026-12-02) | Run it twice, rabbit hunt, 7-2, bomb pots, high hand and the session bad beat jackpot pulled forward from Phase 6/9 into the table-experience work |
| RQ-50 | Reactions (2026-12-02) | Fixed set 😂 😮 🔥 😡 👏 🙏 💀 🃏, 1 per 2 s per player |
| RQ-51 | Own hand strength (2026-12-03) | Show each player the name of their own made hand only (never others', never draws or odds); host setting, default on. INV-8 amended |
| RQ-52 | Live log (2026-12-03) | Host setting, default off; banner when on; public actions only; no API; not downloadable during play. INV-9 amended. Built 2026-12-04: the server writes sentences from PUBLIC hand events only (the last 400 lines) and sends them over the table's WebSocket only while the setting is on; turning it off clears every client's copy |
| RQ-53 | Opponent stats (2026-12-03) | None on the table, ever |
| RQ-54 | Table presets (2026-12-03) | Saved in the host's browser for now (before accounts) |
| RQ-55 | Invite link (2026-12-03) | Opens the table straight away with public information only; nickname and stack are asked in the seat popover; the host approves seat requests (HOST-001) |
| RQ-56 | Deal to away players (2026-12-03) | Host setting, default off: away players are dealt in, post blinds, and instantly check or fold |
| RQ-57 | Sound files (2026-12-03) | Kenney CC0 packs first (Casino Audio, Interface Sounds, Music Jingles); ask the owner only if something is missing; every file listed in `docs/asset-licenses.md` |
| RQ-58 | Sound default (2026-12-03) | On by default at 70% volume (resolves OQ-8) |
| RQ-59 | Provably fair shuffle (2026-12-03) | Its own branch, right after the table-experience branch |
| RQ-61 | Age gate removed (2026-12-03) | No "I am 18 or older" checkbox anywhere: not on create table, the seat popover, guest join or sign-up; the protocol has no age field. It added friction and is not needed for a play-money game among friends (supersedes RQ-11) |
| RQ-60 | Player chat (2026-12-03) | Now in scope (replaces RQ-48): rate limited, host can mute, guests per host setting, deleted at session end |
| RQ-62 | Counter design system (2026-12-04) | `docs/design-system/` is the source of truth for the UI and replaces the earlier look in `design.md`. Themes Jade (default, replaces RQ-39's classic red), Oxblood, Ink and Carbon ship now, each viewer's own choice (RQ-41 unchanged) |
| RQ-63 | Hand log during play (2026-12-04) | Finished hands appear in the hand log only while the live log is on; with it off, only the last hand's summary (INV-9 and E24 unchanged) |
| RQ-64 | Fairness claims (2026-12-04) | The landing page's "Provably fair shuffle" point and the results page's "Shuffles are now verifiable" stay hidden until the verifiable shuffle ships |
| RQ-65 | Own hand label wording (2026-12-04) | Made-hand names only ("Pair of kings", drawn "Pair of K" since 2026-12-17, foundations §8.3), never board-relative terms like "Top pair" (INV-8) |
| RQ-66 | Rising blinds wording (2026-12-04) | Keep the ladder; level lengths 15 / 20 / 30 minutes; subtitle "Blinds rise every level" |
| RQ-67 | Timer choices (2026-12-04) | Action timer 15 / 20 / 30 s, time bank Off / 30 / 60 s; defaults stay 30 s and 60 s; time bank refills every 10 hands (fixed) |
| RQ-68 | Who can chat (2026-12-04) | "Everyone / Hosts only" (today's guest-chat behaviour) plus the Chat on/off switch; watchers never write |
| RQ-69 | Approve added chips (2026-12-04) | Host setting, off by default: players add chips freely unless the host turns approval on; then the host or a co-host approves. Requests, approvals and denials are ledger events |
| RQ-70 | Table size (2026-12-04) | Shown read-only in settings; set when the table is created |
| RQ-71 | Reactions (2026-12-04) | Fluent emoji set 👍 😂 😮 😭 🔥 👏 🙏 🤡 plus quick phrases ("Nice hand", "GG", "Unlucky", "Ship it") |
| RQ-72 | Mark paid (2026-12-04) | Shared with everyone at the table and recorded in the ledger events. Superseded by P4 (2026-12-07, LEDG-009): Record payment, partial payments and reversals after the session ends |
| RQ-73 | Run it twice reveal (2026-12-04) | "Reveal hands at an all-in" stays a separate setting; the vote shows both hands face up only when it is on |
| RQ-74 | Jackpot qualifier wording (2026-12-04) | "Quads or better" is wording only; the qualifier choice and OQ-6 values stay |
| RQ-75 | Settings the design does not draw (2026-12-04) | Built from the closest specified component in the matching section, marked SPEC-GAP |
| RQ-76 | Preferences (2026-12-04) | Keep the keyboard shortcuts toggle (SPEC-GAP); "Larger cards" was kept too, then removed on 2026-12-17: it never did anything, and the cards now fill the room a full table and the 44 pt targets leave; volume and the sound Test button return when sounds are approved |
| RQ-77 | Sit with away set (2026-12-04) | Dropped from the seat request UI |
| RQ-78 | Your-turn alert (2026-12-04) | Tab title and screen-reader message only until sounds are approved |
| RQ-79 | Create table settings (2026-12-04) | Create table sends rising blinds and house rules through the existing settings update right after creating; no protocol change |
| RQ-80 | Buy-in wording (2026-12-04) | Waiting room shows "min N", never a range (RQ-44) |
| RQ-81 | Assets (2026-12-04) | Geist and Geist Mono (SIL OFL) and Microsoft Fluent Emoji Flat (MIT), self-hosted, recorded in `docs/asset-licenses.md` |
| RQ-82 | Sign-in method (2026-12-06, was OQ-1) | Pilot: Supabase Auth email + password, email confirmation off, public sign-up closed; passwords reset by the owner in the Supabase dashboard until custom SMTP (Resend) is set up (ADR 0005). **Replaced by P5, live 2026-12-17:** open sign-up with an emailed numeric code, then a password; Forgot password by the same code (ADR 0005 amendment) |
| RQ-83 | Guest hosting (2026-12-06, was OQ-2) | Only signed-in accounts can create tables; guests still join by invite |
| RQ-84 | Retention (2026-12-06, was OQ-4) | Guest-only sessions purged after 30 days; account sessions kept until account deletion |
| RQ-85 | Account deletion (2026-12-06, was OQ-5) | Anonymize: the player becomes a pseudonym in others' histories |
| RQ-86 | Allowlist management (2026-12-06, was OQ-7) | The owner creates pilot accounts in the Supabase dashboard; that is the allowlist |
| RQ-87 | Server restart mid-hand (2026-12-06) | The hand in progress is cancelled (`HAND_VOIDED`) and every stack returns to its value before the hand; the deck is never stored. The table comes back paused until the host resumes |
| RQ-88 | Settlements across sessions (2026-12-06) | Settlements stay per session (with partial payments), plus a cross-session summary for accounts; guests stay within their session's settlements |

---

## 17. Open Questions

Interim defaults are `[A]` and configurable.

| ID | Question | Interim default | Needed by |
|---|---|---|---|
| OQ-3 | How long can guest participants open an ended session's summary, ledger and verify page? | 30 days via browser token | Phase 3 |
| OQ-6 | Jackpot default values: qualifiers per family, drop size, cap, payout split | Hold'em: quad 8s or better; Omaha: quad 8s or better; drop 1 BB; cap 100 BB per session; split 50/25/25 | Phase 9 |

---

## 18. Assumptions Register

Key `[A]` items an agent will meet (full list: every `[A]` tag in the docs):

| Area | Assumption |
|---|---|
| Defaults | Blinds 1/2, buy-in 40–200 BB, 9 seats, 30 s timer, 5 s between hands |
| Rules | Pineapple betting is no-limit; cumulative incomplete raises reopen; 7-2 requires winning the entire main pot |
| Fairness | Reveal deadline 2 s; notice after 3 consecutive missing seeds |
| Ledger | Stack adjustments count as buy-in corrections; settlement exact up to 12 players |
| Host | Host disconnect with no co-host pauses host-only actions |
| Share | Creator may anonymize names on share links |

---

## 19. Glossary

| Term | Meaning |
|---|---|
| Bomb pot | Everyone antes a set amount and the hand starts on the flop |
| Burn card | Card discarded face down before dealing board cards |
| DBO | Double Board Omaha |
| Discard | Pineapple: dropping one of three hole cards before the flop |
| HUD | Heads-up display of opponent stats; banned on Vegas |
| PLO4 | Pot-Limit Omaha with four hole cards |
| Rabbit hunt | Showing the board cards that would have come after a hand ended early |
| Run it twice | Dealing the remaining board twice after an all-in and splitting each pot |
| Raise-to | Bet amount expressed as the street total, not the increment |
| Scoop | Winning every portion of a pot |
| Seed commitment | A hash published before a seed is revealed, so the seed cannot be changed later |
| 7-2 game | Winning a pot with 7-2 earns a bounty from every other player |

---

## 20. Traceability

| Requirement area | Rules | Security | Design | Phase |
|---|---|---|---|---|
| ENG | `game-rules.md` §1–14, §19 | INV-6 | — | 1, 5 |
| HOME | `game-rules.md` §15 | — | `design.md` §6 | 6 |
| FAIR | `game-rules.md` §4 | §5 | `design.md` §5.9 | 2, 4 |
| TBL, INV, SEAT, HOST, CHAT | — | §4, §6, §8 | `design.md` §4–6 | 3 |
| LEDG | `game-rules.md` §12.4 | INV-11 | `design.md` §5.4 | 3, 7 |
| ID | — | §4 | `design.md` §5.2 | 3, 7 |
| HIST, STAT | — | §7 | `design.md` §5.6–5.7 | 8 |
| CLUB, JACK | `game-rules.md` §16 | — | `design.md` §5.8 | 9 |
| UI | — | §7 | all | 3, 4 |
