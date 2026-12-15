# Verifiable shuffle

How a player can check, after a session, that every deck was fixed before the deal and dealt exactly as recorded.
It builds on the confirmed protocol in `security.md` §5 and settles TD-013 (the primitives). Status (2026-12-15):
**built behind `FAIRNESS=on` (off by default): engine, server and the screens (approved V4–V9, D4). Phase 2 (player
seeds) next.**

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
- **On their own computer:** `scripts/verify-shuffle.mjs` is ~120 lines of plain Node.js with no dependencies and no
  code from the app: `node verify-shuffle.mjs reveal.json [my-hands.json]`. It is a second, independent
  implementation; the tests run both on random inputs and require identical results.

## 6. Build status and what's next

| Part | State |
|---|---|
| Primitives, keyed generator, shuffle, commitments, verify function, test vectors | Built: `apps/server/src/fairness.ts`, tests |
| Standalone verifier | Built: `scripts/verify-shuffle.mjs` |
| Commitments recorded per hand; reveal endpoint `POST /api/tables/:id/fairness` | Built behind `FAIRNESS=on`, off by default |
| Client seeds (phase 2) | Designed (§2.3, `security.md` §5.3–5.5); needs protocol messages and a browser side |
| Screens: hand log line, table menu item, results page entry, verify dialog | Built (approved 2026-12-15) |
| Turning it on in production | `FAIRNESS=on` in Render's dashboard (owner's D3: after the screens are wired and tested) |
