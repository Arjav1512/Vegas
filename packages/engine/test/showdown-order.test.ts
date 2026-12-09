// Showdown order must never change who gets paid (QA-01 and QA-13, QA audit 2026-12-09). The engine auto-mucks hands
// that can no longer win, in showdown order; the bad beat jackpot, the high hand and the 7-2 bounty must give the same
// result whichever hand shows first. Every seat assignment, button and river bettor is tried, plus a property over
// random deals against an order-free oracle.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  BAD_BEAT_QUALIFIERS,
  apply,
  bestFive,
  bestHandValue,
  evaluateHand,
  highHandCandidate,
  qualifiesBadBeat,
  type Card,
  type HandModifiers,
  type HandState,
} from "../src/index";
import { seededRng } from "../test-support/seeded-rng";
import { stackedRng } from "../test-support/decks";
import { start } from "./helpers";

const RULES = { minDealtIn: 4, minLosingValue: BAD_BEAT_QUALIFIERS.QUAD_EIGHTS };
const BAD_BEAT: HandModifiers = { badBeat: { minValue: RULES.minLosingValue, minDealtIn: RULES.minDealtIn } };

/** Everyone checks (or calls) to showdown; on the river `bettor` (a seat, if any) bets the minimum, so shows first. */
function checkDown(s0: HandState, bettor: number | null): HandState {
  let s = s0;
  for (let guard = 0; s.status === "BETTING"; guard++) {
    if (guard > 60) throw new Error("hand did not finish");
    const seat = s.toAct!;
    const tries =
      s.street === "RIVER" && seat === bettor ? (["BET", "CHECK", "CALL"] as const) : (["CHECK", "CALL"] as const);
    let next: HandState | null = null;
    for (const action of tries) {
      const r = apply(s, action === "BET" ? { type: "ACTION", seat, action, amount: 2 } : { type: "ACTION", seat, action });
      if (r.ok) {
        next = r.state;
        break;
      }
    }
    if (!next) throw new Error(`seat ${seat} could not check, call or bet`);
    s = next;
  }
  return s;
}

/** Every injective assignment of `n` hands to seats 1..maxSeat. */
function* assignments(n: number, maxSeat: number, prefix: number[] = []): Generator<number[]> {
  if (prefix.length === n) {
    yield prefix;
    return;
  }
  for (let seat = 1; seat <= maxSeat; seat++) if (!prefix.includes(seat)) yield* assignments(n, maxSeat, [...prefix, seat]);
}

/** Plays one stacked hand for every seat assignment, button and river bettor, calling `check` with the seat of each hand. */
function everyOrder(holes: Card[][], board: Card[], modifiers: HandModifiers, check: (s: HandState, seatOf: number[]) => void): number {
  let hands = 0;
  for (const seats of assignments(holes.length, 6)) {
    const spec = Object.fromEntries(seats.map((seat, i) => [seat, holes[i]!]));
    for (const button of seats) {
      for (const bettor of [null, ...seats]) {
        const stacks = Object.fromEntries(seats.map((x) => [x, 100]));
        const s0 = start({ stacks, button, modifiers, rng: stackedRng({ seats, button, holes: spec, boards: [board] }) }).state;
        const s = checkDown(s0, bettor);
        expect(s.result?.endedBy).toBe("SHOWDOWN");
        check(s, seats);
        hands++;
      }
    }
  }
  return hands;
}

const sorted = (cards: readonly Card[]) => [...cards].sort();

describe("the bad beat jackpot doesn't depend on showdown order (QA-01)", () => {
  // Audit scenario R12: four eights with both hole cards lose to a straight flush; two hands that can't win.
  const board: Card[] = ["8s", "8c", "Js", "Qs", "Kd"];
  const holes: Card[][] = [
    ["8h", "8d"], // four eights: the qualifying loser
    ["9s", "Ts"], // queen-high straight flush: the winner
    ["2c", "3d"],
    ["4c", "5h"],
  ];

  it("pays the same loser and winner in every order (every seat assignment, button and river bettor)", () => {
    const n = everyOrder(holes, board, BAD_BEAT, (s, seatOf) => {
      expect(qualifiesBadBeat(s, RULES)).toEqual({ loser: seatOf[0], winner: seatOf[1] });
      // The losing hand is shown (that's what qualifies it); hands that can't win or qualify are still mucked.
      expect(s.result!.reveals.map((r) => r.seat)).toContain(seatOf[0]);
      expect(s.result!.mucks.length + s.result!.reveals.length).toBe(4);
    });
    expect(n).toBe(360 * 4 * 5);
  });

  it("the high hand is the same in every order", () => {
    everyOrder(holes, board, BAD_BEAT, (s) => {
      expect(sorted(highHandCandidate(s)!.cards)).toEqual(sorted(["8s", "9s", "Ts", "Js", "Qs"]));
      expect(highHandCandidate(s)!.value).toBe(evaluateHand(["9s", "Ts", "Js", "Qs", "8s"]));
    });
  });

  it("without the jackpot, a beaten hand is still mucked when a better hand shows first (no extra reveals)", () => {
    let mucked = 0;
    everyOrder(holes, board, {}, (s, seatOf) => {
      if (s.result!.mucks.includes(seatOf[0]!)) mucked++;
    });
    expect(mucked).toBeGreaterThan(0);
  });
});

describe("the 7-2 bounty doesn't depend on showdown order", () => {
  it("the 7-2 that wins the main pot alone collects in every order", () => {
    const board: Card[] = ["7c", "7d", "2h", "Ks", "3s"];
    const holes: Card[][] = [
      ["7h", "2c"], // sevens full of twos
      ["As", "Kh"],
      ["Qh", "Qd"],
      ["4c", "5c"],
    ];
    everyOrder(holes, board, { bounty72: { amount: 10 } }, (s, seatOf) => {
      expect(s.bounty?.winner).toBe(seatOf[0]);
    });
  });
});

/** Order-free oracle for §16.2 over every hand that reached showdown, shown or not. */
function oracle(s: HandState, minValue: number): { loser: number; winner: number } | null {
  const r = s.result!;
  if (r.endedBy !== "SHOWDOWN" || r.runs !== 1 || s.boardsCount !== 1 || s.seats.length < 4) return null;
  const main = r.pots[0]!.portions[0]!;
  const board = s.boards[0]!;
  const live = s.seats.filter((x) => !x.folded && r.pots[0]!.eligible.includes(x.seat));
  const value = (seat: number) => bestHandValue(s.handUse, s.seats.find((x) => x.seat === seat)!.holeCards, board);
  const best = Math.max(...main.winners.map(value));
  const pos = (seat: number) => (seat > s.button ? seat - s.button : seat - s.button + 100);
  let loser: { seat: number; value: number } | null = null;
  for (const st of [...live].sort((a, b) => pos(a.seat) - pos(b.seat))) {
    if (main.winners.includes(st.seat)) continue;
    const v = value(st.seat);
    if (v < minValue || v >= best) continue;
    if (!st.holeCards.every((c) => bestFive(s.handUse, st.holeCards, board).includes(c))) continue;
    if (!loser || v > loser.value) loser = { seat: st.seat, value: v };
  }
  return loser ? { loser: loser.seat, winner: main.winners[0]! } : null;
}

describe("property: the bad beat matches an order-free oracle over random deals", () => {
  it("for any deal, button, river bettor and qualifier (20,000 hands)", () => {
    const qualifiers = [evaluateHand(["2s", "2h", "5d", "7c", "9s"]), evaluateHand(["2s", "2h", "3d", "3c", "9s"]), evaluateHand(["2s", "2h", "2d", "5c", "9s"]), BAD_BEAT_QUALIFIERS.QUAD_EIGHTS];
    let hits = 0;
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 31 - 1 }),
        fc.integer({ min: 4, max: 6 }),
        fc.nat(),
        fc.option(fc.nat()),
        fc.constantFrom(...qualifiers),
        (seed, n, buttonPick, bettorPick, minValue) => {
          const seats = Array.from({ length: n }, (_, i) => i + 1);
          const button = seats[buttonPick % n]!;
          const bettor = bettorPick === null ? null : seats[bettorPick % n]!;
          const stacks = Object.fromEntries(seats.map((x) => [x, 100]));
          const s0 = start({ stacks, button, modifiers: { badBeat: { minValue, minDealtIn: 4 } }, rng: seededRng(seed) }).state;
          const s = checkDown(s0, bettor);
          const want = oracle(s, minValue);
          expect(qualifiesBadBeat(s, { minDealtIn: 4, minLosingValue: minValue })).toEqual(want);
          if (want) hits++;
        },
      ),
      { numRuns: 20_000, seed: 72 },
    );
    expect(hits).toBeGreaterThan(1000); // the property is not vacuous
  }, 120_000);
});
