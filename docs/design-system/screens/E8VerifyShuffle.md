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
| notice:status | Shuffle verified This deck order was locked before the first card was  | 395 | 101 | 650 | 66 |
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
| button:primary | Start a new table with these settings | 1022 | 812 | 298 | 52 |

## Phone · 390x844 · `E8VerifyShufflePhone`

_Verify shuffle, hand #47, after the session · phone_

| Component | Label / content | x | y | w | h |
|---|---|---|---|---|---|
| header |  | 0 | 0 | 390 | 60 |
| button:ghost | Sign in | 307 | 8 | 75 | 44 |
| panel:dialog | Verify shuffle | 0 | 44 | 390 | 800 |
| icon-button | Close | 340 | 61 | 44 | 44 |
| notice:status | Shuffle verified This deck order was locked before the first card was  | 16 | 109 | 358 | 86 |
| segmented/radio | [Standings] of 3 | 16 | 205 | 358 | 44 |
| icon-button | Copy | 338 | 226 | 36 | 36 |
| icon-button | Copy | 338 | 304 | 36 | 36 |
| icon-button | Copy | 338 | 399 | 36 | 36 |
| button:secondary | CSV | 16 | 768 | 128 | 52 |
| button:primary | New table | 152 | 768 | 222 | 52 |
| button:secondary | Proof | 16 | 771 | 128 | 52 |
| button:primary | Done | 152 | 771 | 222 | 52 |
