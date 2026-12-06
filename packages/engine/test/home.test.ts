// game-rules.md §19.10 (home-game rules) and §19.11 (jackpot and high hand).
import { describe, expect, it } from "vitest";
import {
  apply,
  BAD_BEAT_QUALIFIERS,
  badBeatShares,
  dealLayout,
  highHandCandidate,
  proRata,
  qualifiesBadBeat,
  rabbitCards,
  viewFor,
  type Card,
  type HandInput,
  type HandModifiers,
  type HandState,
} from "../src/index";
import { rngForDeck, stackedDeck, stackedRng, type StackSpec } from "../test-support/decks";
import { act, actEvents, chipTotal, runOut, seatOf, stacks, start } from "./helpers";

function input(state: HandState, i: HandInput): { state: HandState; events: { type: string; payload: Record<string, unknown> }[] } {
  const r = apply(state, i);
  if (!r.ok) throw new Error(`${i.type} failed: ${r.error.code} ${r.error.message}`);
  const done = runOut(r.state, [...r.events]);
  return { state: done.state, events: done.events as { type: string; payload: Record<string, unknown> }[] };
}

function err(state: HandState, i: HandInput): string {
  const r = apply(state, i);
  if (r.ok) throw new Error(`${i.type} unexpectedly succeeded`);
  return r.error.code;
}

/** A stacked deck plus specific cards right after the first complete run (for the second run of run it twice). */
function deckWithTail(spec: StackSpec, tail: readonly Card[]) {
  const order = stackedDeck(spec);
  const total = dealLayout(spec.holeCards ?? 2, spec.seats.length, spec.boardsCount ?? 1).total;
  tail.forEach((c, k) => {
    const i = order.indexOf(c);
    const j = total + k;
    [order[i], order[j]] = [order[j]!, order[i]!];
  });
  return rngForDeck(order);
}

/** Total chips: stacks + chips committed and not awarded + chips that went to the jackpot. */
const conserved = (s: HandState) => chipTotal(s) + (s.result?.jackpotDrop?.amount ?? 0);

describe("run it twice (§10.2, §15.1, RQ-18, RQ-45)", () => {
  // Heads-up, button 1 (SB) shoves preflop, seat 2 calls.
  const allInPreflop = (modifiers: HandModifiers) => {
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1, modifiers }).state;
    s = act(s, 1, "ALL_IN");
    return actEvents(s, 2, "CALL");
  };

  it("is not offered unless the table allows it: the board just runs out", () => {
    const { state } = allInPreflop({});
    expect(state.status).toBe("POST_HAND");
    expect(state.secondRun).toBeNull();
    expect(state.result!.runs).toBe(1);
  });

  it("is offered on an all-in with streets to come; nothing is dealt until everyone answers", () => {
    const { state, events } = allInPreflop({ ritAllowed: true });
    expect(state.status).toBe("RIT_DECISION");
    expect(state.ritVotes).toEqual([
      { seat: 1, vote: null },
      { seat: 2, vote: null },
    ]);
    expect(state.boards[0]).toEqual([]);
    expect(events.map((e) => e.type)).toContain("RIT_OFFERED");
    expect(state.toAct).toBeNull();
  });

  it("any no (or a timeout) means one run, decided at once; votes are public as they arrive", () => {
    const { state } = allInPreflop({ ritAllowed: true });
    const yes = input(state, { type: "RIT_VOTE", seat: 1, vote: true });
    expect(yes.events.map((e) => e.type)).toEqual(["RIT_VOTED"]);
    expect(viewFor(yes.state, 2).ritVotes).toEqual([
      { seat: 1, vote: true },
      { seat: 2, vote: null },
    ]);
    const no = input(yes.state, { type: "RIT_VOTE", seat: 2, vote: false });
    expect(no.events.map((e) => e.type).slice(0, 2)).toEqual(["RIT_VOTED", "RIT_DECIDED"]);
    expect(no.events[1]!.payload).toEqual({ runs: 1 });
    expect(no.state.status).toBe("POST_HAND");
    expect(no.state.secondRun).toBeNull();

    const timedOut = input(state, { type: "TIMEOUT", seat: 2 });
    expect(timedOut.events[0]!.payload).toMatchObject({ seat: 2, vote: false, timeout: true });
    expect(timedOut.state.result!.runs).toBe(1);
  });

  it("unanimous yes deals the remaining streets twice: run 2 from the next cards, with burns, sharing earlier cards", () => {
    const { state } = allInPreflop({ ritAllowed: true });
    let s = input(state, { type: "RIT_VOTE", seat: 2, vote: true }).state;
    const done = input(s, { type: "RIT_VOTE", seat: 1, vote: true });
    s = done.state;
    expect(done.events.find((e) => e.type === "RIT_DECIDED")!.payload).toEqual({ runs: 2 });
    expect(s.result!.runs).toBe(2);
    // Deck positions: 4 hole cards, then run 1 (burn, 3, burn, 1, burn, 1), then run 2 the same way.
    const d = s.deck;
    expect(s.boards[0]).toEqual([d[5], d[6], d[7], d[9], d[11]]);
    expect(s.secondRun![0]).toEqual([d[13], d[14], d[15], d[17], d[19]]);
    expect(s.burns).toEqual([d[4], d[8], d[10], d[12], d[16], d[18]]);
    const runs = done.events.filter((e) => e.type === "STREET_DEALT").map((e) => [e.payload.run, e.payload.street]);
    expect(runs).toEqual([
      [1, "FLOP"],
      [1, "TURN"],
      [1, "RIVER"],
      [2, "FLOP"],
      [2, "TURN"],
      [2, "RIVER"],
    ]);
    // Every pot is split across the runs; run 1 gets the odd chip.
    expect(s.result!.pots[0]!.portions.map((p) => [p.run, p.board, p.amount])).toEqual([
      [1, 1, 100],
      [2, 1, 100],
    ]);
    expect(conserved(s)).toBe(200);
  });

  it("an all-in on the turn shares the flop and turn; only the river is dealt twice; odd chip to run 1", () => {
    let s = start({ stacks: { 1: 51, 2: 100 }, button: 1, modifiers: { ritAllowed: true } }).state;
    s = act(s, 1, "CALL"); // 2 each
    s = act(s, 2, "CHECK");
    s = act(s, 2, "CHECK");
    s = act(s, 1, "CHECK"); // turn
    s = act(s, 2, "BET", 49);
    s = act(s, 1, "CALL"); // 1 is all-in (51 total); pot 102
    expect(s.status).toBe("RIT_DECISION");
    s = input(s, { type: "RIT_VOTE", seat: 1, vote: true }).state;
    s = input(s, { type: "RIT_VOTE", seat: 2, vote: true }).state;
    expect(s.secondRun![0]!.slice(0, 4)).toEqual(s.boards[0]!.slice(0, 4));
    expect(s.secondRun![0]![4]).not.toBe(s.boards[0]![4]);
    expect(s.result!.pots.flatMap((p) => p.portions.map((q) => q.amount))).toEqual([51, 51]);
  });

  it("is not offered on a river all-in (nothing left to deal)", () => {
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1, modifiers: { ritAllowed: true } }).state;
    s = act(s, 1, "CALL");
    s = act(s, 2, "CHECK");
    for (let i = 0; i < 2; i++) {
      s = act(s, 2, "CHECK");
      s = act(s, 1, "CHECK");
    }
    s = act(s, 2, "ALL_IN");
    s = act(s, 1, "CALL");
    expect(s.status).toBe("POST_HAND");
    expect(s.result!.runs).toBe(1);
  });

  it("side pots × runs: each run awards each pot to the best hand on that run", () => {
    // Seat 3 is short. Stack the deck: run 1 makes 1 the winner, run 2 makes 2 the winner.
    const spec: StackSpec = { seats: [1, 2, 3], button: 1, holes: { 2: ["Ah", "Ad"], 3: ["7c", "2d"], 1: ["Kh", "Kd"] }, boards: [["Ks", "9c", "4d", "3s", "Jc"]] };
    const rng = deckWithTail(spec, ["5c", "As", "8d", "6h", "5h", "Ts", "6s", "Qd"]);
    let s = start({ stacks: { 1: 300, 2: 300, 3: 50 }, button: 1, modifiers: { ritAllowed: true }, rng }).state;
    s = act(s, 1, "ALL_IN");
    s = act(s, 2, "CALL");
    s = act(s, 3, "CALL");
    for (const seat of [1, 2, 3]) s = input(s, { type: "RIT_VOTE", seat, vote: true }).state;
    const pots = s.result!.pots;
    expect(pots).toHaveLength(2);
    // Run 1: kings full? no: K K K on board 1 → seat 1 trips kings; run 2: A on board → seat 2 trips aces.
    expect(pots.map((p) => p.portions.map((q) => [q.run, q.winners]))).toEqual([
      [
        [1, [1]],
        [2, [2]],
      ],
      [
        [1, [1]],
        [2, [2]],
      ],
    ]);
    expect(conserved(s)).toBe(650);
  });

  it("run it twice on a double board makes four portions per pot", () => {
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1, modifiers: { ritAllowed: true, boards: 2 } }).state;
    s = act(s, 1, "ALL_IN");
    s = act(s, 2, "CALL");
    s = input(s, { type: "RIT_VOTE", seat: 1, vote: true }).state;
    s = input(s, { type: "RIT_VOTE", seat: 2, vote: true }).state;
    expect(s.result!.pots[0]!.portions.map((p) => [p.run, p.board, p.amount])).toEqual([
      [1, 1, 50],
      [1, 2, 50],
      [2, 1, 50],
      [2, 2, 50],
    ]);
    expect(s.secondRun).toHaveLength(2);
    expect(s.deckIndex).toBe(4 + 2 * 2 * 8);
  });

  it("rejects votes out of turn: not in the pot, twice, or when nothing is being decided", () => {
    let s = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1, modifiers: { ritAllowed: true } }).state;
    expect(err(s, { type: "RIT_VOTE", seat: 1, vote: true })).toBe("NOT_OFFERED");
    s = act(s, 1, "ALL_IN"); // three-handed, the button acts first preflop
    s = act(s, 2, "FOLD");
    s = act(s, 3, "CALL");
    expect(s.status).toBe("RIT_DECISION");
    expect(err(s, { type: "RIT_VOTE", seat: 2, vote: true })).toBe("NOT_OFFERED"); // folded
    expect(err(s, { type: "RIT_VOTE", seat: 9, vote: true })).toBe("UNKNOWN_SEAT");
    expect(err(s, { type: "ACTION", seat: 3, action: "CHECK" })).toBe("NOT_OFFERED");
    s = input(s, { type: "RIT_VOTE", seat: 1, vote: true }).state;
    expect(err(s, { type: "RIT_VOTE", seat: 1, vote: false })).toBe("ALREADY_DONE");
  });
});

describe("bomb pots (§15.2, RQ-19)", () => {
  it("everyone posts the bomb, short stacks are all-in, preflop is skipped, the first seat left of the button acts", () => {
    const { state, events } = start({ stacks: { 1: 100, 2: 6, 3: 100 }, button: 1, modifiers: { bombPot: { amount: 10 } } });
    expect(events.filter((e) => e.type === "FORCED_BET_POSTED").map((e) => [e.payload.seat, e.payload.kind, e.payload.amount, e.payload.allIn])).toEqual([
      [2, "BOMB", 6, true],
      [3, "BOMB", 10, false],
      [1, "BOMB", 10, false],
    ]);
    expect(state.street).toBe("FLOP");
    expect(state.boards[0]).toHaveLength(3);
    expect(state.toAct).toBe(3); // seat 2 is all-in
    expect(state.currentBet).toBe(0);
    expect(state.lastFullRaiseSize).toBe(2);
    expect(viewFor(state, null).bombPot).toBe(true);
    expect(chipTotal(state)).toBe(206);
  });

  it("a double-board bomb pot works in NLHE and splits each pot per board", () => {
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1, modifiers: { bombPot: { amount: 10 }, boards: 2 } }).state;
    expect(s.boards.map((b) => b.length)).toEqual([3, 3]);
    s = act(s, 2, "CHECK");
    s = act(s, 1, "CHECK");
    s = act(s, 2, "CHECK");
    s = act(s, 1, "CHECK");
    s = act(s, 2, "CHECK");
    s = act(s, 1, "CHECK");
    expect(s.result!.pots[0]!.portions.map((p) => [p.board, p.amount])).toEqual([
      [1, 10],
      [2, 10],
    ]);
  });

  it("everyone short: no betting, straight to the runout", () => {
    const { state } = start({ stacks: { 1: 5, 2: 5 }, button: 1, modifiers: { bombPot: { amount: 10 } } });
    expect(state.status).toBe("POST_HAND");
    expect(state.boards[0]).toHaveLength(5);
  });
});

describe("7-2 game (§15.3, RQ-20)", () => {
  const spec = (holes: NonNullable<StackSpec["holes"]>, board: Card[]): StackSpec => ({ seats: [1, 2, 3], button: 1, holes, boards: [board] });

  it("a 7-2 that wins the whole main pot at showdown collects from every other dealt-in seat, capped at their stack", () => {
    const rng = stackedRng(spec({ 2: ["7h", "2c"], 3: ["Kd", "Qd"], 1: ["9s", "9h"] }, ["7s", "7d", "2s", "4c", "5h"]));
    let s = start({ stacks: { 1: 200, 2: 200, 3: 23 }, button: 1, modifiers: { bounty72: { amount: 20 } }, rng }).state;
    s = act(s, 1, "CALL");
    s = act(s, 2, "CALL");
    s = act(s, 3, "CHECK");
    for (let i = 0; i < 3; i++) for (const seat of [2, 3, 1]) s = act(s, seat, "CHECK");
    expect(s.result!.pots[0]!.portions[0]!.winners).toEqual([2]);
    expect(s.bounty).toEqual({
      winner: 2,
      payments: [
        { seat: 1, amount: 20 },
        { seat: 3, amount: 20 },
      ],
    });
    expect(stacks(s)).toEqual({ 1: 178, 2: 244, 3: 1 });
    expect(viewFor(s, null).bounty).toEqual({ winner: 2, total: 40 });
  });

  it("uncontested: qualifies only once both cards are shown after the hand", () => {
    const rng = stackedRng(spec({ 2: ["2h", "7c"], 3: ["Kd", "Qd"], 1: ["9s", "9h"] }, []));
    let s = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1, modifiers: { bounty72: { amount: 10 } }, rng }).state;
    s = act(s, 1, "FOLD");
    s = act(s, 2, "RAISE", 6);
    s = act(s, 3, "FOLD");
    expect(s.bounty).toBeNull();
    const one = input(s, { type: "SHOW_CARDS", seat: 2, cards: ["7c"] });
    expect(one.state.bounty).toBeNull();
    const both = input(one.state, { type: "SHOW_CARDS", seat: 2, cards: ["2h"] });
    expect(both.events.map((e) => e.type)).toEqual(["CARDS_SHOWN", "BOUNTY_PAID"]);
    expect(both.state.bounty!.payments.reduce((a, p) => a + p.amount, 0)).toBe(20);
    expect(err(both.state, { type: "SHOW_CARDS", seat: 2, cards: ["2h"] })).toBe("ALREADY_DONE");
  });

  it("does not qualify when only part of the main pot is won (a split)", () => {
    const rng = stackedRng({ seats: [1, 2], button: 1, holes: { 2: ["7h", "2c"], 1: ["7d", "2h"] }, boards: [["As", "Ks", "Qd", "Jc", "9h"]] });
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1, modifiers: { bounty72: { amount: 10 } }, rng }).state;
    s = act(s, 1, "CALL");
    s = act(s, 2, "CHECK");
    for (let i = 0; i < 3; i++) for (const seat of [2, 1]) s = act(s, seat, "CHECK");
    expect(s.result!.pots[0]!.portions[0]!.winners).toHaveLength(2);
    expect(s.bounty).toBeNull();
  });
});

describe("rabbit hunting (§15.4, RQ-21)", () => {
  const folded = (modifiers: HandModifiers) => {
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1, modifiers }).state;
    s = act(s, 1, "CALL");
    s = act(s, 2, "CHECK"); // flop dealt
    s = act(s, 2, "BET", 4);
    return act(s, 1, "FOLD");
  };

  it("shows the turn and river that would have come, from the deck order with burns skipped; stacks unchanged", () => {
    const s = folded({ rabbitHunt: true });
    const before = stacks(s);
    const d = s.deck;
    expect(s.deckIndex).toBe(8); // 4 hole + burn + 3 flop
    const r = input(s, { type: "RABBIT_HUNT", seat: 1 });
    expect(r.state.rabbit).toEqual([[d[9], d[11]]]);
    expect(rabbitCards(s)).toEqual([[d[9], d[11]]]);
    expect(r.events).toEqual([{ type: "RABBIT_DEALT", visibility: "PUBLIC", payload: { requestedBy: 1, boards: [[d[9], d[11]]] } }]);
    expect(stacks(r.state)).toEqual(before);
    expect(viewFor(r.state, 2).rabbit).toEqual([[d[9], d[11]]]);
    expect(err(r.state, { type: "RABBIT_HUNT", seat: 2 })).toBe("ALREADY_DONE");
  });

  it("not when turned off, not after a showdown, not during the hand, not for seats that were not dealt in", () => {
    expect(err(folded({}), { type: "RABBIT_HUNT", seat: 1 })).toBe("NOT_OFFERED");
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1, modifiers: { rabbitHunt: true } }).state;
    expect(err(s, { type: "RABBIT_HUNT", seat: 1 })).toBe("HAND_IN_PROGRESS");
    s = act(s, 1, "ALL_IN");
    s = act(s, 2, "CALL");
    expect(err(s, { type: "RABBIT_HUNT", seat: 1 })).toBe("NOT_OFFERED");
    expect(err(folded({ rabbitHunt: true }), { type: "RABBIT_HUNT", seat: 7 })).toBe("UNKNOWN_SEAT");
  });
});

describe("show cards (§15.5, RQ-22)", () => {
  const over = (modifiers: HandModifiers = {}) => {
    let s = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1, modifiers }).state;
    s = act(s, 1, "FOLD");
    s = act(s, 2, "FOLD");
    return s;
  };

  it("any subset of your own cards, after the hand; they become public", () => {
    const s = over();
    const mine = seatOf(s, 1).holeCards;
    const r = input(s, { type: "SHOW_CARDS", seat: 1, cards: [mine[1]!] });
    expect(r.events).toEqual([{ type: "CARDS_SHOWN", visibility: "PUBLIC", payload: { seat: 1, cards: [mine[1]] } }]);
    const v = viewFor(r.state, 3).seats.find((x) => x.seat === 1)!;
    expect(v.shownCards).toEqual([mine[1]]);
    expect(v.cards).toBeNull(); // the other card stays hidden
  });

  it("rejects other players' cards, empty or repeated choices, the hand in progress, and when turned off", () => {
    const s = over();
    const theirs = seatOf(s, 2).holeCards[0]!;
    expect(err(s, { type: "SHOW_CARDS", seat: 1, cards: [theirs] })).toBe("BAD_CARD");
    expect(err(s, { type: "SHOW_CARDS", seat: 1, cards: [] })).toBe("BAD_CARD");
    const mine = seatOf(s, 1).holeCards[0]!;
    expect(err(s, { type: "SHOW_CARDS", seat: 1, cards: [mine, mine] })).toBe("BAD_CARD");
    expect(err(s, { type: "SHOW_CARDS", seat: 9, cards: [mine] })).toBe("UNKNOWN_SEAT");
    expect(err(over({ showCards: false }), { type: "SHOW_CARDS", seat: 1, cards: [mine] })).toBe("NOT_OFFERED");
    const live = start({ stacks: { 1: 100, 2: 100 }, button: 1 }).state;
    expect(err(live, { type: "SHOW_CARDS", seat: 1, cards: [seatOf(live, 1).holeCards[0]!] })).toBe("HAND_IN_PROGRESS");
  });
});

describe("reveal hands when no more action is possible", () => {
  it("shows every live hand as soon as the all-in is called, before the board (and during the run-it-twice vote)", () => {
    let s = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1, modifiers: { revealAllIn: true, ritAllowed: true } }).state;
    s = act(s, 1, "ALL_IN");
    s = act(s, 2, "FOLD");
    const r = actEvents(s, 3, "CALL");
    const types = r.events.map((e) => e.type);
    expect(types.indexOf("HANDS_REVEALED")).toBeLessThan(types.indexOf("RIT_OFFERED"));
    expect(r.state.status).toBe("RIT_DECISION");
    const v = viewFor(r.state, null);
    expect(v.seats.find((x) => x.seat === 1)!.cards).toEqual(seatOf(r.state, 1).holeCards);
    expect(v.seats.find((x) => x.seat === 3)!.cards).toEqual(seatOf(r.state, 3).holeCards);
    expect(v.seats.find((x) => x.seat === 2)!.cards).toBeNull(); // folded hands stay hidden
  });

  it("without the setting, hands are revealed at showdown, after the board", () => {
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1 }).state;
    s = act(s, 1, "ALL_IN");
    const r = actEvents(s, 2, "CALL");
    const types = r.events.map((e) => e.type);
    expect(types).not.toContain("HANDS_REVEALED");
    expect(types.lastIndexOf("STREET_DEALT")).toBeLessThan(types.indexOf("SHOWDOWN_REVEAL"));
  });
});

describe("jackpot drop (§16.1)", () => {
  it("only when a flop was dealt; capped at the main pot; attributed to the main pot's contributors", () => {
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1, modifiers: { jackpotDrop: { amount: 2 } } }).state;
    s = act(s, 1, "FOLD");
    expect(s.result!.jackpotDrop).toBeNull(); // no flop, no drop

    s = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1, modifiers: { jackpotDrop: { amount: 3 } } }).state;
    s = act(s, 1, "CALL");
    s = act(s, 2, "CALL");
    s = act(s, 3, "CHECK");
    const r = actEvents(s, 2, "BET", 2);
    s = act(r.state, 3, "FOLD");
    s = act(s, 1, "FOLD");
    expect(s.result!.jackpotDrop).toEqual({
      amount: 3,
      shares: [
        { seat: 1, amount: 1 },
        { seat: 2, amount: 1 },
        { seat: 3, amount: 1 },
      ],
    });
    expect(s.result!.pots[0]!.amount).toBe(3); // 6 in the pot − 3 to the jackpot (the bet of 2 was returned)
    expect(conserved(s)).toBe(300);
  });

  it("never in a bomb pot", () => {
    const { state } = start({ stacks: { 1: 5, 2: 5 }, button: 1, modifiers: { bombPot: { amount: 5 }, jackpotDrop: { amount: 2 } } });
    expect(state.result!.jackpotDrop).toBeNull();
  });

  it("the drop never exceeds the main pot", () => {
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1, modifiers: { jackpotDrop: { amount: 50 } } }).state;
    s = act(s, 1, "CALL");
    s = act(s, 2, "CHECK");
    s = act(s, 2, "BET", 2);
    s = act(s, 1, "FOLD");
    expect(s.result!.jackpotDrop!.amount).toBe(4);
    expect(conserved(s)).toBe(200);
  });
});

describe("bad beat qualification and payout (§16.2)", () => {
  // Four players; seat 2 has quad eights, seat 3 a straight flush.
  const board: Card[] = ["8s", "8h", "9c", "Tc", "Jc"];
  const holes = { 2: ["8d", "8c"] as Card[], 3: ["Qc", "Kc"] as Card[], 4: ["2d", "3h"] as Card[], 1: ["4s", "5d"] as Card[] };
  const play = (modifiers: HandModifiers = {}, seats = [1, 2, 3, 4], h: NonNullable<StackSpec["holes"]> = holes, b: Card[] = board) => {
    const stacksIn = Object.fromEntries(seats.map((x) => [x, 100]));
    let s = start({ stacks: stacksIn, button: 1, modifiers, rng: stackedRng({ seats, button: 1, holes: h, boards: [b] }) }).state;
    let guard = 0;
    while (s.status === "BETTING") {
      if (++guard > 40) throw new Error("loop");
      const seat = s.toAct!;
      const l = apply(s, { type: "ACTION", seat, action: "CHECK" });
      s = l.ok ? l.state : act(s, seat, "CALL");
    }
    return s;
  };
  const rules = { minDealtIn: 4, minLosingValue: BAD_BEAT_QUALIFIERS.QUAD_EIGHTS };

  it("qualifies: quad eights using both hole cards lose to a straight flush with four dealt in", () => {
    const s = play();
    expect(s.result!.pots[0]!.portions[0]!.winners).toEqual([3]);
    expect(qualifiesBadBeat(s, rules)).toEqual({ loser: 2, winner: 3 });
  });

  it("fails on each condition separately", () => {
    expect(qualifiesBadBeat(play({}, [1, 2, 3]), rules)).toBeNull(); // only three dealt in
    expect(qualifiesBadBeat(play({}, [1, 2, 3, 4]), { ...rules, minLosingValue: BAD_BEAT_QUALIFIERS.STRAIGHT_FLUSH })).toBeNull(); // qualifier too high
    expect(qualifiesBadBeat(play({ boards: 2 }), rules)).toBeNull(); // two boards
    // Board quads: the loser's eights do not use both hole cards.
    const quadBoard: Card[] = ["8s", "8h", "8d", "8c", "Jc"];
    const s = play({}, [1, 2, 3, 4], { 2: ["Ad", "Kh"], 3: ["Ac", "Ah"], 4: ["2d", "3h"], 1: ["4s", "5d"] }, quadBoard);
    expect(qualifiesBadBeat(s, rules)).toBeNull();
  });

  it("payout: loser 50%, winner 25%, the others share 25%; floors, remainder to the loser", () => {
    expect(badBeatShares(103, 2, 3, [1, 4])).toEqual([
      { seat: 2, amount: 51 + 3 },
      { seat: 3, amount: 25 },
      { seat: 1, amount: 12 },
      { seat: 4, amount: 12 },
    ]);
    const shares = badBeatShares(1000, 2, 3, [1, 4, 5]);
    expect(shares.reduce((a, x) => a + x.amount, 0)).toBe(1000);
  });

  it("never for a hand won without showdown, a bomb pot, or a hand run twice", () => {
    let s = start({ stacks: { 1: 100, 2: 100, 3: 100, 4: 100 }, button: 1 }).state;
    for (const seat of [4, 1, 2]) s = act(s, seat, "FOLD");
    expect(qualifiesBadBeat(s, rules)).toBeNull();
    expect(highHandCandidate(s)).toBeNull();
    const bomb = start({ stacks: { 1: 5, 2: 5, 3: 5, 4: 5 }, button: 1, modifiers: { bombPot: { amount: 5 } } }).state;
    expect(qualifiesBadBeat(bomb, rules)).toBeNull();
    let rit = start({ stacks: { 1: 100, 2: 100, 3: 100, 4: 100 }, button: 1, modifiers: { ritAllowed: true } }).state;
    rit = act(rit, 4, "ALL_IN");
    for (const seat of [1, 2, 3]) rit = act(rit, seat, "CALL");
    for (const seat of [1, 2, 3, 4]) rit = input(rit, { type: "RIT_VOTE", seat, vote: true }).state;
    expect(qualifiesBadBeat(rit, { minDealtIn: 4, minLosingValue: 0 })).toBeNull();
  });

  it("payout with no other seats: loser and winner only", () => {
    expect(badBeatShares(10, 1, 2, [])).toEqual([
      { seat: 1, amount: 8 },
      { seat: 2, amount: 2 },
    ]);
  });

  it("pro rata return of a session jackpot sums exactly", () => {
    const back = proRata(10, [
      { id: "a", amount: 5 },
      { id: "b", amount: 3 },
      { id: "c", amount: 1 },
    ]);
    expect(back.reduce((a, x) => a + x.amount, 0)).toBe(10);
    expect(back[0]).toEqual({ id: "a", amount: 6 });
    expect(proRata(10, [])).toEqual([]);
    expect(proRata(0, [{ id: "a", amount: 3 }])).toEqual([]);
  });
});

describe("high hand (§16.3)", () => {
  it("the best shown hand that uses a hole card; a board-only hand does not count", () => {
    const s = start({ stacks: { 1: 100, 2: 100 }, button: 1, rng: stackedRng({ seats: [1, 2], button: 1, holes: { 2: ["9d", "9c"], 1: ["2s", "3d"] }, boards: [["As", "Ks", "Qs", "Js", "Ts"]] }) }).state;
    let t = act(s, 1, "CALL");
    t = act(t, 2, "CHECK");
    for (let i = 0; i < 3; i++) for (const seat of [2, 1]) t = act(t, seat, "CHECK");
    expect(highHandCandidate(t)).toBeNull(); // royal flush on the board: nobody's hole cards play

    const u0 = start({ stacks: { 1: 100, 2: 100 }, button: 1, rng: stackedRng({ seats: [1, 2], button: 1, holes: { 2: ["9d", "9c"], 1: ["2s", "3d"] }, boards: [["9s", "9h", "4c", "7d", "Jh"]] }) }).state;
    let u = act(u0, 1, "CALL");
    u = act(u, 2, "CHECK");
    for (let i = 0; i < 3; i++) for (const seat of [2, 1]) u = act(u, seat, "CHECK");
    expect(highHandCandidate(u)).toMatchObject({ seat: 2 });
  });
});
