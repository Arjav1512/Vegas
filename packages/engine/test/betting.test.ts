// game-rules.md §8, §19.3 — no-limit bounds, raise-to semantics, incomplete raises, reopening, errors, timeout.
import { describe, expect, it } from "vitest";
import { apply, legalActions, type HandInput, type HandState } from "../src/index";
import { act, actEvents, deepFreeze, seatOf, start } from "./helpers";

function toFlop(): HandState {
  let { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1 });
  state = act(state, 1, "CALL");
  state = act(state, 2, "CALL");
  state = act(state, 3, "CHECK");
  expect(state.street).toBe("FLOP");
  return state; // pot 6, seat 2 to act
}

function expectError(state: HandState, input: HandInput, code: string) {
  deepFreeze(state);
  const before = JSON.stringify(state);
  const r = apply(state, input);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error.code).toBe(code);
  expect(JSON.stringify(state)).toBe(before);
}

describe("no-limit bounds", () => {
  it("min bet is the big blind; max is the stack", () => {
    const state = toFlop();
    expect(legalActions(state, 2)!.raise).toEqual({ kind: "BET", min: 2, max: 98 });
    expectError(state, { type: "ACTION", seat: 2, action: "BET", amount: 1 }, "BAD_AMOUNT");
    expectError(state, { type: "ACTION", seat: 2, action: "BET", amount: 99 }, "BAD_AMOUNT");
  });

  it("raise-to semantics: min raise = current bet + last full raise size", () => {
    let state = toFlop();
    state = act(state, 2, "BET", 10);
    expect(legalActions(state, 3)!.raise).toEqual({ kind: "RAISE", min: 20, max: 98 });
    expectError(state, { type: "ACTION", seat: 3, action: "RAISE", amount: 15 }, "BAD_AMOUNT");
    state = act(state, 3, "RAISE", 25);
    expect(seatOf(state, 3)).toMatchObject({ streetContribution: 25, stack: 73 });
    expect(legalActions(state, 1)!.raise).toEqual({ kind: "RAISE", min: 40, max: 98 });
    expect(legalActions(state, 1)!.callAmount).toBe(25);
  });

  it("allows an all-in below the minimum only as all-in", () => {
    let { state } = start({ stacks: { 1: 100, 2: 100, 3: 15 }, button: 1 });
    state = act(state, 1, "RAISE", 10);
    // seat 2 folds; seat 3 (BB, 13 behind) can go all-in to 15, below the min raise of 18
    state = act(state, 2, "FOLD");
    expect(legalActions(state, 3)!.raise).toEqual({ kind: "RAISE", min: 15, max: 15 });
    state = act(state, 3, "ALL_IN");
    expect(seatOf(state, 3).allIn).toBe(true);
  });
});

describe("incomplete raises and re-opening (§8.6–8.7)", () => {
  const five = { 1: 100, 2: 100, 3: 100, 4: 100, 5: 8 };

  it("worked example: an incomplete all-in does not reopen betting for the original raiser", () => {
    let { state } = start({ stacks: five, button: 1 }); // SB 2, BB 3, UTG 4, CO 5
    state = act(state, 4, "RAISE", 6);
    state = act(state, 5, "ALL_IN"); // to 8: +2, incomplete
    expect(state.currentBet).toBe(8);
    expect(state.lastFullRaiseSize).toBe(4);
    expect(legalActions(state, 1)!.raise).toMatchObject({ min: 12 });
    state = act(state, 1, "CALL");
    state = act(state, 2, "FOLD");
    state = act(state, 3, "FOLD");
    const utg = legalActions(state, 4)!;
    expect(utg.raise).toBeNull();
    expect(utg.callAmount).toBe(2);
  });

  it("cumulative incomplete raises totalling a full raise do reopen", () => {
    let { state } = start({ stacks: { 1: 10, 2: 100, 3: 100, 4: 100, 5: 8 }, button: 1 });
    state = act(state, 4, "RAISE", 6);
    state = act(state, 5, "ALL_IN"); // 8
    state = act(state, 1, "ALL_IN"); // 10: cumulative +4 since UTG acted
    state = act(state, 2, "FOLD");
    state = act(state, 3, "CALL");
    expect(legalActions(state, 4)!.raise).toMatchObject({ kind: "RAISE", min: 14 });
  });

  it("ALL_IN when only a call is allowed but the stack covers more is illegal", () => {
    let { state } = start({ stacks: five, button: 1 });
    state = act(state, 4, "RAISE", 6);
    state = act(state, 5, "ALL_IN");
    state = act(state, 1, "CALL");
    state = act(state, 2, "FOLD");
    state = act(state, 3, "FOLD");
    expectError(state, { type: "ACTION", seat: 4, action: "ALL_IN" }, "ILLEGAL_ACTION");
  });

  it("no raise is offered when every other player is all-in", () => {
    let { state } = start({ stacks: { 1: 50, 2: 200 }, button: 1 });
    state = act(state, 1, "ALL_IN");
    const legal = legalActions(state, 2)!;
    expect(legal.raise).toBeNull();
    expect(legal.callAmount).toBe(48);
  });

  it("ALL_IN facing a bigger bet is a call", () => {
    let { state } = start({ stacks: { 1: 200, 2: 30 }, button: 1 });
    state = act(state, 1, "RAISE", 100);
    const r = actEvents(state, 2, "ALL_IN");
    expect(r.events.find((e) => e.type === "ACTION_TAKEN")!.payload).toMatchObject({ action: "CALL", allIn: true });
  });
});

describe("illegal inputs return a RuleError and leave state unchanged", () => {
  it("covers every error code", () => {
    const pre = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1 }).state;
    expectError(pre, { type: "ACTION", seat: 2, action: "CALL" }, "NOT_YOUR_TURN");
    expectError(pre, { type: "ACTION", seat: 7, action: "CALL" }, "UNKNOWN_SEAT");
    expectError(pre, { type: "ACTION", seat: 1, action: "CHECK" }, "ILLEGAL_ACTION");
    expectError(pre, { type: "ACTION", seat: 1, action: "BET", amount: 4 }, "ILLEGAL_ACTION");
    expectError(pre, { type: "ACTION", seat: 1, action: "RAISE" }, "BAD_AMOUNT");
    expectError(pre, { type: "ACTION", seat: 1, action: "RAISE", amount: 4.5 }, "BAD_AMOUNT");
    expectError(pre, { type: "ACTION", seat: 1, action: "RAISE", amount: -4 }, "BAD_AMOUNT");
    expectError(pre, { type: "DISCARD", seat: 1, card: "2c" }, "NOT_OFFERED");
    expectError(pre, { type: "CLOSE_HAND" }, "HAND_IN_PROGRESS");

    const flop = toFlop();
    expectError(flop, { type: "ACTION", seat: 2, action: "CALL" }, "ILLEGAL_ACTION");
    expectError(flop, { type: "ACTION", seat: 2, action: "RAISE", amount: 10 }, "ILLEGAL_ACTION");

    let done = start({ stacks: { 1: 100, 2: 100 }, button: 1 }).state;
    done = act(done, 1, "FOLD");
    expectError(done, { type: "ACTION", seat: 2, action: "CHECK" }, "HAND_COMPLETE");
  });

  it("rejects malformed inputs", () => {
    const pre = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1 }).state;
    expectError(pre, { type: "ACTION", seat: 1, action: "JUMP" } as unknown as HandInput, "ILLEGAL_ACTION");
    expectError(pre, { type: "WHATEVER" } as unknown as HandInput, "ILLEGAL_ACTION");
  });
});

describe("TIMEOUT (§8.3)", () => {
  it("becomes a check when checking is legal", () => {
    let state = toFlop();
    const r = apply(state, { type: "TIMEOUT", seat: 2 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    state = r.state;
    expect(r.events.find((e) => e.type === "ACTION_TAKEN")!.payload).toMatchObject({ seat: 2, action: "CHECK", timeout: true });
    expect(seatOf(state, 2).folded).toBe(false);
  });

  it("becomes a fold when facing a bet", () => {
    const { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1 });
    const r = apply(state, { type: "TIMEOUT", seat: 1 });
    expect(r.ok && seatOf(r.state, 1).folded).toBe(true);
  });

  it("is rejected for a seat that is not acting", () => {
    const { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1 });
    expectError(state, { type: "TIMEOUT", seat: 2 }, "NOT_YOUR_TURN");
  });
});
