// game-rules.md §5.2–5.3, §7, §10.1, §11.1, §15.6, §19.2, §19.4 — action order, streets, runout, walk, button, post-hand.
import { describe, expect, it } from "vitest";
import { apply, nextButton, pendingInputs, type DomainEvent } from "../src/index";
import { stackedRng } from "../test-support/decks";
import { act, actEvents, seatOf, stacks, start } from "./helpers";

describe("action order", () => {
  it("3-handed: preflop starts left of the BB; postflop starts left of the button", () => {
    let { state } = start({ stacks: { 2: 100, 5: 100, 8: 100 }, button: 5 }); // SB 8, BB 2
    expect(state.toAct).toBe(5);
    state = act(state, 5, "CALL");
    expect(state.toAct).toBe(8);
    state = act(state, 8, "CALL");
    expect(state.toAct).toBe(2);
    state = act(state, 2, "CHECK");
    expect([state.street, state.toAct]).toEqual(["FLOP", 8]);
    state = act(state, 8, "CHECK");
    expect(state.toAct).toBe(2);
    expect(pendingInputs(state)).toEqual([{ seat: 2, kind: "ACTION" }]);
  });

  it("skips folded and all-in seats", () => {
    let { state } = start({ stacks: { 1: 100, 2: 100, 3: 100, 4: 20 }, button: 1 }); // SB 2, BB 3, UTG 4
    state = act(state, 4, "ALL_IN");
    state = act(state, 1, "FOLD");
    state = act(state, 2, "CALL");
    state = act(state, 3, "CALL");
    expect(state.street).toBe("FLOP");
    expect(state.toAct).toBe(2);
    state = act(state, 2, "CHECK");
    expect(state.toAct).toBe(3);
  });
});

describe("nextButton (§5.2)", () => {
  it("moves to the next dealt-in seat clockwise, wrapping", () => {
    expect(nextButton([1, 3, 5], 3)).toBe(5);
    expect(nextButton([1, 3, 5], 5)).toBe(1);
    expect(nextButton([1, 3, 5], 4)).toBe(5);
    expect(nextButton([1, 3, 5], null)).toBe(1);
    expect(() => nextButton([], 1)).toThrow(RangeError);
  });

  it("3-handed → heads-up: heads-up blinds and order apply on the next hand", () => {
    const button = nextButton([1, 2], 1); // seat 3 busted
    const { state } = start({ stacks: { 1: 150, 2: 150 }, button });
    expect([state.button, state.sbSeat, state.bbSeat, state.toAct]).toEqual([2, 2, 1, 2]);
  });
});

describe("streets", () => {
  it("deals flop, turn and river with STREET_DEALT events", () => {
    const rng = stackedRng({ seats: [1, 2], button: 1, boards: [["Qs", "Jd", "4c", "8h", "2s"]] });
    let { state } = start({ stacks: { 1: 100, 2: 100 }, button: 1, rng });
    const dealt: DomainEvent[] = [];
    const step = (seat: number, a: "CALL" | "CHECK") => {
      const r = actEvents(state, seat, a);
      state = r.state;
      dealt.push(...r.events.filter((e) => e.type === "STREET_DEALT"));
    };
    step(1, "CALL");
    step(2, "CHECK");
    step(2, "CHECK");
    step(1, "CHECK");
    step(2, "CHECK");
    step(1, "CHECK");
    expect(dealt.map((e) => e.payload)).toEqual([
      { run: 1, board: 1, street: "FLOP", cards: ["Qs", "Jd", "4c"] },
      { run: 1, board: 1, street: "TURN", cards: ["8h"] },
      { run: 1, board: 1, street: "RIVER", cards: ["2s"] },
    ]);
    expect(state.street).toBe("RIVER");
    step(2, "CHECK");
    step(1, "CHECK");
    expect(state.status).toBe("POST_HAND");
  });
});

describe("runout after all-in (§10.1)", () => {
  for (const street of ["PREFLOP", "FLOP", "TURN"] as const) {
    it(`all-in on the ${street.toLowerCase()} deals the rest with no betting and reveals both hands`, () => {
      let { state } = start({ stacks: { 1: 100, 2: 100 }, button: 1 });
      state = act(state, 1, "CALL");
      state = act(state, 2, "CHECK");
      if (street !== "PREFLOP") {
        // advance to the requested street by checking
        while (state.street !== street) {
          state = act(state, state.toAct!, "CHECK");
        }
      }
      const shover = state.toAct!;
      state = act(state, shover, "ALL_IN");
      const r = actEvents(state, state.toAct!, "CALL");
      state = r.state;
      expect(state.status).toBe("POST_HAND");
      expect(state.boards[0]).toHaveLength(5);
      expect(r.events.filter((e) => e.type === "SHOWDOWN_REVEAL")).toHaveLength(2);
      expect(r.events.some((e) => e.type === "SHOWDOWN_MUCK")).toBe(false);
    });
  }
});

describe("hand ends when everyone folds (§11.1)", () => {
  it("walk: everyone folds to the BB; uncalled part returned; no board, no reveal", () => {
    let { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1 });
    state = act(state, 1, "FOLD");
    const r = actEvents(state, 2, "FOLD");
    state = r.state;
    expect(state.status).toBe("POST_HAND");
    expect(state.boards[0]).toEqual([]);
    expect(r.events.map((e) => e.type)).toEqual(["ACTION_TAKEN", "UNCALLED_RETURNED", "POT_AWARDED", "HAND_SETTLED"]);
    expect(r.events[1]!.payload).toEqual({ seat: 3, amount: 1 });
    expect(stacks(state)).toEqual({ 1: 100, 2: 99, 3: 101 });
    expect(state.result!.endedBy).toBe("FOLD");
  });
});

describe("post-hand window and CLOSE_HAND (§15.6)", () => {
  it("POST_HAND → CLOSED with final stacks; no further inputs accepted", () => {
    let { state } = start({ stacks: { 1: 100, 2: 100 }, button: 1 });
    state = act(state, 1, "FOLD");
    expect(pendingInputs(state)).toEqual([]);
    const r = apply(state, { type: "CLOSE_HAND" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.status).toBe("CLOSED");
    expect(r.events).toEqual([{ type: "HAND_CLOSED", visibility: "PUBLIC", payload: { stacks: [{ seat: 1, stack: 99 }, { seat: 2, stack: 101 }] } }]);
    const again = apply(r.state, { type: "CLOSE_HAND" });
    expect(!again.ok && again.error.code).toBe("HAND_COMPLETE");
    expect(seatOf(r.state, 2).stack).toBe(101);
  });
});
