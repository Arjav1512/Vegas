// game-rules.md §19.12 for the home-game modifiers: chip conservation, determinism, replay and no leaks over seeded
// random hands that combine bomb pots, two boards, run it twice, the 7-2 bounty, jackpot drops, all-in reveals,
// rabbit hunting and show cards.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { apply, viewFor } from "../src/index";
import { assertNoLeaks, conserved, playRandomHand } from "./random-hand";

const seedArb = fc.integer({ min: 0, max: 2 ** 31 - 1 });

describe("properties over seeded random hands with home-game modifiers", () => {
  it("chip conservation after every transition, jackpot drops included; the bounty is zero-sum (100,000 hands)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        let total: number | null = null;
        playRandomHand(seed, (s) => {
          const t = conserved(s);
          total ??= t;
          if (t !== total) throw new Error(`chips not conserved: ${t} vs ${total}`);
          for (const seat of s.seats) if (seat.stack < 0 || !Number.isInteger(seat.stack)) throw new Error("bad stack");
          if (s.result) for (const p of s.result.pots) if (p.portions.reduce((a, q) => a + q.amount, 0) !== p.amount) throw new Error("portions do not add up");
        });
      }),
      { numRuns: 100_000, seed: 11 },
    );
  }, 600_000);

  it("determinism and replay: the same seed and inputs give identical events and final state (10,000 hands)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const a = playRandomHand(seed);
        expect(JSON.stringify(playRandomHand(seed).events)).toBe(JSON.stringify(a.events));
        let state = a.start();
        for (const i of a.inputs) {
          const res = apply(state, i);
          if (!res.ok) throw new Error(`replay rejected ${res.error.code}`);
          state = res.state;
        }
        expect(state).toEqual(a.final);
      }),
      { numRuns: 10_000, seed: 12 },
    );
  }, 300_000);

  it("viewFor never leaks unshown hole cards, burns or undealt cards; run 2 and rabbit cards are public (10,000 hands)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        assertNoLeaks(playRandomHand(seed).states, viewFor);
      }),
      { numRuns: 10_000, seed: 13 },
    );
  }, 300_000);
});
