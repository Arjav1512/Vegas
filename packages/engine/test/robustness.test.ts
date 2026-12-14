// Robustness across all four variants (QA brief 2026-12-14; the QA audit's "not tested" list):
// - showdown order never changes who wins any pot portion (which hand shows first is the river bettor's);
// - only legal inputs change the state: any other input is refused and the state is untouched (fuzz);
// - run it twice on Double Board Omaha pays four portions per pot (two runs × two boards);
// - the 7-2 bounty is collected in Pineapple, where the 7-2 is what's left after the discard.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { apply, ENABLED_VARIANTS, legalActions, newHand, pendingInputs, shuffle, uniformInt, type HandInput, type HandState, type VariantId } from "../src/index";
import { seededRng } from "../test-support/seeded-rng";
import { chipTotal } from "./helpers";

const seedArb = fc.integer({ min: 0, max: 2 ** 31 - 1 });

/** Discards (Pineapple) and runouts as the server would drive them; votes "no" to running it twice. */
function settleNonBetting(s0: HandState): HandState {
  let s = s0;
  for (let guard = 0; guard < 40 && s.status !== "BETTING" && s.status !== "POST_HAND" && s.status !== "CLOSED"; guard++) {
    let r;
    if (s.status === "RUNOUT") r = apply(s, { type: "RUNOUT_NEXT" });
    else if (s.status === "DISCARD") {
      const p = pendingInputs(s)[0]!;
      const seat = s.seats.find((x) => x.seat === p.seat)!;
      r = apply(s, { type: "DISCARD", seat: p.seat, card: seat.holeCards[seat.holeCards.length - 1]! });
    } else if (s.status === "RIT_DECISION") r = apply(s, { type: "RIT_VOTE", seat: pendingInputs(s)[0]!.seat, vote: false });
    else break;
    if (!r.ok) throw new Error(`${s.status}: ${r.error.code}`);
    s = r.state;
  }
  return s;
}

/** Everyone checks or calls to showdown; on the river `bettor` bets the minimum first, so that hand shows first. */
function checkDown(s0: HandState, bettor: number | null): HandState {
  let s = settleNonBetting(s0);
  for (let guard = 0; s.status === "BETTING"; guard++) {
    if (guard > 80) throw new Error("hand did not finish");
    const seat = s.toAct!;
    const la = legalActions(s, seat)!;
    const input: HandInput =
      s.street === "RIVER" && seat === bettor && la.raise
        ? { type: "ACTION", seat, action: la.canCheck ? "BET" : "RAISE", amount: la.raise.min }
        : { type: "ACTION", seat, action: la.canCheck ? "CHECK" : "CALL" };
    const r = apply(s, input);
    if (!r.ok) throw new Error(`${input.type} ${r.error.code}`);
    s = settleNonBetting(r.state);
  }
  return s;
}

/** Who wins each portion of each pot, by pot index, run and board. */
function winners(s: HandState): string[] {
  return (s.result?.pots ?? []).flatMap((p, i) => p.portions.map((q) => `${i}:${q.run}:${q.board}:${[...q.winners].sort((a, b) => a - b).join(",")}`));
}

describe.each<VariantId>([...ENABLED_VARIANTS])("%s", (variant) => {
  it("showdown order never changes who wins: any river bettor, the same winners per pot, run and board (500 deals)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const r = seededRng(seed);
        const n = 3 + uniformInt(r, 4);
        const seats = shuffle(r, [1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, n).sort((a, b) => a - b);
        const button = seats[uniformInt(r, n)]!;
        const play = (bettor: number | null) => {
          const h = newHand({ variant, smallBlind: 1, bigBlind: 2, ante: 0 }, {}, seats.map((seat) => ({ seat, stack: 500 })), button, seededRng(seed ^ 0x5bd1e995));
          if (!h.ok) throw new Error(h.error.code);
          return checkDown(h.state, bettor);
        };
        const base = winners(play(null));
        expect(base.length).toBeGreaterThan(0);
        for (const bettor of seats) expect(winners(play(bettor))).toEqual(base);
      }),
      { numRuns: 500, seed: 31 },
    );
  }, 300_000);

  it("fuzz: any input the rules don't allow is refused and leaves the state as it was; chips are conserved (2,000 hands)", () => {
    const actions = ["FOLD", "CHECK", "CALL", "BET", "RAISE", "ALL_IN"] as const;
    fc.assert(
      fc.property(seedArb, (seed) => {
        const r = seededRng(seed);
        const seats = [1, 3, 5, 7].slice(0, 2 + uniformInt(r, 3));
        const h = newHand({ variant, smallBlind: 1, bigBlind: 2, ante: 0 }, {}, seats.map((seat) => ({ seat, stack: 50 + uniformInt(r, 400) })), seats[0]!, seededRng(seed ^ 0x2545f491));
        if (!h.ok) throw new Error(h.error.code);
        let s = h.state;
        const total = chipTotal(s);
        for (let step = 0; step < 200 && s.status !== "POST_HAND" && s.status !== "CLOSED"; step++) {
          // A random input: any seat (including ones not at the table), any action, any amount, sometimes nonsense.
          const roll = uniformInt(r, 10);
          const seat = roll === 0 ? 2 + uniformInt(r, 8) : seats[uniformInt(r, seats.length)]!;
          const input: HandInput =
            s.status === "DISCARD" && roll > 2
              ? { type: "DISCARD", seat, card: (s.seats.find((x) => x.seat === seat)?.holeCards[uniformInt(r, 3)] ?? "Xx") as never }
              : s.status === "RUNOUT" && roll > 2
                ? { type: "RUNOUT_NEXT" }
                : s.status === "RIT_DECISION" && roll > 2
                  ? { type: "RIT_VOTE", seat, vote: uniformInt(r, 2) === 0 }
                  : { type: "ACTION", seat, action: actions[uniformInt(r, actions.length)]!, amount: uniformInt(r, 3) === 0 ? -5 + uniformInt(r, 1000) : uniformInt(r, 600) };
          const before = JSON.stringify(s);
          const res = apply(s, input);
          if (!res.ok) {
            expect(JSON.stringify(s)).toBe(before); // refused: nothing changed
            continue;
          }
          // Accepted: the input was legal for that seat at that moment.
          if (input.type === "ACTION") {
            expect(s.status).toBe("BETTING");
            expect(s.toAct).toBe(input.seat);
          }
          s = res.state;
          expect(chipTotal(s)).toBe(total);
          for (const x of s.seats) expect(x.stack).toBeGreaterThanOrEqual(0);
        }
      }),
      { numRuns: 2_000, seed: 32 },
    );
  }, 300_000);
});

describe("house rules in the variants the QA audit hadn't covered", () => {
  it("run it twice on Double Board Omaha: four portions per pot (two runs × two boards), adding up to the pot", () => {
    let checked = 0;
    for (let seed = 0; seed < 400 && checked < 20; seed++) {
      const h = newHand({ variant: "DBO", smallBlind: 1, bigBlind: 2, ante: 0 }, { ritAllowed: true }, [1, 2, 3].map((seat) => ({ seat, stack: 40 })), 1, seededRng(seed));
      if (!h.ok) continue;
      let s = h.state;
      // Everyone all in preflop (pot limit: raise to the maximum until all chips are in).
      for (let guard = 0; s.status === "BETTING" && guard < 30; guard++) {
        const la = legalActions(s, s.toAct!)!;
        const r = la.raise ? apply(s, { type: "ACTION", seat: s.toAct!, action: "RAISE", amount: la.raise.max }) : apply(s, { type: "ACTION", seat: s.toAct!, action: "CALL" });
        if (!r.ok) break;
        s = r.state;
      }
      if (s.status !== "RIT_DECISION") continue;
      for (const v of pendingInputs(s)) {
        const r = apply(s, { type: "RIT_VOTE", seat: v.seat, vote: true });
        if (r.ok) s = r.state;
      }
      for (let guard = 0; s.status === "RUNOUT" && guard < 20; guard++) {
        const r = apply(s, { type: "RUNOUT_NEXT" });
        if (!r.ok) throw new Error(r.error.code);
        s = r.state;
      }
      expect(s.result!.runs).toBe(2);
      for (const pot of s.result!.pots) {
        expect(pot.portions.map((q) => `${q.run}:${q.board}`).sort()).toEqual(["1:1", "1:2", "2:1", "2:2"]);
        expect(pot.portions.reduce((a, q) => a + q.amount, 0)).toBe(pot.amount);
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(5);
  });

  it("the 7-2 bounty in Pineapple: the 7-2 held after the discard collects from everyone else dealt in", () => {
    let collected = 0;
    for (let seed = 0; seed < 20_000 && collected < 3; seed++) {
      const h = newHand({ variant: "PIN", smallBlind: 1, bigBlind: 2, ante: 0 }, { bounty72: { amount: 5 } }, [1, 2, 3].map((seat) => ({ seat, stack: 100 })), 1, seededRng(seed));
      if (!h.ok) continue;
      // A seat with a 7 and a 2 among its three cards keeps them and discards the third; the others fold to it.
      const holder = h.state.seats.find((x) => x.holeCards.some((c) => c[0] === "7") && x.holeCards.some((c) => c[0] === "2"));
      if (!holder) continue;
      let s = h.state;
      for (let guard = 0; s.status !== "POST_HAND" && s.status !== "CLOSED" && guard < 40; guard++) {
        let r;
        if (s.status === "DISCARD") {
          const p = pendingInputs(s)[0]!;
          const seat = s.seats.find((x) => x.seat === p.seat)!;
          const keep = seat.seat === holder.seat ? seat.holeCards.find((c) => c[0] !== "7" && c[0] !== "2") ?? seat.holeCards[2]! : seat.holeCards[2]!;
          r = apply(s, { type: "DISCARD", seat: p.seat, card: keep });
        } else if (s.status === "BETTING") {
          const seat = s.toAct!;
          const la = legalActions(s, seat)!;
          // Everyone sees the flop (the discard comes after preflop betting); then the 7-2 bets and the others fold.
          if (s.street === "PREFLOP") r = apply(s, { type: "ACTION", seat, action: la.canCheck ? "CHECK" : "CALL" });
          else if (seat === holder.seat) r = la.canCheck && la.raise ? apply(s, { type: "ACTION", seat, action: "BET", amount: la.raise.min }) : apply(s, { type: "ACTION", seat, action: la.canCheck ? "CHECK" : "CALL" });
          else r = apply(s, { type: "ACTION", seat, action: la.canCheck ? "CHECK" : "FOLD" });
        } else if (s.status === "RUNOUT") r = apply(s, { type: "RUNOUT_NEXT" });
        else break;
        if (!r.ok) throw new Error(r.error.code);
        s = r.state;
      }
      // Won uncontested: the 7-2 qualifies once both kept cards are shown (§15.3, §15.5).
      const kept = s.seats.find((x) => x.seat === holder.seat)!.holeCards;
      expect(kept.map((c) => c[0]).sort()).toEqual(["2", "7"]);
      for (const card of kept) {
        const r = apply(s, { type: "SHOW_CARDS", seat: holder.seat, cards: [card] });
        if (!r.ok) throw new Error(r.error.code);
        s = r.state;
      }
      expect(s.bounty?.winner).toBe(holder.seat);
      expect(s.bounty!.payments.map((p) => p.seat).sort()).toEqual([1, 2, 3].filter((x) => x !== holder.seat));
      expect(s.bounty!.payments.every((p) => p.amount === 5)).toBe(true);
      collected++;
    }
    expect(collected).toBeGreaterThan(0);
  });
});
