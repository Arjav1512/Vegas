# Chips to winner

Motion of chips from the pot to the winner.

## Anatomy

- 3 chip SVGs 24 (phone 20) along the pot→seat line; static frames show ghosts at 30% (opacity .18), 50% (.42) and the lead at 70% (1)

## Behaviour

- 420 ms `standard`, 40 ms stagger; split pots animate to each winner in parallel.

- The chips travel on the felt, under every card, seat and bet (z `felt`), and fade as they land: none stays on the table (pilot feedback, 2026-12-17).

## Accessibility

- Reduced motion: no trail; amount pill appears.

## Used in

H1, H2, H10, V2.
