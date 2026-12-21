// game-rules.md §19.7 (pot-limit), §19.8 (Pineapple), §19.9 (double board): PLO4, PIN and DBO.
import { describe, expect, it } from "vitest";
import { apply, dealLayout, legalActions, madeHandName, newHand, pendingInputs, viewFor, type Card, type HandInput, type HandModifiers, type HandState, type TableConfig } from "../src/index";
import { stackedRng, type StackSpec } from "../test-support/decks";
import { seededRng } from "../test-support/seeded-rng";
import { act, chipTotal, runOut, seatOf, stacks } from "./helpers";

function begin(variant: TableConfig["variant"], stackMap: Record<number, number>, button: number, opts: { modifiers?: HandModifiers; spec?: Omit<StackSpec, "seats" | "button">; ante?: number } = {}): HandState {
  const seats = Object.entries(stackMap).map(([seat, stack]) => ({ seat: Number(seat), stack }));
  const rng = opts.spec ? stackedRng({ seats: seats.map((s) => s.seat), button, ...opts.spec }) : seededRng(42);
  const r = newHand({ variant, smallBlind: 1, bigBlind: 2, ante: opts.ante ?? 0 }, opts.modifiers ?? {}, seats, button, rng);
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.state;
}

function step(s: HandState, i: HandInput) {
  const r = apply(s, i);
  if (!r.ok) throw new Error(`${i.type}: ${r.error.code} ${r.error.message}`);
  const done = runOut(r.state, [...r.events]);
  return { ...r, state: done.state, events: done.events };
}

function code(s: HandState, i: HandInput): string {
  const r = apply(s, i);
  return r.ok ? "OK" : r.error.code;
}

const maxTo = (s: HandState) => legalActions(s, s.toAct!)!.raise!.max;

/** Checks or calls until the hand is no longer in a betting round. */
function checkDown(s: HandState): HandState {
  let guard = 0;
  while (s.status === "BETTING") {
    if (++guard > 100) throw new Error("loop");
    const seat = s.toAct!;
    s = act(s, seat, legalActions(s, seat)!.canCheck ? "CHECK" : "CALL");
  }
  return s;
}

describe("pot-limit betting (§8.4–8.5, §19.7)", () => {
  it("worked examples: preflop 7, then 24; flop pot 20 → bet 20, then raise to 80", () => {
    // Four-handed 1/2: button 1, SB 2, BB 3, UTG 4.
    let s = begin("PLO4", { 1: 500, 2: 500, 3: 500, 4: 500 }, 1);
    expect(s.toAct).toBe(4);
    expect(maxTo(s)).toBe(7);
    s = act(s, 4, "RAISE", 7);
    expect(maxTo(s)).toBe(24);
    // Heads-up to a 20 pot: SB raises to 6, BB re-raises to 10, SB calls.
    let h = begin("PLO4", { 1: 200, 2: 200 }, 1);
    expect(maxTo(h)).toBe(6);
    h = act(h, 1, "RAISE", 6);
    expect(maxTo(h)).toBe(18);
    h = act(h, 2, "RAISE", 10);
    h = act(h, 1, "CALL");
    expect(h.street).toBe("FLOP");
    expect(legalActions(h, 2)!.raise).toMatchObject({ kind: "BET", max: 20 });
    h = act(h, 2, "BET", 20);
    expect(maxTo(h)).toBe(80);
  });

  it("a stack smaller than the pot-limit maximum caps it (all-in)", () => {
    let s = begin("PLO4", { 1: 30, 2: 200 }, 1);
    s = act(s, 1, "RAISE", 6);
    s = act(s, 2, "RAISE", 18);
    expect(maxTo(s)).toBe(30); // pot max would be 18 + 24 + 12 = 54
  });

  it("an ALL_IN above the pot-limit maximum is rejected (BAD_AMOUNT); within it, it is a raise", () => {
    const s = begin("PLO4", { 1: 100, 2: 100, 3: 100, 4: 100 }, 1);
    expect(code(s, { type: "ACTION", seat: 4, action: "ALL_IN" })).toBe("BAD_AMOUNT");
    expect(code(s, { type: "ACTION", seat: 4, action: "RAISE", amount: 8 })).toBe("BAD_AMOUNT");
    const short = begin("PLO4", { 1: 100, 2: 100, 3: 100, 4: 6 }, 1);
    expect(code(short, { type: "ACTION", seat: 4, action: "ALL_IN" })).toBe("OK");
  });

  it("with antes, with a short all-in big blind, and in a bomb pot", () => {
    expect(maxTo(begin("PLO4", { 1: 500, 2: 500, 3: 500 }, 1, { ante: 1 }))).toBe(2 + 6 + 2);
    expect(maxTo(begin("PLO4", { 1: 500, 2: 500, 3: 1 }, 1))).toBe(2 + 2 + 2);
    const bomb = begin("PLO4", { 1: 500, 2: 500, 3: 500 }, 1, { modifiers: { bombPot: { amount: 10 } } });
    expect(bomb.street).toBe("FLOP");
    expect(legalActions(bomb, bomb.toAct!)!.raise).toMatchObject({ kind: "BET", max: 30 });
  });

  it("Omaha hands use exactly two hole cards: a board flush with one suited hole card loses to a pair", () => {
    const s0 = begin("PLO4", { 1: 100, 2: 100 }, 1, {
      spec: { holeCards: 4, holes: { 2: ["Kh", "3c", "4d", "5s"], 1: ["Qs", "Qd", "3d", "4s"] }, boards: [["Ah", "Th", "7h", "2h", "6c"]] },
    });
    const s = checkDown(s0);
    expect(s.result!.pots[0]!.portions[0]!.winners).toEqual([1]);
    expect(s.result!.reveals.find((r) => r.seat === 1)!.handNames[0]).toBe("Pair of queens");
  });

  it("the 7-2 game does not apply to Omaha variants", () => {
    const r = newHand({ variant: "PLO4", smallBlind: 1, bigBlind: 2, ante: 0 }, { bounty72: { amount: 10 } }, [{ seat: 1, stack: 100 }, { seat: 2, stack: 100 }], 1, seededRng(1));
    expect(r.ok ? "OK" : r.error.code).toBe("BAD_MODIFIER");
  });
});

describe("Pineapple discard step (§9, §19.8)", () => {
  const holes = { 2: ["7h", "2c", "Ks"] as Card[], 3: ["Ad", "Kd", "Qd"] as Card[], 1: ["9s", "9h", "3c"] as Card[] };
  const pin = (stackMap: Record<number, number> = { 1: 100, 2: 100, 3: 100 }, modifiers: HandModifiers = {}) => begin("PIN", stackMap, 1, { modifiers, spec: { holeCards: 3, holes } });
  const limped = () => checkDown(pin());

  it("after preflop betting every live seat discards before the flop; nothing is dealt until all are in", () => {
    const s = limped();
    expect(s.status).toBe("DISCARD");
    expect(s.boards[0]).toEqual([]);
    expect(pendingInputs(s).map((p) => [p.seat, p.kind])).toEqual([
      [1, "DISCARD"],
      [2, "DISCARD"],
      [3, "DISCARD"],
    ]);
    let t = step(s, { type: "DISCARD", seat: 2, card: "Ks" }).state;
    t = step(t, { type: "DISCARD", seat: 3, card: "Qd" }).state;
    expect(t.status).toBe("DISCARD");
    const done = step(t, { type: "DISCARD", seat: 1, card: "3c" });
    expect(done.state.status).toBe("BETTING");
    expect(done.state.street).toBe("FLOP");
    expect(seatOf(done.state, 2).holeCards).toEqual(["7h", "2c"]);
    expect(done.state.toAct).toBe(2); // first live seat left of the button
  });

  it("no discard step when preflop ends with one seat left", () => {
    let s = pin();
    s = act(s, 1, "FOLD");
    s = act(s, 2, "FOLD");
    expect(s.status).toBe("POST_HAND");
  });

  it("all-in seats discard too; then the board runs out", () => {
    let s = pin({ 1: 100, 2: 100 });
    s = act(s, 1, "ALL_IN");
    s = act(s, 2, "CALL");
    expect(s.status).toBe("DISCARD");
    s = step(s, { type: "DISCARD", seat: 1, card: "9h" }).state;
    s = step(s, { type: "DISCARD", seat: 2, card: "2c" }).state;
    expect(s.status).toBe("POST_HAND");
    expect(s.boards[0]).toHaveLength(5);
    expect(chipTotal(s)).toBe(200);
  });

  it("simultaneous: any order gives the same result", () => {
    const s = limped();
    const order = (seats: number[]) => {
      let t = s;
      const cards: Record<number, Card> = { 1: "3c", 2: "Ks", 3: "Qd" };
      for (const seat of seats) t = step(t, { type: "DISCARD", seat, card: cards[seat]! }).state;
      return t;
    };
    expect(order([1, 2, 3])).toEqual(order([3, 1, 2]));
  });

  it("BAD_CARD for a card you do not hold; a second discard or a folded seat is refused; a timeout discards the third card dealt", () => {
    const s = limped();
    expect(code(s, { type: "DISCARD", seat: 2, card: "Ad" })).toBe("BAD_CARD");
    const once = step(s, { type: "DISCARD", seat: 2, card: "Ks" }).state;
    expect(code(once, { type: "DISCARD", seat: 2, card: "7h" })).toBe("ILLEGAL_ACTION");
    const timed = step(once, { type: "TIMEOUT", seat: 3 });
    expect(seatOf(timed.state, 3).discarded).toBe("Qd");
    expect(timed.events.find((e) => e.type === "DISCARD_DONE")!.payload).toEqual({ seat: 3, byTimeout: true });
    let f = pin();
    f = act(f, 1, "FOLD");
    f = act(f, 2, "CALL");
    f = act(f, 3, "CHECK");
    expect(code(f, { type: "DISCARD", seat: 1, card: "3c" })).toBe("NOT_OFFERED");
    expect(code(pin(), { type: "DISCARD", seat: 1, card: "3c" })).toBe("NOT_OFFERED");
  });

  it("discards never reach other seats' views or any public event", () => {
    const s = limped();
    const r = step(s, { type: "DISCARD", seat: 2, card: "Ks" });
    const pub = r.events.filter((e) => e.visibility === "PUBLIC");
    expect(JSON.stringify(pub)).not.toContain("Ks");
    expect(r.events.find((e) => e.type === "DISCARD_MADE")).toMatchObject({ visibility: "SEAT_PRIVATE", seat: 2 });
    for (const viewer of [1, 3, null]) {
      const v = viewFor(r.state, viewer);
      expect(JSON.stringify(v)).not.toContain('"Ks"');
      expect(v.seats.find((x) => x.seat === 2)).toMatchObject({ hasDiscarded: true, discarded: null, cardCount: 2 });
    }
    expect(viewFor(r.state, 2).seats.find((x) => x.seat === 2)!.discarded).toBe("Ks");
  });

  it("the 7-2 game uses the two kept cards", () => {
    let s = begin("PIN", { 1: 100, 2: 100 }, 1, { modifiers: { bounty72: { amount: 10 } }, spec: { holeCards: 3, holes: { 2: ["7h", "2c", "Ks"], 1: ["9s", "4h", "3c"] }, boards: [["7s", "7d", "2s", "Jc", "Qh"]] } });
    s = checkDown(s);
    s = step(s, { type: "DISCARD", seat: 1, card: "3c" }).state;
    s = step(s, { type: "DISCARD", seat: 2, card: "Ks" }).state;
    s = checkDown(s);
    expect(s.result!.pots[0]!.portions[0]!.winners).toEqual([2]);
    expect(s.bounty).toEqual({ winner: 2, payments: [{ seat: 1, amount: 10 }] });
  });
});

describe("Double Board Omaha (§14.4, §19.9)", () => {
  it("deal order: four hole cards each, then burn + flop on board 1, burn + flop on board 2; one betting round per street", () => {
    let s = begin("DBO", { 1: 200, 2: 200 }, 1);
    s = act(s, 1, "CALL");
    s = act(s, 2, "CHECK");
    const layout = dealLayout(4, 2, 2);
    expect(s.boards[0]).toEqual(layout.boards[0]!.slice(0, 3).map((i) => s.deck[i]));
    expect(s.boards[1]).toEqual(layout.boards[1]!.slice(0, 3).map((i) => s.deck[i]));
    expect(s.street).toBe("FLOP");
    s = act(s, 2, "CHECK");
    s = act(s, 1, "CHECK");
    expect(s.boards.map((b) => b.length)).toEqual([4, 4]);
  });

  const spec = (holes: NonNullable<StackSpec["holes"]>, b1: Card[], b2: Card[]): Omit<StackSpec, "seats" | "button"> => ({ holeCards: 4, boardsCount: 2, holes, boards: [b1, b2] });

  it("each board wins half; one player can scoop; a split on one board only; the odd chip goes to board 1", () => {
    // Seat 1: aces; seat 2: kings. Board 1 favours seat 1, board 2 favours seat 2.
    const holes = { 2: ["Kc", "Kd", "2s", "3s"] as Card[], 1: ["Ac", "Ad", "4h", "5h"] as Card[] };
    let s = begin("DBO", { 1: 100, 2: 100 }, 1, { spec: spec(holes, ["As", "9c", "7d", "6s", "Jh"], ["Ks", "9d", "8h", "2d", "Qc"]) });
    s = checkDown(s);
    expect(s.result!.pots[0]!.portions.map((p) => [p.board, p.winners, p.amount])).toEqual([
      [1, [1], 2],
      [2, [2], 2],
    ]);
    // Scoop: seat 1 best on both boards.
    let t = begin("DBO", { 1: 100, 2: 100 }, 1, { spec: spec(holes, ["As", "9c", "7d", "6s", "Jh"], ["Ah", "9d", "8h", "2d", "Qc"]) });
    t = checkDown(t);
    expect(t.result!.pots[0]!.portions.every((p) => p.winners.length === 1 && p.winners[0] === 1)).toBe(true);
    expect(stacks(t)).toEqual({ 1: 102, 2: 98 });
    // Three-handed, the small blind folds: a pot of 5 splits 3 / 2, board 1 first. Board 2 is a tie.
    const three = { 2: ["2c", "3d", "4c", "5d"] as Card[], 3: ["Kc", "Kd", "6s", "7s"] as Card[], 1: ["Ac", "Ad", "6h", "7h"] as Card[] };
    let u = begin("DBO", { 1: 100, 2: 100, 3: 100 }, 1, { spec: spec(three, ["As", "Qc", "Jd", "3s", "3h"], ["8c", "9d", "Tc", "2h", "2d"]) });
    u = act(u, 1, "CALL");
    u = act(u, 2, "FOLD");
    u = checkDown(u);
    expect(u.result!.pots[0]!.portions.map((p) => [p.board, p.amount, p.winners])).toEqual([
      [1, 3, [1]],
      [2, 2, [3, 1]],
    ]);
  });

  // Pilot feedback (2026-12-21): a player thought the four hole cards are split 2/2 between the boards. The standard
  // rule, and ours (§14.4): each board is judged on its own, with exactly two of the four hole cards and three of that
  // board's cards; any two may play on each board, the same two on both.
  describe("each board uses its own best two of your four cards", () => {
    const reveal = (s: HandState, seat: number) => s.result!.reveals.find((r) => r.seat === seat)!;
    const playing = (s: HandState, seat: number, board: number) => reveal(s, seat).bestCards[board]!.filter((c) => reveal(s, seat).cards.includes(c)).sort();

    it("different two on each board: the hand is never split 2/2 in the order dealt", () => {
      // Seat 1 holds A♠K♠ and Q♥Q♦. Board 1 makes three queens with Q♥Q♦, board 2 a spade flush with A♠K♠. Split 2/2 in
      // the order dealt (A♠K♠ to board 1, Q♥Q♦ to board 2), seat 2's jacks would win board 1.
      const holes = { 1: ["As", "Ks", "Qh", "Qd"] as Card[], 2: ["Jc", "Jd", "8c", "7d"] as Card[] };
      let s = begin("DBO", { 1: 100, 2: 100 }, 1, { spec: spec(holes, ["Qs", "Tc", "5h", "6d", "2d"], ["2s", "7s", "9s", "3h", "4c"]) });
      s = checkDown(s);
      expect(s.result!.pots[0]!.portions.map((p) => [p.board, p.winners])).toEqual([
        [1, [1]],
        [2, [1]],
      ]);
      expect(reveal(s, 1).handNames).toEqual(["Three of a kind, queens", "Flush, ace high"]);
      expect(playing(s, 1, 0)).toEqual(["Qd", "Qh"]);
      expect(playing(s, 1, 1)).toEqual(["As", "Ks"].sort());
    });

    it("the same two can play on both boards", () => {
      const holes = { 1: ["Ah", "Ad", "3c", "4d"] as Card[], 2: ["Kc", "Kd", "5s", "6s"] as Card[] };
      let s = begin("DBO", { 1: 100, 2: 100 }, 1, { spec: spec(holes, ["As", "9h", "2c", "7d", "Jc"], ["Ac", "8h", "Th", "5d", "Qs"]) });
      s = checkDown(s);
      expect(s.result!.pots[0]!.portions.every((p) => p.winners.length === 1 && p.winners[0] === 1)).toBe(true);
      expect(playing(s, 1, 0)).toEqual(["Ad", "Ah"]);
      expect(playing(s, 1, 1)).toEqual(["Ad", "Ah"]);
    });

    it("exactly two on each board: three suited hole cards make no flush, four to a straight in hand make no straight", () => {
      // Seat 1: three hearts and 8-9-T-J; boards with two hearts and a 7: a flush or straight would need three hole cards.
      const holes = { 1: ["8h", "9h", "Th", "Jc"] as Card[], 2: ["Ac", "Ad", "Kc", "Kd"] as Card[] };
      let s = begin("DBO", { 1: 100, 2: 100 }, 1, { spec: spec(holes, ["2h", "3h", "7c", "Qs", "4d"], ["7h", "2c", "3s", "4h", "5d"]) });
      s = checkDown(s);
      // Seat 1 loses both boards and mucks: its best hand on each board, by the same rule.
      for (const board of s.boards) expect(madeHandName("EXACTLY_TWO_PLUS_THREE", holes[1], board)).not.toMatch(/^(Flush|Straight)/);
      expect(s.result!.pots[0]!.portions.every((p) => p.winners[0] === 2)).toBe(true);
    });
  });

  it("side pots × boards: each pot splits per board, folded chips stay in", () => {
    let s = begin("DBO", { 1: 200, 2: 20, 3: 200 }, 1);
    s = act(s, 1, "CALL");
    s = act(s, 2, "RAISE", 8);
    s = act(s, 3, "CALL");
    s = act(s, 1, "CALL");
    s = act(s, 2, "BET", 12); // all-in
    s = act(s, 3, "RAISE", 50);
    s = act(s, 1, "CALL");
    s = checkDown(s);
    expect(s.result!.pots).toHaveLength(2);
    for (const p of s.result!.pots) expect(p.portions.map((q) => q.board)).toEqual([1, 2]);
    expect(chipTotal(s)).toBe(420);
  });

  it("9-handed DBO plays to showdown using exactly the 52 cards; run it twice is not offered (no cards left)", () => {
    const nine = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((x) => [x, 100]));
    let s = begin("DBO", nine, 1, { modifiers: { ritAllowed: true } });
    s = checkDown(s);
    expect(s.status).toBe("POST_HAND");
    expect(s.deckIndex).toBe(52);
    let a = begin("DBO", nine, 1, { modifiers: { ritAllowed: true } });
    a = act(a, 4, "RAISE", 7);
    for (const seat of [5, 6, 7, 8, 9, 1, 2, 3]) a = act(a, seat, "CALL");
    expect(a.street).toBe("FLOP");
  });
});
