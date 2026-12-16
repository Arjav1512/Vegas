# Verifiable shuffle

How a player can check, after a session, that every deck was fixed before the deal and dealt exactly as recorded.
It builds on the confirmed protocol in `security.md` §5 and settles TD-013 (the primitives). Status (2026-12-15):
**built behind `FAIRNESS=on` (off by default): engine, server, the screens (approved V4–V9, D4) and phase 2, the
players' browser seeds (§7).**

**What players are told** (owner, 2026-12-15; the verify dialog and `game-rules.md` §4.5): "After the session, players
who were dealt into a hand can check its shuffle. That shows every card dealt in the hand, including folded ones."

## 1. What a player can check, and what they can't learn

| A player can check, after the session | A player can't learn during the session |
|---|---|
| The server committed to each hand's deck before any card was dealt (the commitment was on their device during the hand) | Any other player's hole cards, discards, burns or the undealt deck |
| The deck dealt is exactly the one the revealed seed produces, card by card at the positions they saw | The server seed, or anything derived from it that predicts cards |
| Their own client seed (phase 2) was mixed in, so the server alone couldn't choose the deck | |
| Which hands were "server seed only" (no client seed) | |

What it doesn't prove (`security.md` §5.8): that the operator didn't look at cards during a hand, or that players
didn't share cards outside the app.

**Threats it addresses:** a server (or a bug, or an insider) that picks or changes the deck after seeing who's in the
hand or what they hold; a deck that isn't a fair permutation; a history rewritten after the fact.

## 2. The scheme (fairness version 1)

Notation: `S` = the table id, `h` = the hand number, `lp(x)` = x's length as a big-endian u32, then x; text is
UTF-8. Every hash input is a sequence of `lp` fields starting with a fixed `vegas/…` label (domain separation).

1. **Server seed:** 32 bytes from the platform CSPRNG, fresh per hand.
2. **Commitment, before the deal:** `serverCommit = SHA-256(lp("vegas/server/v1") lp(S) lp(u32 h) lp(serverSeed))`.
3. **Client seeds (phase 2, optional):** each seated player's browser draws 32 bytes and commits
   `SHA-256(lp("vegas/client/v1") lp(S) lp(u32 h) lp(alias) lp(seed))` before the server's commitment is shown; the
   seeds are revealed after `serverCommit` is fixed, by the pipelining in `security.md` §5.3.
4. **Deck key:** `K = HMAC-SHA-256(serverSeed; lp("vegas/deck/v1") lp(S) lp(u32 h) lp(serverCommit) lp(u32 n)` then
   for each revealed client seed, by seat: `lp(u32 seat) lp(alias) lp(seed))`.
5. **Generator (TD-013):** HMAC-SHA-256 in counter mode: block `i` = `HMAC-SHA-256(K; lp("vegas/rng/v1") lp(u64 i))`,
   each block read as eight big-endian 32-bit words.
6. **Shuffle (the engine's, `game-rules.md` §4.2):** start from the canonical deck `2c 2d 2h 2s 3c … As`; for `i` from
   51 down to 1, draw words until one is below `⌊2³² / (i+1)⌋ · (i+1)` (rejection sampling: no modulo bias), take
   `j = word mod (i+1)`, swap positions `i` and `j`.
7. **Deck commitment:** `deckCommit = SHA-256(lp("vegas/deck-order/v1") lp(S) lp(u32 h) lp(deck as text "Tc7d3c…"))`.
   Public during the hand: it reveals nothing (52! orders), and binds the history to one deck.
8. **Deal (`game-rules.md` §4.3):** cards are drawn from position 0 upward in the engine's `dealLayout` order.
9. **Reveal:** when the session ends, every hand's `serverSeed` (and client seeds) go to the players dealt into at
   least one hand (`security.md` §5.7). Not earlier: a per-hand reveal would show folded and mucked cards to the same
   players while the session goes on.

Test vectors (fixed seed `00 01 … 1f`, table `tbl_testvector1`, hand 7) are in `apps/server/test/fairness.test.ts`:
anyone writing a verifier can check against them.

## 3. House rules and variants

All of them deal from the same committed deck, in the order `game-rules.md` §4.3 fixes, so the check is the same:

- **Run it twice:** the second run continues from the next undealt card, dealing only the streets still to come.
- **Rabbit hunt:** the cards that would have come, from the same deck positions; still checkable.
- **Bomb pots:** no blinds, same deck and deal order (tested).
- **Pineapple:** three hole cards each; the discard takes a card out of a hand and draws nothing, so no position moves.
- **Double Board Omaha:** per street, per board, a burn then the cards (board 1 then board 2); a 9-handed hand uses
  all 52 cards.

The engine test `apps/server/test/fairness.test.ts` checks, for all four variants with and without a bomb pot, that
the engine's deck is the committed deck and every hole card sits at its `dealLayout` position.

## 4. What's stored (no migration)

Two events on each hand's stream, before the engine's own events:

| Event | Visibility | Payload |
|---|---|---|
| `FAIRNESS_COMMITTED` | `PUBLIC` | `fairnessVersion`, `hand`, `serverCommit`, `deckCommit`, the dealt-in `{seat, alias}` list |
| `FAIRNESS_SEED` | `SYSTEM_RESTRICTED` | `hand`, `serverSeed` |

`vegas.events` already allows both classes; restricted payloads are encrypted in the server with the event key before
they reach the database (TD-014). So **no migration**. The snapshot sent to each player carries the current hand's
`fairness` (version, hand, both commitments) so their device can keep them.

**Secrecy until the reveal:** the seed is a restricted event: never in a snapshot, a log line or an API answer before
the session ends; a test scans every frame sent to every player for it. The reveal endpoint answers only after the
session has ended, only to a viewer whose seat (guest token or account) was dealt into a hand.

## 5. How a player verifies

- **In the app:** during each hand the device stores `serverCommit`, `deckCommit`, the deal order, its own cards and
  the board (`apps/web/src/lib/fairnessRecords.ts`, this browser's storage). On the results page, **Verify a hand**
  asks for the reveal over the table's connection (`FAIRNESS_REVEAL`; the guest's seat token is already forgotten by
  then), checks every recorded hand in the browser with Web Crypto (`apps/web/src/lib/fairness.ts`, loaded only then),
  and opens E8 on the hand that didn't verify, or else the last one. **Proof file** downloads the reveal and what the
  device saw, for the standalone script.
- **On their own computer:** `scripts/verify-shuffle.mjs` is ~140 lines of plain Node.js with no dependencies and no
  code from the app: `node verify-shuffle.mjs reveal.json [my-hands.json]`. It is a second, independent
  implementation; the tests run both on random inputs and require identical results.

## 6. Build status and what's next

| Part | State |
|---|---|
| Primitives, keyed generator, shuffle, commitments, verify function, test vectors | Built: `apps/server/src/fairness.ts`, tests |
| Standalone verifier | Built: `scripts/verify-shuffle.mjs` |
| Commitments recorded per hand; reveal endpoint `POST /api/tables/:id/fairness` | Built behind `FAIRNESS=on`, off by default |
| Client seeds (phase 2) | Built behind `FAIRNESS=on` (§7): `table.ts` (the round), `lib/fairnessSeeds.ts` (the browser), checks in all three verifiers |
| Screens: hand log line, table menu item, results page entry, verify dialog | Built (approved 2026-12-15) |
| Turning it on in production | `FAIRNESS=on` in Render's dashboard (owner's D3: after the screens are wired and tested) |

## 7. Phase 2: players' browser seeds (design, 2026-12-15)

Implements `security.md` §5.3–5.6 behind the same `FAIRNESS=on` flag. Fairness version stays 1: §2's formulas already
take client seeds; phase 1's hands are the case with none.

### 7.1 The exchange, per hand `h`

| When | Who | What |
|---|---|---|
| As soon as hand `h−1` is dealt (for hand 1: when the table opens) | Server | Draws `serverSeed_h` and shows `serverCommit_h` in every snapshot as `fairnessNext: { hand: h, serverCommit, reveal: false }` |
| On seeing it, if seated | Browser | Draws 32 bytes (`crypto.getRandomValues`), stores `{hand, serverCommit, seed}` in this browser (`vegas.fairseed.<tableId>`) **before** sending, then sends `SEED_COMMIT { hand, commit }` (§2.3's formula) |
| 2 s before the deal (`nextHandAt − 2 s`); at the deal itself for hand 1 and after a pause | Server | Closes commits for `h`: no more accepted. `fairnessNext.reveal` becomes true and the snapshot lists the commits by seat (each device keeps them) |
| On seeing `reveal: true` | Browser | Sends `SEED_REVEAL { hand, seed }` if it holds a seed for that hand and that `serverCommit` |
| At the deal | Server | Keys the deck with the server seed plus every revealed seed of a seat dealt into `h`, sorted by seat. Records the commits, the revealed seeds (restricted) and the seats whose seed is missing |

**No added wait in normal play:** commits happen during hand `h−1`, and the reveal round trip fits inside the last
2 s of the between-hands countdown. Only the first hand, and the first after a pause, wait. That wait ends when every
committed seat has revealed (about one round trip), or after 2 s at most.

**Rules the server enforces:**
- Only a seated player may commit, once per hand. The first commit stands; a different one later is refused
  quietly.
- A commit must be 64 hex characters. A reveal must be 64 hex characters and match its commit, or it is refused and
  the seat counts as missing.
- No reveal is accepted before the close.
- Reveals are never sent to anyone before the session ends. They are restricted, like the server seed, and reach
  only §5.7's reveal.
- Commits are public once closed. They reveal nothing.

### 7.2 Players who disconnect or never send a seed

| Case | What happens | What the verify dialog shows for that hand |
|---|---|---|
| A browser without Web Crypto, an old tab, a spectator, or a player who sits down after the close | No commit: the seat is dealt in and adds nothing | Their seat isn't listed among the player seeds |
| Committed, then disconnected before the close | The seed waits in that browser's storage. If it reconnects before the deal, it sees `reveal: true` and sends the seed | "Shuffle verified", or a seed missing |
| Committed, disconnected and not back by the deal | Dealt without that seed. Nobody waits for it beyond the 2 s window | "Verified · 1 of 9 player seeds missing" |
| A reveal that doesn't match its commit (a bug, or tampering), or that is lost or late | Refused or never seen; counts as missing | The same; on the browser that sent it, "Your seed was sent but not used" |
| One seat open in two tabs | Both tabs use one stored seed. If one overwrites the other's, the tab whose commitment the server took still sends its own | "Shuffle verified" |
| Nobody committed or revealed | Dealt from the server seed alone | "Shuffle verified · server seed only" (as today) |
| The server restarts between commit and deal | The unrevealed round is lost; the server draws a new seed, so the browser sees a new `serverCommit` for the same hand and commits again | "Verified · this hand's shuffle was restarted"; if this browser's seed had been sent, "Shuffle restarted after your seed was sent" |
| A player withholds a seed on purpose | `security.md` §5.5: they can't predict either deck | "Verified · 1 of 9 player seeds missing" |

A disconnect never delays the table by more than the 2 s window, and never by anything at all between hands that
are already counting down.

**Tests:** `apps/server/test/fairness-seeds.test.ts` covers four cases. Both seeds mixed in and never relayed. A
committed seed that never comes, where the deal waits exactly the window. Commits closing inside the countdown, so
the deal is on time, with a reconnecting player still revealing. The refusals. `apps/web/test/fairness-seeds.test.ts`
covers the browser's steps and the verifier's checks. `e2e/verify-shuffle.spec.ts` has two real browsers mix in
their seeds; both verify, and the standalone script accepts each proof file.

### 7.3 What the device checks (adds to §5)

For each hand the browser keeps its record (commitments, cards) and **every opening of the hand's round**
(`vegas.fairseed.<tableId>`): the server commitment, the commitments shown when commits closed (a list that gets
shorter stays whole), its own seed, and whether that seed was sent.

**"This hand didn't verify"** if a revealed seed doesn't match the commitment it saw during the hand, or the hand's
commitments aren't the ones it saw, on top of §5's checks.

**A warning, never the plain "Shuffle verified"** (owner, 2026-12-16), strongest first:

| Verdict | When |
|---|---|
| "Your seed was sent but not used" / "Shuffle restarted after your seed was sent" (strong) | This browser's seed left it and isn't in the deck |
| "Verified · this hand's shuffle was restarted" | The hand had more than one server commitment, the dealt one included |
| "Verified · 2 of 9 player seeds missing" | A commitment of a player dealt in wasn't mixed in. Counted from the list at the close, so a commitment the server leaves out of the hand altogether counts too. A player who committed and wasn't dealt in doesn't |

Verify a hand opens the gravest hand of the session; the text says in how many hands it happened, since one lost
connection is normal and a pattern isn't. The standalone script prints the same warnings from the proof file.

### 7.4 Stored (no migration)

New optional fields. An older hand reads as "no player seeds": `revealedHand` in `fairness.ts` fills empty lists,
and a phase-1 payload fixture is tested. `SCHEMA_VERSION` stays 1, as with earlier optional fields:
- `FAIRNESS_COMMITTED` gets `clientCommits: {seat, alias, commit}[]` and `missing: seat[]`.
- `FAIRNESS_SEED` (restricted, encrypted) gets `clientSeeds: {seat, alias, seed}[]`.

### 7.5 Open

- **The frames for §7.3's warnings** are in review pack B1 (2026-12-16). Their words are tested (`labels.spec.ts`);
  their snapshots and the design-system spec follow the owner's approval.
- **The 2 s window** is `[A]`, accepted by the owner (2026-12-16): `FAIRNESS_REVEAL_MS` in `table.ts`.
