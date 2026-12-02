// security.md §3, game-rules.md §19.6 — viewFor is the only producer of client state and never leaks.
import { describe, expect, it } from "vitest";
import { viewFor, type HandState } from "../src/index";
import { stackedRng } from "../test-support/decks";
import { act, start } from "./helpers";

const holes = { 1: ["2c", "7d"], 2: ["3c", "8d"], 3: ["Ah", "Ad"] } as const;
const board = [["Kc", "Qd", "9h", "5s", "4c"]] as const;

function riverBetHand(): HandState[] {
  const rng = stackedRng({ seats: [1, 2, 3], button: 3, holes, boards: board, burns: ["Th", "Tc", "Ts"] });
  const states: HandState[] = [];
  let { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 3, rng });
  states.push(state);
  const step = (seat: number, a: "CALL" | "CHECK" | "BET" | "FOLD", amt?: number) => {
    state = act(state, seat, a, amt);
    states.push(state);
  };
  step(3, "CALL");
  step(1, "CALL");
  step(2, "CHECK");
  for (let i = 0; i < 3; i++) {
    step(1, "CHECK");
    step(2, "CHECK");
    if (i < 2) step(3, "CHECK");
  }
  step(3, "BET", 10);
  step(1, "CALL");
  step(2, "CALL"); // seat 3 shows aces; seats 1 and 2 muck
  return states;
}

describe("viewFor redaction", () => {
  const states = riverBetHand();
  const final = states.at(-1)!;

  it("a seat sees its own hole cards and only a count for others", () => {
    const v = viewFor(states[0]!, 1);
    expect(v.seats.find((s) => s.seat === 1)!.cards).toEqual(["2c", "7d"]);
    for (const s of v.seats.filter((x) => x.seat !== 1)) {
      expect(s.cards).toBeNull();
      expect(s.cardCount).toBe(2);
    }
  });

  it("a viewer without a seat sees no hole cards at all", () => {
    for (const st of states) {
      for (const s of viewFor(st, null).seats) {
        if (s.shown) expect(s.cards).toHaveLength(2);
        else expect(s.cards).toBeNull();
      }
    }
    expect(viewFor(states[0]!, null).seats.every((s) => s.cards === null)).toBe(true);
  });

  it("never contains the deck, burn cards or undealt cards in any state, for any viewer", () => {
    for (const st of states) {
      const dealtBoard = new Set(st.boards.flat());
      const hidden = st.deck.filter((c) => !dealtBoard.has(c) && !st.seats.some((s) => s.holeCards.includes(c)));
      for (const viewer of [1, 2, 3, null]) {
        const v = viewFor(st, viewer);
        expect(Object.keys(v)).not.toContain("deck");
        const json = JSON.stringify(v);
        for (const c of hidden) expect(json).not.toContain(`"${c}"`);
      }
    }
  });

  it("after showdown, shown cards are public and mucked cards stay hidden from everyone else", () => {
    for (const viewer of [1, 2, 3, null]) {
      const v = viewFor(final, viewer);
      expect(v.seats.find((s) => s.seat === 3)!.cards).toEqual(["Ah", "Ad"]);
      for (const mucked of [1, 2] as const) {
        const s = v.seats.find((x) => x.seat === mucked)!;
        expect(s.mucked).toBe(true);
        expect(s.cards).toEqual(viewer === mucked ? [...holes[mucked]] : null);
      }
    }
    const json = JSON.stringify(viewFor(final, 3));
    for (const c of [...holes[1], ...holes[2]]) expect(json).not.toContain(`"${c}"`);
  });

  it("a folded hand stays hidden after the hand", () => {
    let { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1 });
    const folded = state.seats.find((s) => s.seat === 1)!.holeCards;
    state = act(state, 1, "FOLD");
    state = act(state, 2, "FOLD");
    for (const viewer of [2, 3, null]) {
      const json = JSON.stringify(viewFor(state, viewer));
      for (const c of folded) expect(json).not.toContain(`"${c}"`);
    }
  });

  it("exposes public table facts: board, pots, bets, button, whose turn", () => {
    const v = viewFor(states[1]!, 2);
    expect(v).toMatchObject({ button: 3, sbSeat: 1, bbSeat: 2, street: "PREFLOP", status: "BETTING", toAct: 1, currentBet: 2 });
    expect(v.seats.find((s) => s.seat === 3)).toMatchObject({ streetContribution: 2, lastAction: "CALL" });
    const r = viewFor(final, 1);
    expect(r.boards).toEqual([["Kc", "Qd", "9h", "5s", "4c"]]);
    expect(r.result!.pots[0]!.portions[0]!.winners).toEqual([3]);
    expect(r.result!.reveals.map((x) => x.seat)).toEqual([3]);
  });
});
