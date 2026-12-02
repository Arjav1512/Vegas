// design.md §4.10 — presets clamped to legal bounds; All-in only as a preset; duplicates collapse.
import { describe, expect, it } from "vitest";
import { isSettled, legalActions, raisePresets, type LegalActions } from "../src/index";
import { act, start } from "./helpers";

const base: LegalActions = { seat: 1, canFold: true, canCheck: true, callAmount: 0, raise: null, allInTo: 100, potTotal: 20, currentBet: 0, streetContribution: 0, stack: 100, bigBlind: 2 };

describe("raisePresets", () => {
  it("is empty when raising is not allowed", () => {
    expect(raisePresets(base)).toEqual([]);
  });

  it("bets: fractions of the pot, ascending, with All-in last", () => {
    expect(raisePresets({ ...base, raise: { kind: "BET", min: 2, max: 100 } })).toEqual([
      { label: "Min", amount: 2 },
      { label: "½ Pot", amount: 10 },
      { label: "¾ Pot", amount: 15 },
      { label: "Pot", amount: 20 },
      { label: "All-in", amount: 100 },
    ]);
  });

  it("raises: pot-sized = current bet + (pot + call)", () => {
    // facing a bet of 10 into 10 (pot now 20), no chips in yet: pot raise = 10 + 20 + 10 = 40
    const legal = { ...base, canCheck: false, callAmount: 10, currentBet: 10, potTotal: 20, raise: { kind: "RAISE" as const, min: 20, max: 100 } };
    expect(raisePresets(legal).map((p) => [p.label, p.amount])).toEqual([
      ["Min", 20],
      ["½ Pot", 25],
      ["¾ Pot", 32],
      ["Pot", 40],
      ["All-in", 100],
    ]);
  });

  it("clamps to the stack and collapses duplicates into All-in", () => {
    const legal = { ...base, allInTo: 18, stack: 18, potTotal: 40, raise: { kind: "BET" as const, min: 2, max: 18 } };
    expect(raisePresets(legal)).toEqual([
      { label: "Min", amount: 2 },
      { label: "All-in", amount: 18 },
    ]);
  });

  it("labels a capped maximum that is not the whole stack as Max", () => {
    const legal = { ...base, allInTo: 500, stack: 500, raise: { kind: "BET" as const, min: 2, max: 20 } };
    expect(raisePresets(legal).at(-1)).toEqual({ label: "Max", amount: 20 });
  });

  it("works on a real hand", () => {
    let { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1 });
    // preflop 1/2: min raise 4 equals the ½-pot size (2 + (3 + 2) / 2 = 4), so they collapse into Min
    expect(raisePresets(legalActions(state, 1)!).map((p) => [p.label, p.amount])).toEqual([["Min", 4], ["¾ Pot", 5], ["Pot", 7], ["All-in", 100]]);
    expect(isSettled(state)).toBe(false);
    state = act(state, 1, "FOLD");
    state = act(state, 2, "FOLD");
    expect(isSettled(state)).toBe(true);
    expect(legalActions(state, 3)).toBeNull();
  });
});
