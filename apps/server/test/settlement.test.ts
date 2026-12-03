// PRD LEDG-003: fewest transfers; exact up to 12 non-zero players, greedy (≤ n − 1) beyond.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { EXACT_LIMIT, settle, type Balance, type Transfer } from "../src/settlement";

const b = (...nets: number[]): Balance[] => nets.map((net, i) => ({ id: `p${i}`, net }));

function applyTransfers(balances: readonly Balance[], transfers: readonly Transfer[]): Map<string, number> {
  const left = new Map(balances.map((x) => [x.id, x.net]));
  for (const t of transfers) {
    left.set(t.from, left.get(t.from)! + t.amount);
    left.set(t.to, left.get(t.to)! - t.amount);
  }
  return left;
}

/** Independent brute force: the most disjoint zero-sum groups the non-zero balances can be split into. */
function maxZeroGroups(nets: readonly number[]): number {
  if (nets.length === 0) return 0;
  const [first, ...rest] = nets;
  let best = 0;
  // `first` belongs to some zero-sum group: try every subset of the rest to join it.
  for (let mask = 0; mask < 1 << rest.length; mask++) {
    let sum = first!;
    const others: number[] = [];
    rest.forEach((v, i) => (mask & (1 << i) ? (sum += v) : others.push(v)));
    if (sum === 0) best = Math.max(best, 1 + maxZeroGroups(others));
  }
  return best;
}

describe("settlement", () => {
  it("returns nothing when everyone is square", () => {
    expect(settle(b(0, 0, 0))).toEqual([]);
    expect(settle([])).toEqual([]);
  });

  it("rejects balances that do not sum to zero", () => {
    expect(() => settle(b(10, -5))).toThrow(RangeError);
  });

  it("two players: one transfer", () => {
    expect(settle(b(-50, 50))).toEqual([{ from: "p0", to: "p1", amount: 50 }]);
  });

  it("finds independent zero-sum pairs instead of chaining", () => {
    expect(settle(b(-70, 60, -30, 40))).toHaveLength(3); // no zero-sum subgroup: 4 − 1
    // Greedy on the whole table would chain −70 → +70 … but here pairs square off separately: 2 transfers.
    expect(settle(b(-30, 70, -70, 30))).toEqual([
      { from: "p0", to: "p3", amount: 30 },
      { from: "p2", to: "p1", amount: 70 },
    ]);
    expect(settle(b(-70, 70, -30, 30))).toEqual([
      { from: "p0", to: "p1", amount: 70 },
      { from: "p2", to: "p3", amount: 30 },
    ]);
  });

  it("is deterministic and breaks ties by input order (seat, then join order)", () => {
    const t1 = settle(b(-20, 10, 10));
    expect(t1).toEqual([
      { from: "p0", to: "p1", amount: 10 },
      { from: "p0", to: "p2", amount: 10 },
    ]);
    expect(settle(b(-20, 10, 10))).toEqual(t1);
  });

  it("property: squares everyone, never pays zero or negative, and uses the exact minimum (n ≤ 9)", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -400, max: 400 }), { minLength: 1, maxLength: 8 }), (raw) => {
        const nets = [...raw, 0 - raw.reduce((a, x) => a + x, 0)];
        const balances = b(...nets);
        const t = settle(balances);
        for (const x of t) expect(x.amount).toBeGreaterThan(0);
        for (const v of applyTransfers(balances, t).values()) expect(v).toBe(0);
        const nonZero = nets.filter((x) => x !== 0);
        expect(t.length).toBe(nonZero.length - maxZeroGroups(nonZero));
      }),
      { numRuns: 300 },
    );
  });

  it(`beyond ${EXACT_LIMIT} non-zero players: greedy, at most n − 1 transfers, still squares everyone`, () => {
    const nets = Array.from({ length: 15 }, (_, i) => (i % 2 ? 37 : -29) * (i + 1));
    nets.push(0 - nets.reduce((a, x) => a + x, 0));
    const balances = b(...nets);
    const t = settle(balances);
    expect(t.length).toBeLessThanOrEqual(nets.filter((x) => x !== 0).length - 1);
    for (const v of applyTransfers(balances, t).values()) expect(v).toBe(0);
  });
});
