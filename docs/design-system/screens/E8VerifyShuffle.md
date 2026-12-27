# E8VerifyShuffle · Verify shuffle (after the session)

**When:** Session ended → Verify a hand.

**References:** `reference/E8VerifyShuffleDesktop.png` (1440x900), `reference/E8VerifyShuffleDesktop@2x.png`, `reference/E8VerifyShufflePhone.png` (390x844), `reference/E8VerifyShufflePhone@2x.png`

## Behaviour and states

- Status, commitment (published before the deal), server seed (revealed when the session ended), player seeds (commit-then-reveal), recomputed deck with dealt cards outlined. Note: the deck order includes folded and mucked cards, so it is revealed only after the session and only to its players. Proof file (download), How it works.

## New functionality

- Verify shuffle: NEW.

## Base layout

Table screens use the stage geometry in `foundations.md` §3.3 (desktop) and §3.4 (phone): header, rail/felt/front edge, pot, board, seat positions, console columns and action slots. Components are specified in `components/`. The tables below list every element in this frame with its exact box (x, y, width, height in frame px, top-left origin).

## Desktop · 1440x900 · `E8VerifyShuffleDesktop`

_Verify shuffle, hand #47, after the session · desktop_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 1440 | 72 |
| button:ghost | Sign in | 1317 | 14 | 83 | 44 |
| panel:dialog | Verify shuffle · Hand #47 of 48 | 370 | 24 | 700 | 792 |
| icon-button | Close | 1013 | 45 | 44 | 44 |
| notice:status | Deck matches its commitment This deck order was locked before the first card was  | 395 | 101 | 650 | 66 |
| icon-button | Copy | 1009 | 198 | 36 | 36 |
| icon-button | Copy | 1009 | 276 | 36 | 36 |
| toggle:off | Mark paid | 1217 | 301 | 78 | 30 |
| toggle:off | Mark paid | 1217 | 345 | 78 | 30 |
| icon-button | Copy | 1009 | 354 | 36 | 36 |
| toggle:off | Mark paid | 1217 | 389 | 78 | 30 |
| toggle:off | Mark paid | 1217 | 433 | 78 | 30 |
| toggle:off | Mark paid | 1217 | 477 | 78 | 30 |
| toggle:off | Mark paid | 1217 | 521 | 78 | 30 |
| toggle:off | Mark paid | 1217 | 565 | 78 | 30 |
| toggle:off | Mark paid | 1217 | 609 | 78 | 30 |
| button:secondary | Copy summary | 765 | 660 | 261 | 44 |
| button:secondary | Download CSV | 1034 | 660 | 261 | 44 |
| button:secondary | Verify a hand | 1183 | 750 | 128 | 40 |
| button:secondary | Proof file | 840 | 755 | 126 | 44 |
| button:primary | Done | 974 | 755 | 71 | 44 |
| button:primary | New table, same settings | 1022 | 812 | 298 | 52 |

## Phone · 390x844 · `E8VerifyShufflePhone`

_Verify shuffle, hand #47, after the session · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 60 |
| button:ghost | Sign in | 307 | 8 | 75 | 44 |
| panel:dialog | Verify shuffle | 0 | 44 | 390 | 800 |
| icon-button | Close | 340 | 61 | 44 | 44 |
| notice:status | Deck matches its commitment This deck order was locked before the first card was  | 16 | 109 | 358 | 86 |
| segmented/radio | [Standings] of 3 | 16 | 205 | 358 | 44 |
| icon-button | Copy | 338 | 226 | 36 | 36 |
| icon-button | Copy | 338 | 304 | 36 | 36 |
| icon-button | Copy | 338 | 399 | 36 | 36 |
| button:secondary | CSV | 16 | 768 | 128 | 52 |
| button:primary | New table | 152 | 768 | 222 | 52 |
| button:secondary | Proof | 16 | 771 | 128 | 52 |
| button:primary | Done | 152 | 771 | 222 | 52 |

## Built (2026-12-15; owner's approvals V4–V9, D4)

- Each hash row's label sits above its value (`HexLine` `stacked`), as the reference draws it.
- The folded-cards note reads: "After the session, players who were dealt into a hand can check its shuffle. That
  shows every card dealt in the hand, including folded ones."
- Outcomes: "Deck matches its commitment" (player seeds mixed in), "Deck matches its commitment · server seed only" (phase 1), "This hand
  didn't verify" (red). Player seeds row: "None this hand: dealt from the server seed alone" until phase 2.
- Warnings (owner, 2026-12-16, B1; tones in `components/verify.md`). A hand with a missing seed or a restarted shuffle
  never reads "Deck matches its commitment":
  - amber: "Deck matches · 2 of 9 player seeds missing"; "Deck matches · this hand's shuffle was restarted"; "Deck matches ·
    shuffle restarted, 2 of 9 player seeds missing". A restart says plainly what it is, since every server update
    during a game causes one: "The server restarted before this hand was dealt (for example, for an update), so its
    shuffle was started again. The deck was still locked before the deal."
  - red, on the browser whose seed it was: "Your seed was sent but not used" (its player seeds row ends "· yours not
    used"); "Shuffle restarted after your seed was sent".
  - If it happened in more than one hand, the text says in how many ("in 6 of your 31 hands").
  - Screens: VSMissing, VSMissingOften, VSRestarted, VSRestartedMissing, VSMineUnused, VSMineUnusedOften,
    VSMineRestarted.
- Verify a hand opens the session's gravest hand: one that didn't verify, then this player's own seed unused, then
  any other warning, then the last hand.
- How it works opens `docs/verifiable-shuffle.md`; Proof file downloads the reveal and what this device saw.
- Opened from E7's Verify a hand, enabled when the table used the verifiable shuffle; the menu's "Verify shuffle"
  reads "When the session ends" during play; the live hand log shows "Deck locked before the deal · <commitment>".
