// game-rules.md §11–12, §19.4 — side pots, uncalled bets, split pots, odd chips, showdown order and mucking.
import { describe, expect, it } from "vitest";
import { buildPots, splitAmount } from "../src/index";
import { stackedRng } from "../test-support/decks";
import { act, actEvents, chipTotal, stacks, start } from "./helpers";

describe("buildPots (§12.1)", () => {
  it("matches the worked example: 50 / 120 / 200 / 200", () => {
    const pots = buildPots([
      { seat: 1, contribution: 50, folded: false, allIn: true },
      { seat: 2, contribution: 120, folded: false, allIn: true },
      { seat: 3, contribution: 200, folded: false, allIn: false },
      { seat: 4, contribution: 200, folded: false, allIn: false },
    ]);
    expect(pots).toEqual([
      { amount: 200, eligible: [1, 2, 3, 4] },
      { amount: 210, eligible: [2, 3, 4] },
      { amount: 160, eligible: [3, 4] },
    ]);
  });

  it("keeps a folded contributor's chips but never makes it eligible", () => {
    const pots = buildPots([
      { seat: 1, contribution: 50, folded: false, allIn: true },
      { seat: 2, contribution: 30, folded: true, allIn: false },
      { seat: 3, contribution: 100, folded: false, allIn: false },
      { seat: 4, contribution: 100, folded: false, allIn: false },
    ]);
    expect(pots).toEqual([
      { amount: 180, eligible: [1, 3, 4] },
      { amount: 100, eligible: [3, 4] },
    ]);
  });

  it("folds chips above every live seat into the last pot (mid-street, before uncalled bets return)", () => {
    expect(
      buildPots([
        { seat: 1, contribution: 50, folded: false, allIn: true },
        { seat: 2, contribution: 100, folded: true, allIn: false },
      ]),
    ).toEqual([{ amount: 150, eligible: [1] }]);
  });

  it("returns no pots when nothing was contributed", () => {
    expect(buildPots([{ seat: 1, contribution: 0, folded: false, allIn: false }])).toEqual([]);
  });
});

describe("splitAmount (portions, odd chips first)", () => {
  it("gives remainder chips to the earliest shares", () => {
    expect(splitAmount(7, 2)).toEqual([4, 3]);
    expect(splitAmount(10, 3)).toEqual([4, 3, 3]);
    expect(splitAmount(6, 1)).toEqual([6]);
  });
});

describe("side pots end to end", () => {
  it("three all-ins at different levels: each pot goes to the best eligible hand", () => {
    const rng = stackedRng({
      seats: [1, 2, 3, 4],
      button: 4,
      holes: { 1: ["Ah", "Ad"], 2: ["Kh", "Kd"], 3: ["Qh", "Qd"], 4: ["Jh", "Jc"] },
      boards: [["2c", "7s", "9d", "3h", "4s"]],
    });
    let { state } = start({ stacks: { 1: 50, 2: 120, 3: 200, 4: 200 }, button: 4, rng });
    const total = chipTotal(state);
    state = act(state, 3, "ALL_IN");
    state = act(state, 4, "CALL");
    state = act(state, 1, "ALL_IN");
    state = act(state, 2, "ALL_IN");
    expect(state.status).toBe("POST_HAND");
    expect(state.result!.pots.map((p) => [p.amount, p.eligible, p.portions[0]!.winners])).toEqual([
      [200, [1, 2, 3, 4], [1]],
      [210, [2, 3, 4], [2]],
      [160, [3, 4], [3]],
    ]);
    expect(stacks(state)).toEqual({ 1: 200, 2: 210, 3: 160, 4: 0 });
    expect(chipTotal(state)).toBe(total);
  });
});

describe("uncalled bet (§11.2)", () => {
  it("returns the unmatched part before pots are built", () => {
    let { state } = start({ stacks: { 1: 300, 2: 50 }, button: 1 });
    state = act(state, 1, "RAISE", 100);
    const r = actEvents(state, 2, "ALL_IN");
    expect(r.events.find((e) => e.type === "UNCALLED_RETURNED")!.payload).toEqual({ seat: 1, amount: 50 });
    expect(r.state.result!.pots.map((p) => p.amount)).toEqual([100]);
    expect(chipTotal(r.state)).toBe(350);
  });
});

describe("split pots and odd chips (§12.3)", () => {
  it("board plays: tied hands split; the odd chip goes to the first tied winner clockwise from the button", () => {
    const rng = stackedRng({ seats: [1, 2, 3], button: 3, boards: [["As", "Ks", "Qs", "Js", "Ts"]] });
    let { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 3, config: { ante: 1 }, rng });
    state = act(state, 3, "FOLD");
    state = act(state, 1, "CALL");
    state = act(state, 2, "CHECK");
    for (let i = 0; i < 3; i++) {
      state = act(state, 1, "CHECK");
      state = act(state, 2, "CHECK");
    }
    // pot 7 = 3 antes + 2 + 2; seats 1 and 2 tie on the board
    expect(state.result!.pots[0]!.portions[0]).toMatchObject({ amount: 7, winners: [1, 2], shares: [{ seat: 1, amount: 4 }, { seat: 2, amount: 3 }] });
    expect(stacks(state)).toEqual({ 1: 101, 2: 100, 3: 99 });
  });
});

describe("showdown order and mucking (§11.3)", () => {
  const holes = { 1: ["2c", "7d"], 2: ["3c", "8d"], 3: ["Ah", "Ad"] } as const;
  const board = [["Kc", "Qd", "9h", "5s", "4c"]] as const;

  it("the river aggressor shows first; seats that cannot win muck", () => {
    const rng = stackedRng({ seats: [1, 2, 3], button: 3, holes, boards: board });
    let { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 3, rng }); // SB 1, BB 2, UTG 3
    state = act(state, 3, "CALL");
    state = act(state, 1, "CALL");
    state = act(state, 2, "CHECK");
    for (let i = 0; i < 2; i++) for (const s of [1, 2, 3]) state = act(state, s, "CHECK");
    state = act(state, 1, "CHECK");
    state = act(state, 2, "CHECK");
    state = act(state, 3, "BET", 10);
    state = act(state, 1, "CALL");
    const r = actEvents(state, 2, "CALL");
    const sd = r.events.filter((e) => e.type === "SHOWDOWN_REVEAL" || e.type === "SHOWDOWN_MUCK").map((e) => [e.type, (e.payload as { seat: number }).seat]);
    expect(sd).toEqual([
      ["SHOWDOWN_REVEAL", 3],
      ["SHOWDOWN_MUCK", 1],
      ["SHOWDOWN_MUCK", 2],
    ]);
  });

  it("with no bet on the river, the first seat left of the button shows first", () => {
    const rng = stackedRng({ seats: [1, 2, 3], button: 3, holes, boards: board });
    let { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 3, rng });
    state = act(state, 3, "CALL");
    state = act(state, 1, "CALL");
    state = act(state, 2, "CHECK");
    for (let i = 0; i < 2; i++) for (const s of [1, 2, 3]) state = act(state, s, "CHECK");
    state = act(state, 1, "CHECK");
    state = act(state, 2, "CHECK");
    const r = actEvents(state, 3, "CHECK");
    const sd = r.events.filter((e) => e.type.startsWith("SHOWDOWN")).map((e) => [e.type, (e.payload as { seat: number }).seat]);
    // seat 1 shows (first), seat 2 beats seat 1 (8-high vs 7-high) so it shows, seat 3 wins and shows
    expect(sd).toEqual([
      ["SHOWDOWN_REVEAL", 1],
      ["SHOWDOWN_REVEAL", 2],
      ["SHOWDOWN_REVEAL", 3],
    ]);
    const winner = r.state.result!.reveals.find((x) => x.seat === 3)!;
    expect(winner.handNames).toEqual(["Pair of aces"]);
    // The best five cards of the winning hand are exposed for the highlight: the aces plus the top three board cards.
    expect([...winner.bestCards[0]!].sort()).toEqual(["Ad", "Ah", "Kc", "Qd", "9h"].sort());
  });
});
