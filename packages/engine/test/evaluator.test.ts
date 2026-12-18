// game-rules.md §13, §19.5 — ranking, kickers, wheel, hand names; Omaha 2 + 3 rule.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { bestFive, bestHandValue, canonicalDeck, describeHand, evaluateHand, handCategory, madeHandName, rankValue, type Card } from "../src/index";

const h = (s: string) => s.split(" ") as Card[];
const ev = (s: string) => evaluateHand(h(s));

describe("categories and names", () => {
  const cases: Array<[string, number, string]> = [
    ["As Ks Qs Js Ts 2c 3d", 9, "Royal flush"],
    ["9d 8d 7d 6d 5d Ac Ah", 9, "Straight flush, nine high"],
    ["5h 4h 3h 2h Ah Kc Kd", 9, "Straight flush, five high"],
    ["9c 9d 9h 9s Kd 2c 3c", 8, "Four of a kind, nines"],
    ["Kc Kd Kh 5s 5d 2c 3h", 7, "Full house, kings full of fives"],
    ["Ah 9h 7h 4h 2h Kd Qc", 6, "Flush, ace high"],
    ["Tc 9d 8h 7s 6c 2d 2h", 5, "Straight, ten high"],
    ["Ac 2d 3h 4s 5c Kd Qh", 5, "Straight, five high"],
    ["7c 7d 7h Ks 2d 4c 9h", 4, "Three of a kind, sevens"],
    ["Jc Jd 4h 4s 9c 2d 3h", 3, "Two pair, jacks and fours"],
    ["6c 6d 9h 7s 4c 3d 2h", 2, "Pair of sixes"],
    ["Kc Jd 9h 7s 4c 3d 2h", 1, "High card, king"],
  ];
  for (const [cards, cat, name] of cases) {
    it(`${cards} → ${name}`, () => {
      const v = ev(cards);
      expect(handCategory(v)).toBe(cat);
      expect(describeHand(v)).toBe(name);
    });
  }

  it("orders categories strictly", () => {
    const ordered = cases.map(([c]) => ev(c));
    // royal > other straight flush > wheel straight flush > quads > ... > high card
    for (let i = 1; i < ordered.length; i++) expect(ordered[i - 1]!).toBeGreaterThan(ordered[i]!);
  });
});

describe("tie-breaks", () => {
  it("compares kickers", () => {
    expect(ev("Ac Ad Kh 7s 4c 3d 2h")).toBeGreaterThan(ev("Ac Ad Qh 7s 4c 3d 2h"));
    expect(ev("9c 9d 9h 9s Kd 2c 3c")).toBeGreaterThan(ev("9c 9d 9h 9s Qd 2c 3c"));
    expect(ev("Jc Jd 4h 4s Ac 2d 3h")).toBeGreaterThan(ev("Jc Jd 4h 4s Kc 2d 3h"));
  });

  it("uses the best five of seven (six-card flush, two trips, three pairs)", () => {
    expect(describeHand(ev("Ah Kh 9h 7h 4h 2h Qc"))).toBe("Flush, ace high");
    expect(ev("Ah Kh 9h 7h 4h 2h Qc")).toBe(ev("Ah Kh 9h 7h 4h 3c Qc"));
    expect(describeHand(ev("Kc Kd Kh 5s 5d 5h 2c"))).toBe("Full house, kings full of fives");
    expect(ev("Jc Jd 4h 4s 9c 9d 2h")).toBe(ev("Jc Jd 9c 9d 4h 3s 2h"));
  });

  it("six-high straight beats the wheel; suits never break ties", () => {
    expect(ev("2c 3d 4h 5s 6c Kd Qh")).toBeGreaterThan(ev("Ac 2d 3h 4s 5c Kd Qh"));
    expect(ev("Ah Kh Qh Jh 9h 2c 3c")).toBe(ev("As Ks Qs Js 9s 2d 3d"));
  });

  it("board plays: identical best five give equal values", () => {
    expect(ev("As Ks Qs Js Ts 2c 3d")).toBe(ev("As Ks Qs Js Ts 4h 5h"));
  });
});

describe("hand-use rules", () => {
  it("ANY_FIVE may use zero, one or two hole cards", () => {
    expect(bestHandValue("ANY_FIVE", h("2c 3d"), h("As Ks Qs Js Ts"))).toBe(ev("As Ks Qs Js Ts 2c 3d"));
  });

  it("Omaha: a board four-flush with one suited hole card is not a flush", () => {
    const v = bestHandValue("EXACTLY_TWO_PLUS_THREE", h("Qh 3c 4d 5s"), h("Ah Kh 7h 2h 9c"));
    expect(handCategory(v)).toBeLessThan(6);
    expect(handCategory(bestHandValue("ANY_FIVE", h("Qh 3c"), h("Ah Kh 7h 2h 9c")))).toBe(6);
  });

  it("Omaha: board quads play as trips plus two hole cards", () => {
    const v = bestHandValue("EXACTLY_TWO_PLUS_THREE", h("As Ad 2c 3d"), h("8c 8d 8h 8s Kc"));
    expect(describeHand(v)).toBe("Full house, eights full of aces");
  });

  it("Omaha: a board straight is not usable without two hole cards", () => {
    const v = bestHandValue("EXACTLY_TWO_PLUS_THREE", h("Ac Ad Kc Kd"), h("5c 6d 7h 8s 9c"));
    expect(describeHand(v)).toBe("Pair of aces");
  });

  it("rejects hands that cannot form five cards", () => {
    expect(() => evaluateHand(h("As Ks Qs Js"))).toThrow(RangeError);
  });
});

/** Independent, deliberately naive 5-card ranker used only to cross-check the fast evaluator. */
function naive5(cards: readonly Card[]): number {
  const ranks = cards.map(rankValue).sort((a, b) => b - a);
  const flush = new Set(cards.map((c) => c[1])).size === 1;
  const uniq = [...new Set(ranks)];
  let straightHigh = 0;
  if (uniq.length === 5 && uniq[0]! - uniq[4]! === 4) straightHigh = uniq[0]!;
  if (uniq.join() === "14,5,4,3,2") straightHigh = 5;
  const groups = uniq
    .map((r) => [ranks.filter((x) => x === r).length, r] as const)
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const pattern = groups.map((g) => g[0]).join("");
  const byGroup = groups.map((g) => g[1]);
  let cat: number;
  let tb: number[];
  if (straightHigh && flush) [cat, tb] = [9, [straightHigh]];
  else if (pattern === "41") [cat, tb] = [8, byGroup];
  else if (pattern === "32") [cat, tb] = [7, byGroup];
  else if (flush) [cat, tb] = [6, ranks];
  else if (straightHigh) [cat, tb] = [5, [straightHigh]];
  else if (pattern === "311") [cat, tb] = [4, byGroup];
  else if (pattern === "221") [cat, tb] = [3, byGroup];
  else if (pattern === "2111") [cat, tb] = [2, byGroup];
  else [cat, tb] = [1, ranks];
  const t = [...tb, 0, 0, 0, 0, 0];
  return cat * 2 ** 20 + t[0]! * 2 ** 16 + t[1]! * 2 ** 12 + t[2]! * 2 ** 8 + t[3]! * 2 ** 4 + t[4]!;
}

function combos<T>(items: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (items.length < k) return [];
  const [first, ...rest] = items;
  return [...combos(rest, k - 1).map((c) => [first!, ...c]), ...combos(rest, k)];
}

describe("property: fast 7-card evaluator equals brute force over all 21 five-card subsets", () => {
  it("agrees on 3,000 random hands", () => {
    fc.assert(
      fc.property(fc.shuffledSubarray(canonicalDeck(), { minLength: 7, maxLength: 7 }), (seven) => {
        const brute = Math.max(...combos(seven, 5).map(naive5));
        expect(evaluateHand(seven)).toBe(brute);
      }),
      { numRuns: 3000, seed: 20261202 },
    );
  });
});

describe("bestFive (cards that make the hand, for the winner highlight)", () => {
  it("returns the five cards of the best hand", () => {
    expect([...bestFive("ANY_FIVE", h("Ah Kh"), h("Qh Jh Th 2c 3d"))].sort()).toEqual(h("Ah Kh Qh Jh Th").sort());
  });
  it("picks the top five of a six-card flush", () => {
    expect([...bestFive("ANY_FIVE", h("Ah 2h"), h("Kh 9h 7h 4h Qc"))].sort()).toEqual(h("Ah Kh 9h 7h 4h").sort());
  });
  it("returns the board when the board plays", () => {
    expect([...bestFive("ANY_FIVE", h("2c 3d"), h("As Ks Qs Js Ts"))].sort()).toEqual(h("As Ks Qs Js Ts").sort());
  });
  it("follows the Omaha two-plus-three rule", () => {
    const five = bestFive("EXACTLY_TWO_PLUS_THREE", h("As Ad 2c 3d"), h("8c 8d 8h 8s Kc"));
    expect(five.filter((c) => ["As", "Ad", "2c", "3d"].includes(c))).toHaveLength(2);
    expect(evaluateHand(five)).toBe(bestHandValue("EXACTLY_TWO_PLUS_THREE", h("As Ad 2c 3d"), h("8c 8d 8h 8s Kc")));
  });
  it("always has the same value as bestHandValue (property)", () => {
    fc.assert(
      fc.property(fc.shuffledSubarray(canonicalDeck(), { minLength: 7, maxLength: 7 }), (seven) => {
        const [hole, board] = [seven.slice(0, 2), seven.slice(2)];
        const five = bestFive("ANY_FIVE", hole, board);
        expect(five).toHaveLength(5);
        expect(evaluateHand(five)).toBe(bestHandValue("ANY_FIVE", hole, board));
      }),
      { numRuns: 1000, seed: 7 },
    );
  });
});

describe("madeHandName (own hand label, amended INV-8: made hand only, never draws or odds)", () => {
  it("preflop names only a pocket pair", () => {
    expect(madeHandName("ANY_FIVE", h("9c 9d"), [])).toBe("Pair of nines");
    expect(madeHandName("ANY_FIVE", h("Ac Kd"), [])).toBeNull();
  });
  it("from the flop on names the best made hand, not draws", () => {
    expect(madeHandName("ANY_FIVE", h("8d 6h"), h("3s 6c 6s"))).toBe("Three of a kind, sixes");
    // four to a flush is still just high card: draws are never named
    expect(madeHandName("ANY_FIVE", h("Ah 2h"), h("Kh 9h 4c"))).toBe("High card, ace");
    expect(madeHandName("ANY_FIVE", h("Ah 2h"), h("Kh 9h 4h"))).toBe("Flush, ace high");
  });
  it("follows the Omaha two-plus-three rule", () => {
    expect(madeHandName("EXACTLY_TWO_PLUS_THREE", h("Ac Ad Kc Kd"), h("5c 6d 7h 8s 9c"))).toBe("Pair of aces");
  });
  it("names the made hand, never a board-relative term like 'Top pair' (RQ-65)", () => {
    // The V1 frame: A K Q J on K 9 4 pairs the board's king; Hold'em A K on the same flop too.
    expect(madeHandName("EXACTLY_TWO_PLUS_THREE", h("Ah Kc Qh Jd"), h("Kh 9s 4d"))).toBe("Pair of kings");
    expect(madeHandName("ANY_FIVE", h("Ah Kc"), h("Kh 9s 4d"))).toBe("Pair of kings");
    const relative = /\b(top|second|middle|bottom|over|under)[ -]?(pair|two|set)\b|\bnuts?\b/i;
    fc.assert(
      fc.property(fc.shuffledSubarray(canonicalDeck(), { minLength: 5, maxLength: 7 }), fc.boolean(), (cards, omaha) => {
        const hole = omaha ? cards.slice(0, 4) : cards.slice(0, 2);
        const board = cards.slice(hole.length);
        if (omaha && board.length < 3) return;
        const name = madeHandName(omaha ? "EXACTLY_TWO_PLUS_THREE" : "ANY_FIVE", hole, board);
        expect(name ?? "").not.toMatch(relative);
      }),
      // Seeded like the other property tests here, so every run checks the same hands and coverage doesn't drift.
      { numRuns: 500, seed: 42 },
    );
  });
});
