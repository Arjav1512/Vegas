# security.md — Vegas

> Security, privacy and fairness rules. Any change that weakens a rule here MUST be rejected or escalated to the owner.
> Related: `PRD.md` §8.5 (identity), §10 (event log), §11 (API); `game-rules.md` (what the engine reveals); `technical-decisions.md` (crypto primitives, `TD-013`).
> Tags: `[C]` confirmed by the owner, `[D]` derived, `[A]` assumption, `OQ-n` open (`PRD.md` §17).

## 1. Invariants (hard gates)

| ID | Rule | Verify |
|---|---|---|
| INV-1 | **Server authoritative.** Clients send intents. The server never trusts client game state, cards, amounts or legality. | Fuzz forged and illegal intents → all rejected |
| INV-2 | **Hidden information stays hidden.** Hole cards, discards, burn cards, undealt deck order and seeds never reach another client, a log, a trace, an error or an API during the session. The only exception is the session-end seed reveal to participants (§5.7). | Per-recipient payload snapshots; log-scrub tests |
| INV-3 | **`viewFor` is the only producer of client-visible hand state.** | Code review item; architecture test that no other path serializes `HandState` |
| INV-4 | **Append-only event log.** No updates or deletes of individual events; corrections are new events. History, replays, the ledger and stats are derived from the log. | No UPDATE/DELETE path; store permissions; rebuild-from-log tests |
| INV-5 | **Versioned events.** Every event carries `schemaVersion`; old events stay replayable. | Replay fixtures per schema version |
| INV-6 | **Pure, deterministic engine.** No I/O, injected RNG, integer chips. | Property tests; CI purity check |
| INV-7 | **Table access** requires a valid, unexpired, unrevoked invite token, or an existing seat or membership. | Expired, forged and revoked token tests |
| INV-8 | **No in-hand assistance.** No HUD, equity, odds or opponent stats on the table, or from any endpoint, during a hand. No hand-strength label for anyone else's hand. **Amended 2026-12-03 (RQ-51):** a player may see the name of *their own* current made hand (for example "Pair of jacks"), computed by the server from only their own cards and the public board, sent only in that player's own frame, and only when the host setting "Show my hand strength" is on (default on). With the label, the same frame may carry the five cards that make that hand (per board), so the client can highlight them (owner, 2026-12-06): they are the viewer's own cards and public board cards only. Never draws, outs, odds, equity or rankings against other hands. | UI review checklist; API tests for 409 on live data; test that no frame carries another player's label |
| INV-9 | **No machine-readable hand log during play** (§7). **Amended 2026-12-03 (RQ-52):** the host may turn on a human-readable live log of public actions (default off). When it is on, every player sees a banner saying so; it shows only what already happened in public view (actions, amounts, board, shown cards), is rendered for reading, is not downloadable during the session, and has no API. | Contract tests on the WebSocket protocol; no history endpoints for live sessions |
| INV-10 | **No single party controls the deck.** The server commits to its seed before any client seed is revealed, and client seeds are committed before any is revealed (§5). | Protocol tests; verifier fixtures |
| INV-11 | **Integer chips, conserved.** Stacks, pots, jackpot balance and ledger always reconcile. | Property tests; ledger reconciliation tests |
| INV-12 | **Play money only.** No payments, no cash-out value, no currency anywhere in the product. | Review checklist |
| INV-13 | **Live play never blocks** on projections, stats, exports or any non-live work. | Chaos tests (projection workers down) |

---

## 2. Threat Model

| Threat | Asset | Control |
|---|---|---|
| Client sends forged action or amount | Game integrity | Engine validation, `legalActions` only (INV-1) |
| Client reads opponent cards from a payload | Hidden info | `viewFor` single path (INV-2, INV-3) |
| Hole cards or seeds in logs, traces or errors | Hidden info | Typed redaction, log scrubber test (§8) |
| Server operator stacks the deck | Fairness | Commit-reveal with client seeds (§5) |
| A player biases the deck with their seed | Fairness | Client seed commit-then-reveal (§5.3) |
| Operator leaks live cards to a friend | Fairness | **Not prevented** by the protocol (§5.8); mitigated by access controls on restricted data and audit |
| Third-party HUD scrapes the table | Fairness | No hand log during play, per-session aliases, no live history or stats endpoints (§7) |
| Invite link guessing or reuse | Table access | ≥ 128-bit tokens, hashed, TTL, revocable, rate-limited (§6) |
| Guest seat hijack | Seat integrity | Guest token bound to the seat; host-approved reclaim (§4.3) |
| Session theft | Accounts | Short-lived access tokens checked on every request (§4.6); sign-out; HTTPS/WSS; a CSP that allows only the app's own scripts |
| Replayed WebSocket frames or duplicate intents | Integrity | `intentId` de-dup, `seq`, `STALE_HAND` |
| Another site calling the API or opening a socket in a player's browser (cross-site WebSocket hijacking) | Table access | `ALLOWED_ORIGINS` allowlist on every API request and on the WebSocket upgrade (browsers do not apply CORS to sockets); CORS headers only for allowed origins; Vercel previews are not on the list (decisions D5, D15; `docs/deployment.md`) |
| Script injection in the web app | Guest tokens, hidden info on screen | Content-Security-Policy on Vercel: scripts and styles from the app only, connections only to the game server, no framing (`vercel.json`) |
| Secrets shipped in the public bundle | Database, event key | Server secrets are never `VITE_` variables; the build fails if the bundle contains secret material (`scripts/scan-bundle.mjs`) |
| Host abuses stack adjustments | Ledger integrity | Every adjustment is an event, visible to all players in the audit log `[C]` RQ-28 |
| Chat abuse | Players | Host mute and remove; rate limits; chat deleted at session end `[C]` RQ-33 |
| Mass sign-up or abuse | Availability | Turnstile and Supabase's per-IP limits on sign-up; hosting limits per account and in all; the bandwidth guard (P5) |
| Collusion between players | Fairness | Out of scope to detect in v1 (friends-only, play money) |

---

## 3. Hidden Information

### 3.1 Rules
- `viewFor(state, viewer)` is the ONLY producer of client-visible hand state. `[C]`
- A viewer receives: own hole cards and own discard; boards; public actions; stacks; pots; cards revealed at showdown or shown by choice; rabbit-hunt cards.
- A viewer NEVER receives during the session: other players' hole cards or discards, mucked or folded cards, burn cards, undealt deck order, server or client seeds (other than their own client seed). (Run-it-twice votes are public as they arrive since RQ-45, 2026-12-02; they are choices, not hidden cards.)
- `legalActions` are sent only to the acting seat.
- "Own" means the participant who was dealt that seat in that hand, never whoever holds the seat number now. A
  closed hand stays on the table while the game is paused, and its seat may change hands by then (SEC-01, security
  audit 2026-12-09; `apps/server/test/secrecy.test.ts`).
- Folded and mucked hands are never shown by any API, replay, history, share link or export. After the session-end reveal they become computable from the seeds by participants who run the verifier; that is the accepted disclosure in §5.7, and no Vegas screen ever renders them.

### 3.2 Event visibility classes `[C]`

| Class | Example | Readable by |
|---|---|---|
| `PUBLIC` | `ACTION_TAKEN`, `STREET_DEALT`, `CARDS_SHOWN` | Table participants (via `viewFor` and history projections) |
| `SEAT_PRIVATE` | `HOLE_CARDS_DEALT`, `DISCARD_MADE` card | That seat; the Table service and replay identity |
| `SYSTEM_RESTRICTED` | server seed, client seed preimages before reveal, deck order | Table service identity only, until the session-end reveal |

### 3.3 Spectators
Not in v1 `[C]` RQ-14. A connected user without a seat receives `viewFor(state, NONE)`: public information only.
Spectators (a waiting seat request included) can't chat unless the host chooses "Who can chat: Everyone" (owner,
2026-12-09; SEC-06). What a spectator sends never reaches the append-only log: a seat request is logged only when the
host answers it (SEC-02).

### 3.4 WebSocket compression `[C]` (owner, 2026-12-09)
- The game server compresses WebSocket messages with permessage-deflate (RFC 7692), **without context takeover in
  either direction**, and only messages over 1 KiB (`WS_COMPRESSION` in `apps/server/src/app.ts`). It saves about
  three quarters of the outbound traffic (`docs/deploy-checklist.md` §3). In production Render's edge doesn't
  negotiate it, so nothing is compressed there today (SEC-03); the rules below still hold wherever it is.
- **Why no context takeover:** compression makes a message's size depend on its content. A snapshot carries the
  viewer's hole cards next to text other players chose. With a shared compression window, earlier messages
  (including another player's chosen text) would become the dictionary for later ones. Then someone who can watch
  the encrypted sizes of a victim's connection and inject text could learn about hidden cards by guessing
  (CRIME/BREACH). Compressing each message on its own leaves only text inside the same message to guess against.
- **What stays inside one message:** nicknames (chosen when taking a seat, and not changeable during a hand) and
  table settings. Chat goes in its own messages (`CHAT`), never in a snapshot. Keep it that way: never put
  free-text that a player can change quickly into a message that also carries hidden cards.
- Clients that don't offer compression get plain messages. A change to these settings (context takeover, a lower
  threshold, chat in snapshots) needs the owner's review.
- **Snapshot deltas (owner's D6, 2026-12-15):** after the first snapshot, a connection gets only what changed
  (`SNAPSHOT_DIFF`). The rules above apply to deltas as to snapshots.
- **Compression inside our own messages (owner's D7, 2026-12-15),** because Render's edge doesn't negotiate
  permessage-deflate: the server deflates a message on its own (raw DEFLATE, a fresh compressor per message, no shared
  dictionary or context in either direction) and sends it as a binary frame; the browser inflates it
  (`DecompressionStream`), keeping messages in order. Only where WebSocket compression wasn't negotiated, and only for
  a client that asks in HELLO (`compress: true`). Rules, enforced in `apps/server/src/wire.ts` and tested:
  - **Never compress a message that mentions a card**: any card token (`Ah`, `Td`, …) anywhere in it, as a value or
    inside other text, hole card or board card. Those go as plain text frames. This is stricter than "not with
    player-controlled text": nicknames are in almost every table message, so any message with a card is treated as if
    it also had text a player chose. A false match ("As you like") only costs that message its compression.
  - **Never compress a message that carries a player's own made-hand label** (`carriesHandLabel`, `wire.ts`): the label
    is sent at a fixed width, but DEFLATE strips the padding, so compressing it would put the hand's length back into
    the frame size. A null label carries nothing and is left to the rules above.
  - Only messages over 256 bytes, and only when the compressed form is smaller.
  - Chat stays in its own messages (`CHAT`), never with cards.
  - Tests: `apps/server/test/wire.test.ts`; every server test client that asks for compression counts compressed
    frames with a card and must see none; the browser test (`e2e/accounts.spec.ts`) runs against a server without
    WebSocket compression and checks that it receives and renders compressed frames.

---

## 4. Identity: Guests and Accounts

### 4.1 Two kinds of player `[C]`

| | Guest | Account |
|---|---|---|
| How | Opens an invite link, picks a nickname | Signs in (method `OQ-1`) |
| Sign-up gate | None (needs a valid invite link) | Open sign-up with an email code and Turnstile (P5); hosting revocable by the owner |
| Plays a full game | Yes | Yes |
| Can host | Yes `[C]` RQ-6 (see `OQ-2`) | Yes |
| Ledger | That session only | Across sessions, with lifetime totals |
| Hand history, stats, clubs | Not kept after the session | Kept |
| Identity across sessions | None: a new pseudonym each session | Stable account |

Both can sit at the same table. The host decides whether a table allows guests. `[C]`

### 4.2 Sign-up policy `[C]`
- **Open sign-up since P5** (owner, 2026-12-12; ADR 0005 amendment; `docs/accounts.md` §5): an email address, an emailed numeric code, then a password. Supabase Auth enforces the rate limits (per IP) and Cloudflare Turnstile (TD-029) on sign-up, reset and sign-in; answers never reveal whether an address has an account.
- **Hosting is decided in the database, not by a dashboard switch (SEC-07):** `vegas.host_status` reads Supabase Auth's own record (email confirmed, not banned or deleted) and the owner's `vegas.hosts` (revocations, per-account limits). The server adds limits: 2 open tables per account, 10 new tables per account in 24 hours, 20 open tables in all, and the bandwidth guard.
- Before P5 the pilot was invitation-only: the owner created every account (RQ-82).

### 4.3 Guest tokens `[C]` RQ-8
- Joining as a guest creates a `guestSession` with a ≥ 128-bit random token, stored hashed on the server and, in the browser, in `localStorage` (see the decision below).
- The token identifies the guest's seat, buy-ins and ledger rows for that session only.
- **Reconnect on the same browser:** the stored token restores the seat automatically.
- **Different device or cleared browser storage:** the guest asks to reclaim their seat by nickname; the host (or a co-host) approves. The old token is revoked on approval.
- Guest tokens expire at the end of the post-session access window (`OQ-3`, default 30 days `[A]`).

> **Decision (owner, 2026-12-09; QA-02):** the guest's seat token lives in the browser's `localStorage`, one per table, instead of an HTTP-only cookie: the game server is on another site from the web app, and Safari blocks cookies set from another site, so the cookie plan can't work. A new tab or reopening the link keeps the seat; a join sends the seat tokens this browser holds, so it never gets a second seat at a table it sits at; the token is cleared when the session ends. Consequences: the token is readable by page scripts (XSS would expose it; the CSP keeps script sources to the app itself), and anyone using the same browser profile gets the seat. Reclaiming a seat on another device with the host's approval is still to come. The server stores only the token's hash.

### 4.4 Guest signs in mid-session `[C]` RQ-7
- After the guest confirms, the session's seat, buy-ins, ledger rows and hands **from that session** move to the account. The guest token is revoked.
- Nothing from earlier sessions is linked, ever.
- The change is recorded as a table event (`GUEST_LINKED_ACCOUNT`) so the ledger stays derivable from the log.

### 4.5 Pseudonyms and data lifecycle `[C]` RQ-9, RQ-10
- Within stored hands, a guest appears as a per-session pseudonym: "Nickname (guest)". The pseudonym is never linked across sessions.
- After a session ends, the host and logged-in participants keep the session record (ledger, settlement, verify data, their own hands). Guest participants can open it with their browser token during the access window (`OQ-3`).
- Guest results never enter any lifetime ledger, leaderboard or stats.
- Retention and purge: `OQ-4`. A purge removes a whole session's streams as one audited operation; it never edits individual events (INV-4).

### 4.6 Sessions and authentication
- Account sessions are revocable; sign-out invalidates server-side. `[C]` **Pilot limit (P3, for the owner to
  confirm):** the game server verifies Supabase access tokens locally (signature, issuer, audience, expiry). It
  does not ask Supabase on every check, so a token stays usable until it expires, at most one hour after sign-out.
  Seats still need an invite or an existing seat (INV-7). `docs/accounts.md` §4.
- The WebSocket authenticates with its first message, `HELLO`, which carries the guest token or the account's access token; the Origin is checked on upgrade. Seat and table access is checked again on every reconnect. `[C]`

### 4.7 Authorization matrix `[C]`

| Action | Required |
|---|---|
| Create a table | Account, or guest when guest hosting is enabled (`OQ-2`) |
| Join a table / open WebSocket for it | Valid invite token or existing seat or membership (INV-7); guest only if the table allows guests |
| Sit, buy in, rebuy | Seated participant; host approval when required |
| Approve buy-ins, adjust stacks, pause, change blinds, remove players, manage invites, trigger bomb pots | Host or co-host |
| Appoint or remove co-hosts, end the session, transfer host | Host only |
| View session ledger | Session participants |
| View session-end seed reveal and verify page | Session participants, after the session ends |
| View a hand replay | Participant in that hand, after the hand closed and the session ended (`HIST`) |
| Open a shared hand link | Anyone with the link `[C]` RQ-34; shows only cards that were shown |
| View own stats and lifetime ledger | The account itself; never other users |
| Record or reverse a settlement payment (P4, `docs/ledger.md` §2) | After the session ended: the payer or the payee; the host or a co-host on the results page within 30 days (OQ-3). From the lifetime ledger: the payer or the payee only |
| Manage the sign-up allowlist | Platform admin |
| Club actions | Club roles (`PRD.md` §8.10) |

An authorization matrix test covers every endpoint × role.

---

## 5. Randomness and the Provably Fair Protocol

### 5.1 Goals `[C]`
- The deck for every hand is a uniform random permutation.
- **No single party** (the server operator included, or any one player) can choose or predict the deck.
- Every participant can verify every hand of the session after it ends.
- Provably fair is **always on** `[C]` RQ-3.

### 5.2 Building blocks `[C]`
- Server seeds come from the platform CSPRNG (32 bytes).
- Client seeds come from the browser's CSPRNG (32 bytes).
- `H` = SHA-256. `HMAC` = HMAC-SHA-256. Final choice of the keyed generator: `TD-013`.
- Every hash input is domain-separated (a fixed `vegas/...` label) and length-prefixed.
- The engine receives only an `Rng`. It never sees seeds (INV-6).

### 5.3 Per-hand protocol `[C]`

Notation: hand `h` in session `S`; dealt-in seats `i ∈ D_h`; `alias_i` is the per-session alias of seat `i`'s player (§7).

| Step | Who | What |
|---|---|---|
| 1. Server commit | Server | Draws `serverSeed_h`. Publishes `C_h = H("vegas/server/v1" ‖ S ‖ h ‖ serverSeed_h)` to every seated player before any client seed for `h` is revealed. |
| 2. Client commit | Each client | Draws `clientSeed_{i,h}`. Sends `c_{i,h} = H("vegas/client/v1" ‖ S ‖ h ‖ alias_i ‖ clientSeed_{i,h})`. |
| 3. Commit close | Server | At hand start, fixes `D_h` and the set of received commits. Broadcasts `C_h` and all commits for `h`. No reveal is accepted before this broadcast. |
| 4. Client reveal | Each client | Sends `clientSeed_{i,h}`. The server rejects a seed that does not match its commit. The server does **not** relay any reveal to other clients before the deadline. |
| 5. Derive key | Server | `K_h = HMAC(serverSeed_h, "vegas/deck/v1" ‖ S ‖ h ‖ C_h ‖ list of (alias_i ‖ clientSeed_{i,h}) for every revealed seat, sorted by seat)` |
| 6. Shuffle | Server | Builds the keyed generator from `K_h` (`TD-013`), passes it to the engine as `Rng`; the engine runs Fisher–Yates (`game-rules.md` §4.2). |
| 7. Record | Server | `HAND_STARTED` includes `C_h`, the commits, which seats revealed, and `deckCommitment = H("vegas/deck-order/v1" ‖ deck order)`. Seeds are `SYSTEM_RESTRICTED`. |

**Pipelining (no added latency):** steps 1–2 for hand `h+1` happen during hand `h` or the between-hands window. A client sends its commit for `h+1` together with its reveal for `h`. Only step 4 waits at hand start, inside the between-hands countdown.

### 5.4 Missing seeds `[C]`
- A seat that has not committed by step 3 is dealt in but contributes no seed for that hand.
- A seat that committed but does not reveal by the deadline (default 2 s `[A]`) is excluded from `K_h`. The hand is dealt and the hand record marks the seat "seed missing".
- If no client seed is revealed, the hand is dealt from `serverSeed_h` alone and marked **server-only**. The verify page shows this.
- No notice at the table for repeated missing seeds (owner, 2026-12-16): the verify dialog tells each player (§5.6).

### 5.5 What withholding can do
Because reveals are not relayed before the deadline, an honest server prevents any player from seeing other seeds before revealing: a player who withholds swaps one unknown deck for another.

The **server** sees every seed just before it deals. A dishonest one, alone or with a player, could:
- **leave seeds out:** each committed seat doubles its choice of decks (2 with one seat, 512 with nine);
- **start the round again** with a new server seed after seeing the seeds, as often as it likes.

Neither can be prevented while the server deals; both are **made visible** (owner, 2026-12-16). Each device keeps every opening of a round, the commitments shown when commits closed, and whether its own seed was sent, and a hand with a missing seed or a restarted round never reads "Shuffle verified" (`docs/verifiable-shuffle.md` §7.3). What remains: a colluding player who leaves the table in the last 2 seconds takes their seed out without it counting as missing (a choice of two decks), and a server could show different commitments to different players, which only comparing proof files reveals. `[C]`

### 5.6 Verification algorithm `[C]`
Each client stores locally, for every hand it played: `C_h`, the commit set, its own `clientSeed`, its own hole cards and the public cards. After the session ends, the verify page:
1. Downloads the reveal bundle (§5.7).
2. Checks `H(serverSeed_h)` against the `C_h` **stored on that client during the hand** (not the server's copy).
3. Checks every revealed `clientSeed` against its commit, and that its own seed is included.
4. Recomputes `K_h`, the shuffle and the deal order (`game-rules.md` §4.3) **in the browser**, using the published verifier code.
5. Checks that the recomputed deck matches its own hole cards, every board card, every shown card, rabbit-hunt cards and `deckCommitment`.
6. Reports per hand: verified, verified with a warning (seeds missing, the round restarted, or the strongest one: its own seed sent but not used), server-only, or mismatch (with detail).

The verifier is the same engine and fairness code that the server runs (see ADR 0001). A plain-text description of the algorithm is published so anyone can write an independent verifier.

### 5.7 Session-end reveal `[C]` RQ-2, RQ-5
- A session ends when the host ends it or after 2 hours with nobody connected (owner, 2026-12-09; SEC-12). The reveal bundle is produced then and never earlier.
- The bundle contains, for every hand: `serverSeed_h`, all revealed client seeds, all commits, and `engineVersion`.
- **Only session participants** (anyone dealt into at least one hand) can download it.
- **Accepted disclosure (owner, 2026-12-15):** "After the session, players who were dealt into a hand can check its shuffle. That shows every card dealt in the hand, including folded ones." With the bundle, a participant can compute every card of every hand in the session, including folded and mucked hands, discards, burns and the undealt deck. Before a session starts, and on the verify page, the UI says so plainly, for example: "When this session ends, players can verify every hand. Verification also reveals folded and mucked cards."
- Vegas screens (history, replay, share links, exports) still never render unshown cards.

### 5.8 What the protocol does not prove
- It does not stop a dishonest operator from **seeing** cards during a hand and leaking them. That is a trust-in-operator issue, mitigated by restricting access to live state and by audit logs.
- It does not detect players sharing their cards with each other outside the app.
- It proves the deck was fixed before any client seed was revealed and depended on every revealed client seed.

### 5.9 Test RNG
The seedable test RNG MUST NOT be reachable in a production build or configuration. CI checks this.

---

## 6. Invite Tokens `[C]`

- ≥ 128 bits from the CSPRNG, URL-safe encoding.
- Store `tokenHash` only; never plaintext in the database, logs or traces.
- Default TTL 24 h. The host or a co-host can replace the link at any time ("New invite link"): every older link of
  the table stops working at once (SEC-05).
- Acceptance rate-limited (10/min/IP; table creation 20/min/IP). Only the end-to-end test server raises these, through the explicit `VEGAS_E2E_RATE_LIMIT` environment variable that Playwright sets (many browser contexts share one address); production never sets it.
- The preview endpoint reveals only the table name, host display name, variant, stakes, free seats and whether guests are allowed.
- Responses: invalid `404 INVITE_INVALID`, expired `410 INVITE_EXPIRED`, revoked `410 INVITE_REVOKED`, ended `409 SESSION_ENDED`, guests not allowed `403 GUESTS_NOT_ALLOWED`.
- Removing a player bans them from the table (owner, 2026-12-09; SEC-05): their seat token stops working, and their
  account, if any, is refused at the invite. A guest could still come back from another browser through the same
  link, so the remove dialog also replaces the invite link (on by default).

---

## 7. Anti-HUD Measures

Goal `[C]`: make third-party HUDs and scrapers difficult. Absolute prevention is impossible: a client can always read its own WebSocket frames and page, and accessibility requires text alternatives for cards. **Accessibility always wins over anti-scraping.**

| Measure | Detail |
|---|---|
| No hand log during play | The client holds only the current hand's state. No list of past hands, no structured action history, no export, no history endpoint is reachable for a live session. |
| Last-hand summary only | The table may show a visual summary of the previous hand (`RQ-35`), rendered from current state, not a downloadable log. It is cleared when the next hand starts. |
| Per-session aliases | WebSocket frames identify players by a per-session alias (`sp_…`), never account IDs. A scraper cannot join a player across sessions from frame data. |
| No live stats | Personal stats update only after the session ends (`RQ-36`). No endpoint returns any player's stats for a live session. |
| Minimal frames | Frames carry only what the current view needs. No hidden fields "for later". |
| Rate limits | WebSocket message rate and REST rate limits per connection, user and IP. |
| Animation cues are not a log | A snapshot may carry `cues`: the public events of the single change that produced it (seat, action, amount, counts). They never contain cards, are empty on joins, reconnects and presence updates, and are not kept: the next snapshot replaces them. Everything in a cue is already visible by comparing two consecutive snapshots, so cues add no information, only timing for animations. |
| Run-it-twice votes | Public as they arrive (RQ-45): a vote is a public choice, not hidden information |
| Rabbit hunt cards | Public once a dealt-in player asks; burns are skipped and never shown; only after a hand ended by folds |
| All-in reveal | With the host setting on, live hands are shown when no more betting is possible: the same cards §11.3 reveals at showdown, only earlier |
| Own hand label | Only the viewer's own made-hand name and the five cards that make it (amended INV-8), computed server-side from that viewer's cards and the public board, in that viewer's frame only, when the host setting is on. Folded players get none. Sent at a fixed width set only by the public board count (`maskHandLabel`), resent only when the public hand state changes (street, board, hand number) and never because the player's own label changed, and never in a compressed frame — so neither its size nor the timing of its delta reveals the hand; a pocket pair, a seven-deuce and a full house are identical on the wire (`apps/server/test/card-size-secrecy.test.ts`). The resend adds about 1% to per-player-hour bandwidth (`docs/deploy-checklist.md` §3). |
| Seat requests | Only the host's frames carry pending seat requests (nickname, seat, intended stack). Other viewers see only seated players. A visitor who opened the invite link but has not asked for a seat has no nickname and is not shown to anyone. |
| Reactions | Emoji reactions are a fixed set of 8, from seated players only, at most one per 2 s per player (server-enforced), broadcast and never written to the event log. They carry a seat number and an emoji, nothing else. |
| No public API | There is no documented third-party API for live tables. |

---

## 8. Input Validation, Rate Limits, Data Protection

### 8.1 Validation and limits
- Validate every REST body and WebSocket frame against a schema; reject unknown fields. `[C]`
- Maximum frame size and message rate per connection; exceeding them → `RATE_LIMITED`, then disconnect.
- Abuse limits (SEC-02, SEC-09; security audit 2026-12-09): 20 messages a second per participant across all their
  connections; at most 3 connections per participant, 40 open WebSockets per client address (a home game on one Wi-Fi shares an address; owner, 2026-12-10) and 40 participants per
  table; 10 seconds between seat requests after a cancel or a refusal (this also limits how fast a nickname next to
  the host's cards can change, SEC-08); health checks 120 a minute per address; a connection with more than 1 MiB
  unsent is dropped.
- Names (SEC-06): NFKC, invisible and bidirectional characters removed, no mixing of Latin with Cyrillic or Greek, and
  a name that looks like one already at the table (case, accents, look-alike letters folded) is refused.
- Every mutating client message carries an `intentId`; the server de-duplicates it (same `intentId` → same `ACK`).
- Every state-bearing server frame carries `seq`; a gap makes the client send `RESUME`.
- All amounts are integers; reject negatives, non-integers and overflow.
- Rate limits per user, per guest token and per IP on every entry point. `[C]` Behind Render's edge (Cloudflare) the
  client's address comes from `CF-Connecting-IP` (`CLIENT_IP_HEADER`), which Cloudflare sets (it refuses a request
  that brings its own); without it, from `True-Client-IP`, where Cloudflare overwrites a client's value. Both carry
  the real address on HTTP requests and WebSocket upgrades (checked 2026-12-16 on public header-echo services behind
  the same edge). `X-Forwarded-For` is never used: its first entries
  are whatever the client wrote, and its last is a machine inside Render that many players share. Without either
  header the key is the connection's own address. The server logs which address headers arrive (names only), once for
  HTTP and once for WebSocket, and only for requests that came through the public edge.

### 8.2 Data protection

| Data | At rest | In logs/traces | Exposed via API |
|---|---|---|---|
| Hole cards, discards | Restricted (`SEAT_PRIVATE`). Stored in `vegas.events` only as AES-256-GCM ciphertext made in the game server (`TD-014`, ADR 0005); the database never holds them in plaintext | Never | Owner only; others per reveal rules |
| Seeds, deck order | Restricted, encrypted. The deck is never stored (a hand in progress at a restart is voided, RQ-87) | Never | Participants after session end only |
| Invite and guest tokens | Hash only | Never | Plaintext only to the creator, once |
| Session secrets | Hashed or managed | Never | Never |
| Email / sign-in identifier, allowlist | Restricted | Never | Self and platform admin only |
| Chat | Live state only; player messages deleted at session end (system notices about the table stay) | Never | Table participants during the session |
| Live log lines | Live state only (last 400 lines); built from PUBLIC events only | Never | Table participants, only while the host has the live log on |
| Ledger, stats | Normal | Opaque IDs only | Per §4.7 |

- Transport: HTTPS/WSS only. `[C]`
- Secrets live in a managed secret store or environment config, never in the repository. `[C]`
- **Storage secrets (ADR 0005):** `DATABASE_URL` (the `vegas_server` role) and `EVENT_KEY` live only in Render's
  environment and the owner's local `.env` (git-ignored); the backup connection string only as a GitHub Actions
  secret. None is ever `VITE_`-prefixed, committed or logged; database error messages are not logged either (they
  can echo row contents), only their codes. The Supabase service role key is not used by the game server.
- **The event key must be backed up outside the repository** (for example in a password manager). Losing it makes
  every stored hole card and discard unreadable; the server refuses to start with a key that cannot decrypt the
  stored data, so a lost key is never silently replaced. Rotating it needs a re-encryption step (not built yet).
- **Least privilege in the database:** the game server connects as `vegas_server` (read and write on the `vegas`
  schema, INSERT and SELECT only on `vegas.events`, which triggers keep append-only even for the owner); backups
  run as `vegas_backup` (read only). The Data API is disabled and the schema is never exposed; RLS is on for every
  table with policies for these two roles only.
- **Backups:** encrypted on the GitHub runner with `age` to the owner's public key before they are kept; only the
  owner's private age key, kept outside GitHub, can decrypt them. They never enter a repository. Since the Vegas
  repository became public, its backup workflow is disabled and its artifacts deleted (2026-12-18); backups move to
  the private `vegas-backup` repository (`ops/vegas-backup/SETUP.md`) in January 2027.
- An automated test fails the build if the server's logs or console contain a card, a seed, a long hex string or a token, through a whole session with the shuffle on, including an error whose message holds cards and a seed (`apps/server/test/log-scrub.test.ts`). `[C]`
- **Contributor builds never run outside code with access to secrets** (owner, 2026-12-28): the production builds run
  `pnpm install --frozen-lockfile` while holding the deploy secrets. A fork PR builds only in CI, which has no secrets,
  but a *merged* PR builds with them — so the danger is install-time code a PR could add: a project `package.json`
  install/`prepare` lifecycle script, a repo `.pnpmfile.cjs`, or a dependency enabled to run its own install script.
  pnpm's `allowBuilds` blocks the last for dependencies only; a guard (`tests/install-scripts.test.ts`) fails CI if a
  PR introduces any of the three, so a reviewer sees it before it can reach a build. A genuine need is met by the owner
  updating the guard deliberately, reviewed.
- **Writes failing stop new hands, not the current one** (owner, 2026-12-29): once database writes have been failing for 30 s (`DB_STALL_MS`), the table deals no new hand until they work again, so nothing played is ever lost to a database that is down or over quota. The hand in progress still finishes — live play never waits for the write queue mid-hand (INV-13) — and dealing resumes on its own when writes recover (`apps/server/test/db-stall.test.ts`). `[C]`

---

## 9. Legal Boundary `[C]`

- Play money only, permanently. No payments, purchases, prizes, cash-out value or chip sales.
- No currency symbols or currency fields anywhere, including the ledger and settlement view (`RQ-12`). Settlement shows chips and says players settle outside the app.
- No age confirmation is asked anywhere (owner decision RQ-61, 2026-12-03, superseding the self-declared 18+ gate of RQ-11): Vegas is play money only, among friends who invite each other.
- Any change that touches money requires legal review first and is outside the product scope.

---

## 10. Audit

Audit-logged as table or platform events `[C]`: host and co-host actions (approvals, stack adjustments, blind changes, removals, pauses), invite create and revoke, guest seat reclaims, guest-to-account links, allowlist changes, corrections, session purges. Stack adjustments are visible to every player at the table.

Backups: relational store and event log daily; restore tested quarterly. `[C]`

---

## 11. PR Security Checklist

- [ ] No client-trusted state, cards, amounts or legality
- [ ] All client-facing hand state goes through `viewFor`
- [ ] No hole cards, discards, seeds, deck order, tokens or secrets in logs, errors or traces
- [ ] No hand log, history or stats reachable for a live session; frames use per-session aliases
- [ ] No in-hand equity, odds or opponent stats, and no hand-strength label for anyone else's hand (amended INV-8)
- [ ] New endpoint or WebSocket message has schema validation, a rate limit and an authorization test
- [ ] Engine still pure (no I/O, no global RNG); test RNG unreachable in production
- [ ] Fairness protocol order intact (server commit → client commits → close → reveals)
- [ ] Event log still append-only; schema changes versioned with an upcaster and fixture
- [ ] No currency, payment or prize concepts introduced
- [ ] No new dependency without an `Accepted` TD
- [ ] No secrets or real user data committed

## 12. Incident Handling `[A]`

| Event | Action |
|---|---|
| Suspected hidden-information leak | Stop affected table service; preserve logs; fix; notify the owner |
| Verifier mismatch reported | Freeze the session record; investigate; notify affected participants |
| Event replay mismatch | `INTEGRITY_ERROR`, alert, stop projections for that stream, investigate |
| Token or secret exposure | Rotate immediately; revoke sessions, guest tokens and invites |
| Projection lag | Alert; live play unaffected (INV-13) |
