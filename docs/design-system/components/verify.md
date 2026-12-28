# Verify shuffle

Prove a deck was fixed before the deal (NEW, ships with the provably fair shuffle).

## Anatomy

- Status: tint accent .08 + border .35, shield disc 36 accent, 'Deck matches its commitment' 15/600 + 14 `text2`. The disc stays a
  36 px circle however long the text is
- Status tones (owner, 2026-12-16, B1):

| Tone | Surface, border, disc | Icon | When |
|---|---|---|---|
| ok | accent .08, accent .35, `accent` | `shield` | every seed used, or nobody committed one |
| warn | `warningSurface`, `warningBorder`, `warning` (ink `warningInk`) | `minus` (seeds missing), `shuffle` (restarted, with or without seeds missing) | verified, with something to know |
| alert | `dangerSurface`, `dangerBorder`, `danger` | `minus` (this player's seed left out), `shuffle` (restarted after it was sent) | verified, but this player's own seed was sent and not used |
| bad | the same as alert | `x` | the hand didn't verify |

- Hex lines: label 13 `text2` + mono 13 value with ellipsis + copy ib 36
- Folded-cards note: eye 15 + 13/18 `text2`
- Deck grid 13 columns: mini cards 40x54 gap 6 (phone 24x34 gap 3); dealt outlined 2px accent; burns .55; others .32

## States

| State | Spec |
|---|---|
| during the session | not available: links read 'Verifiable when the session ends' |

## Behaviour

- Only after the session ends, only for its players. Commitment published before each deal; server seed revealed at session end; player seeds commit-then-reveal.

## Accessibility

- Deck grid `aria-label`.

## Used in

E7, E8, P1, P10.
