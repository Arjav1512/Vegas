// game-rules.md §5, §6, §19.2 — blinds, antes, extra BB posts, heads-up, BB option.
import { describe, expect, it } from "vitest";
import { legalActions, newHand } from "../src/index";
import { seededRng } from "../test-support/seeded-rng";
import { act, CFG, seatOf, start } from "./helpers";

describe("forced bets", () => {
  it("posts SB then BB left of the button; first to act is left of the BB", () => {
    const { state, events } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1 });
    expect([state.sbSeat, state.bbSeat]).toEqual([2, 3]);
    const posts = events.filter((e) => e.type === "FORCED_BET_POSTED").map((e) => e.payload);
    expect(posts).toEqual([
      { seat: 2, kind: "SB", amount: 1, allIn: false },
      { seat: 3, kind: "BB", amount: 2, allIn: false },
    ]);
    expect(state.toAct).toBe(1);
    expect(state.currentBet).toBe(2);
  });

  it("heads-up: the button posts the SB and acts first preflop, last postflop", () => {
    let { state } = start({ stacks: { 1: 100, 2: 100 }, button: 2 });
    expect([state.sbSeat, state.bbSeat, state.toAct]).toEqual([2, 1, 2]);
    state = act(state, 2, "CALL");
    state = act(state, 1, "CHECK");
    expect(state.street).toBe("FLOP");
    expect(state.toAct).toBe(1);
  });

  it("short-stacked SB posts all it has and is all-in", () => {
    const { state } = start({ stacks: { 1: 100, 2: 3, 3: 100 }, button: 1, config: { smallBlind: 5, bigBlind: 10 } });
    expect(seatOf(state, 2)).toMatchObject({ stack: 0, streetContribution: 3, allIn: true });
  });

  it("short-stacked BB is all-in, but others must still call the full big blind", () => {
    const { state } = start({ stacks: { 1: 100, 2: 100, 3: 4 }, button: 1, config: { smallBlind: 5, bigBlind: 10 } });
    expect(seatOf(state, 3)).toMatchObject({ stack: 0, streetContribution: 4, allIn: true });
    expect(state.currentBet).toBe(10);
    expect(legalActions(state, 1)!.callAmount).toBe(10);
  });

  it("antes are dead: in the pot and in total contribution, not in the street contribution", () => {
    const { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1, config: { ante: 1 } });
    expect(seatOf(state, 1)).toMatchObject({ stack: 99, streetContribution: 0, totalContribution: 1 });
    expect(seatOf(state, 2)).toMatchObject({ stack: 98, streetContribution: 1, totalContribution: 2 });
    expect(seatOf(state, 3)).toMatchObject({ stack: 97, streetContribution: 2, totalContribution: 3 });
    expect(legalActions(state, 1)!.potTotal).toBe(6);
  });

  it("an extra big blind post is live and gives that seat the option", () => {
    const started = start({ stacks: { 1: 100, 2: 100, 3: 100, 4: 100 }, button: 1, modifiers: { extraBlindPosts: [4] } });
    const events = started.events;
    let state = started.state;
    expect(events.filter((e) => e.type === "FORCED_BET_POSTED").map((e) => (e.payload as { kind: string }).kind)).toEqual(["SB", "BB", "EXTRA_BB"]);
    expect(state.toAct).toBe(4);
    const legal = legalActions(state, 4)!;
    expect(legal.canCheck).toBe(true);
    expect(legal.raise).toMatchObject({ kind: "RAISE", min: 4 });
    state = act(state, 4, "CHECK");
    expect(state.toAct).toBe(1);
  });

  it("rejects extra blind posts for unknown or blind seats", () => {
    const seats = [1, 2, 3].map((seat) => ({ seat, stack: 100 }));
    for (const extra of [[9], [2], [3]]) {
      const r = newHand(CFG, { extraBlindPosts: extra }, seats, 1, seededRng(1));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("BAD_MODIFIER");
    }
  });
});

describe("BB option (§6)", () => {
  it("in a limped pot the BB may check to end the round", () => {
    let { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1 });
    state = act(state, 1, "CALL");
    state = act(state, 2, "CALL");
    expect(state.toAct).toBe(3);
    const legal = legalActions(state, 3)!;
    expect(legal.canCheck).toBe(true);
    expect(legal.raise).toMatchObject({ kind: "RAISE", min: 4, max: 100 });
    state = act(state, 3, "CHECK");
    expect(state.street).toBe("FLOP");
  });

  it("…or raise, sending action back around", () => {
    let { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1 });
    state = act(state, 1, "CALL");
    state = act(state, 2, "CALL");
    state = act(state, 3, "RAISE", 6);
    expect(state.street).toBe("PREFLOP");
    expect(state.toAct).toBe(1);
  });
});

describe("newHand validation", () => {
  const seats = [{ seat: 1, stack: 100 }, { seat: 2, stack: 100 }];
  const bad: Array<[string, Parameters<typeof newHand>]> = [
    ["NOT_ENOUGH_PLAYERS", [CFG, {}, [{ seat: 1, stack: 100 }], 1, seededRng(1)]],
    ["BAD_BUTTON", [CFG, {}, seats, 5, seededRng(1)]],
    ["BAD_SEATS", [CFG, {}, [{ seat: 1, stack: 100 }, { seat: 1, stack: 100 }], 1, seededRng(1)]],
    ["BAD_SEATS", [CFG, {}, [{ seat: 1, stack: 0 }, { seat: 2, stack: 100 }], 1, seededRng(1)]],
    ["BAD_CONFIG", [{ ...CFG, bigBlind: 0 }, {}, seats, 1, seededRng(1)]],
    ["BAD_CONFIG", [{ ...CFG, smallBlind: 3, bigBlind: 2 }, {}, seats, 1, seededRng(1)]],
    ["BAD_CONFIG", [{ ...CFG, ante: -1 }, {}, seats, 1, seededRng(1)]],
    ["BAD_MODIFIER", [CFG, { bombPot: { amount: 0 } }, seats, 1, seededRng(1)]],
    ["BAD_MODIFIER", [CFG, { bounty72: { amount: 2.5 } }, seats, 1, seededRng(1)]],
    ["BAD_MODIFIER", [CFG, { ritAllowed: "yes" as unknown as boolean }, seats, 1, seededRng(1)]],
    ["BAD_MODIFIER", [CFG, { bombPot: { amount: 10 }, extraBlindPosts: [3] }, [...seats, { seat: 3, stack: 100 }], 1, seededRng(1)]],
    ["BAD_MODIFIER", [CFG, { boards: 0 }, seats, 1, seededRng(1)]],
  ];
  for (const [code, args] of bad) {
    it(`rejects with ${code}`, () => {
      const r = newHand(...args);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe(code);
    });
  }
});
