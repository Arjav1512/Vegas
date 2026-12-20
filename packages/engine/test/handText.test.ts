// The approved table of short hand names (owner, 2026-12-17), from the engine's own names for real hands.
import { describe, expect, it } from "vitest";
import { describeHand, evaluateHand, shortHandText, type Card } from "../src/index";

const short = (cards: string) => shortHandText(describeHand(evaluateHand(cards.split(" ") as Card[])));

describe("short hand names", () => {
  it.each([
    ["Kc Jd 9h 7s 4c 3d 2h", "High Card (K)"],
    ["Ac Ad 9h 7s 4c 3d 2h", "Pair of A"],
    ["Ac Ad 8h 8s 4c 3d 2h", "Two Pair (A, 8)"],
    ["Qc Qd Qh 8s 4c 3d 2h", "Three of a Kind (Q)"],
    ["Tc 9d 8h 7s 6c 2d 2h", "Straight (10)"],
    ["Tc Td 9h 7s 4c 3d 2h", "Pair of 10"],
    ["Tc Td Th 4s 4c 3d 2h", "Full House (10, 4)"],
    ["Ah Kh 9h 7h 4h 2c Qc", "Flush (A)"],
    ["Kc Kd Kh 5s 5d 2c 3h", "Full House (K, 5)"],
    ["9c 9d 9h 9s 5d 2c 3h", "Four of a Kind (9)"],
    ["9h 8h 7h 6h 5h 2c 3d", "Straight Flush (9)"],
    ["As Ks Qs Js Ts 2c 3d", "Royal Flush"],
  ])("%s reads %s", (cards, name) => {
    expect(short(cards)).toBe(name);
  });

  it("the wheel reads by its five, never by its ace (owner)", () => {
    expect(short("Ac 2d 3h 4s 5c Kd Qh")).toBe("Straight (5)");
    expect(short("Ac 2d 3h 4s 5c")).toBe("Straight (5)");
    expect(short("Ah 2h 3h 4h 5h Kd Qc")).toBe("Straight Flush (5)");
    // A six makes it the six-high straight; ten to ace is the ace-high one.
    expect(short("Ac 2d 3h 4s 5c 6d Qh")).toBe("Straight (6)");
    expect(short("Ac Kd Qh Js Tc 3d 2h")).toBe("Straight (A)");
  });

  it("over a thousand different hands all get a short name, with no full rank word left", () => {
    const ranks = "23456789TJQKA";
    const suits = "cdhs";
    const seen = new Set<number>();
    // A fixed walk through five-card hands (no random numbers in the engine's tests without a seed).
    const deck = [...ranks].flatMap((x) => [...suits].map((s) => `${x}${s}` as Card));
    for (let a = 0; a < 48; a++)
      for (let b = a + 1; b < 49; b++)
        for (let c = b + 1; c < 50; c += 3)
          for (let d = c + 1; d < 51; d += 5)
            for (let e = d + 1; e < 52; e += 2) {
              const v = evaluateHand([deck[a]!, deck[b]!, deck[c]!, deck[d]!, deck[e]!]);
              if (seen.has(v)) continue;
              seen.add(v);
              // Every rank as on the cards, ten as "10", never "T" (owner, 2026-12-20).
              expect(shortHandText(describeHand(v)).replace(/\b(10|[2-9JQKA])(?![a-z])/g, "R")).toMatch(/^(High Card \(R\)|Pair of R|Two Pair \(R, R\)|Three of a Kind \(R\)|Straight \(R\)|Flush \(R\)|Full House \(R, R\)|Four of a Kind \(R\)|Straight Flush \(R\)|Royal Flush)$/);
            }
    expect(seen.size).toBeGreaterThan(1000);
  });

  it("inside sentences, boards, runs and log lines; other words stay", () => {
    expect(shortHandText("Flush, ace high beats your pair of kings.")).toBe("Flush (A) beats your Pair of K.");
    expect(shortHandText("Pair of kings, ace kicker beats your pair of kings, queen kicker.")).toBe("Pair of K, A kicker beats your Pair of K, Q kicker.");
    expect(shortHandText("You and Raj both have a queen-high straight. 300 splits two ways, 150 each.")).toBe("You and Raj both have a Straight (Q). 300 splits two ways, 150 each.");
    expect(shortHandText("Board 1 goes to Maya with an ace-high flush. Board 2 goes to you with a pair of eights.")).toBe("Board 1 goes to Maya with a Flush (A). Board 2 goes to you with a Pair of 8.");
    expect(shortHandText("Board 1: Pair of eights · Board 2: —")).toBe("Board 1: Pair of 8 · Board 2: —");
    expect(shortHandText("Ana shows A♠ A♦ (Three of a kind, aces / Full house, aces full of tens)")).toBe("Ana shows A♠ A♦ (Three of a Kind (A) / Full House (A, 10))");
    expect(shortHandText("Ben wins 40 from side pot 1 with two pair, tens and twos")).toBe("Ben wins 40 from side pot 1 with Two Pair (10, 2)");
    expect(shortHandText("Everyone folded on the turn. Sit in seat four.")).toBe("Everyone folded on the turn. Sit in seat four.");
  });
});
