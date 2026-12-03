// game-rules.md §19.12 for PLO4, Pineapple and Double Board Omaha: chip conservation over 100,000 seeded random
// hands per variant (with random home-game modifiers and discards), determinism, replay and no leaks.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { apply, viewFor, type VariantId } from "../src/index";
import { assertNoLeaks, conserved, playRandomHand } from "./random-hand";

const seedArb = fc.integer({ min: 0, max: 2 ** 31 - 1 });

describe.each<VariantId>(["PLO4", "PIN", "DBO"])("properties over seeded random %s hands", (variant) => {
  it("chip conservation after every transition, and portions add up to each pot (100,000 hands)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        let total: number | null = null;
        playRandomHand(
          seed,
          (s) => {
            const t = conserved(s);
            total ??= t;
            if (t !== total) throw new Error(`chips not conserved: ${t} vs ${total}`);
            for (const seat of s.seats) if (seat.stack < 0 || !Number.isInteger(seat.stack)) throw new Error("bad stack");
            if (s.result) for (const p of s.result.pots) if (p.portions.reduce((a, q) => a + q.amount, 0) !== p.amount) throw new Error("portions do not add up");
          },
          variant,
        );
      }),
      { numRuns: 100_000, seed: 21 },
    );
  }, 900_000);

  it("determinism, replay and no leaks (5,000 hands)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const a = playRandomHand(seed, undefined, variant);
        expect(JSON.stringify(playRandomHand(seed, undefined, variant).events)).toBe(JSON.stringify(a.events));
        let state = a.start();
        for (const i of a.inputs) {
          const res = apply(state, i);
          if (!res.ok) throw new Error(`replay rejected ${res.error.code}`);
          state = res.state;
        }
        expect(state).toEqual(a.final);
        assertNoLeaks(a.states, viewFor);
      }),
      { numRuns: 5_000, seed: 22 },
    );
  }, 600_000);
});
