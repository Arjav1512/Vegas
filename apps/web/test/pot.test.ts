import type { TableView } from "@vegas/protocol";
import { describe, expect, it } from "vitest";
import { potTotal } from "../src/game/pot";
import { HAND_EXTRA } from "./fixtures";

type Hand = NonNullable<TableView["hand"]>;
const seat = (seatNo: number, streetContribution: number) => ({ seat: seatNo, stack: 100, streetContribution, folded: false, allIn: false, lastAction: null, cardCount: 2, cards: null, shown: false, mucked: false, shownCards: [], hasDiscarded: false, discarded: null });
const base: Hand = { variant: "NLHE", street: "PREFLOP", status: "BETTING", button: 1, sbSeat: 1, bbSeat: 2, boards: [[]], currentBet: 2, potTotal: 3, pots: [], toAct: 1, seats: [seat(1, 1), seat(2, 2)], result: null, ...HAND_EXTRA };

describe("pot total", () => {
  it("adds this street's bets to what is collected", () => {
    expect(potTotal(base)).toBe(3);
    expect(potTotal({ ...base, pots: [{ amount: 10, eligible: [1, 2] }] })).toBe(13);
    expect(potTotal(null)).toBe(0);
  });
  it("after a fold, the result's pots already include the bets in front of seats (no double count)", () => {
    const settled: Hand = { ...base, status: "POST_HAND", pots: [{ amount: 3, eligible: [2] }], result: { endedBy: "FOLD", pots: [], reveals: [], mucks: [], runs: 1, jackpotDrop: 0 } };
    expect(potTotal(settled)).toBe(3);
  });
});
