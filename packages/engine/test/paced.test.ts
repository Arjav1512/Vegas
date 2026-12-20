// Paced play (game-rules.md §10.4): with `paced`, every moment players need to follow is its own step, and CONTINUE goes
// on. The steps only split what happens: the events and the result are the same as without them.
import { describe, expect, it } from "vitest";
import { apply, pendingInputs, viewFor, type DomainEvent, type HandInput, type HandModifiers, type HandState, type Transition } from "../src/index";
import { start } from "./helpers";
import { playRandomHand } from "./random-hand";

const paced = (s: HandState, i: HandInput): Extract<Transition, { ok: true }> => {
  const r = apply(s, i, { paced: true });
  if (!r.ok) throw new Error(`${i.type}: ${r.error.code}`);
  return r;
};
const types = (events: readonly DomainEvent[]) => events.map((e) => e.type);
const go = (s: HandState) => paced(s, { type: "CONTINUE" });

describe("after an action the hand holds, then goes on", () => {
  it("the action is there (bet out, stack down) and nobody is to act until CONTINUE", () => {
    const s0 = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1 }).state;
    const acted = paced(s0, { type: "ACTION", seat: 1, action: "RAISE", amount: 6 });
    expect(types(acted.events)).toEqual(["ACTION_TAKEN"]);
    expect(acted.state).toMatchObject({ status: "BETTING", toAct: null, held: { kind: "ACTION", seat: 1 } });
    expect(acted.state.seats.find((x) => x.seat === 1)).toMatchObject({ streetContribution: 6, stack: 94, lastAction: "RAISE" });
    expect(pendingInputs(acted.state)).toEqual([]);
    for (const seat of [1, 2, 3]) expect(apply(acted.state, { type: "ACTION", seat, action: "CALL" }).ok).toBe(false);
    expect(go(acted.state).state).toMatchObject({ toAct: 2, held: null });
  });

  it("the action that ends a street stays on the table: no bet is gathered and no card dealt until CONTINUE", () => {
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1 }).state;
    s = go(paced(s, { type: "ACTION", seat: 1, action: "CALL" }).state).state;
    const closing = paced(s, { type: "ACTION", seat: 2, action: "CHECK" });
    expect(closing.state.boards[0]).toEqual([]);
    expect(closing.state.seats.map((x) => x.streetContribution)).toEqual([2, 2]);
    expect(closing.state.seats.find((x) => x.seat === 2)!.lastAction).toBe("CHECK");
    const flop = go(closing.state);
    expect(types(flop.events)).toEqual(["STREET_DEALT"]);
    expect(flop.state).toMatchObject({ street: "FLOP", toAct: 2, held: null });
  });

  it("the last fold holds too, then the pot is awarded", () => {
    const s = start({ stacks: { 1: 100, 2: 100 }, button: 1 }).state;
    const fold = paced(s, { type: "ACTION", seat: 1, action: "FOLD" });
    expect(fold.state.result).toBeNull();
    expect(go(fold.state).state.status).toBe("POST_HAND");
  });

  it("a timeout holds like an action", () => {
    const s = start({ stacks: { 1: 100, 2: 100 }, button: 1 }).state;
    expect(paced(s, { type: "TIMEOUT", seat: 1 }).state.held).toEqual({ kind: "ACTION", seat: 1 });
  });
});

describe("the winner is never known before the cards", () => {
  const allIn = (modifiers: HandModifiers = {}) => {
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1, modifiers }).state;
    s = go(paced(s, { type: "ACTION", seat: 1, action: "ALL_IN" }).state).state;
    return go(paced(s, { type: "ACTION", seat: 2, action: "CALL" }).state).state;
  };
  const nothingGivenAway = (s: HandState) => {
    expect(s.result).toBeNull();
    for (const viewer of [1, 2, null]) expect(viewFor(s, viewer).result).toBeNull();
    expect(s.seats.map((x) => x.stack)).toEqual([0, 0]);
  };

  it("all in: flop, turn, river, then the hands, then the result, each its own step", () => {
    let s = allIn();
    for (const n of [3, 4, 5]) {
      const r = paced(s, { type: "RUNOUT_NEXT" });
      s = r.state;
      expect(types(r.events)).toEqual(["STREET_DEALT"]);
      expect(s.boards[0]).toHaveLength(n);
      nothingGivenAway(s);
    }
    // The river is face up: the hands are not shown yet, and no further street can be asked for.
    expect(s).toMatchObject({ status: "RUNOUT", held: { kind: "BOARD" } });
    expect(apply(s, { type: "RUNOUT_NEXT" }, { paced: true }).ok).toBe(false);
    expect(s.seats.some((x) => x.shown)).toBe(false);
    const shown = go(s);
    s = shown.state;
    expect(types(shown.events)).toEqual(["SHOWDOWN_REVEAL", "SHOWDOWN_REVEAL"]);
    expect(s.status).toBe("SHOWDOWN");
    expect(s.seats.every((x) => x.shown)).toBe(true);
    nothingGivenAway(s);
    expect(apply(s, { type: "SHOW_CARDS", seat: 1, cards: [] }).ok).toBe(false);
    expect(apply(s, { type: "CLOSE_HAND" }).ok).toBe(false);
    const done = go(s);
    expect(types(done.events)).toContain("POT_AWARDED");
    expect(done.state).toMatchObject({ status: "POST_HAND", held: null });
    expect(done.state.result!.reveals).toHaveLength(2);
  });

  it("run it twice: both boards are complete before any hand is shown or any winner known", () => {
    let s = allIn({ ritAllowed: true });
    s = paced(s, { type: "RIT_VOTE", seat: 1, vote: true }).state;
    s = paced(s, { type: "RIT_VOTE", seat: 2, vote: true }).state;
    for (let i = 0; i < 6; i++) {
      s = paced(s, { type: "RUNOUT_NEXT" }).state;
      nothingGivenAway(s);
    }
    expect([s.boards[0]!.length, s.secondRun![0]!.length]).toEqual([5, 5]);
    s = go(s).state;
    nothingGivenAway(s);
    expect(go(s).state.result!.runs).toBe(2);
  });

  it("hands already shown at the all-in: the result follows the river's own pause", () => {
    let s = allIn({ revealAllIn: true });
    expect(s.seats.every((x) => x.shown)).toBe(true);
    for (let i = 0; i < 3; i++) s = paced(s, { type: "RUNOUT_NEXT" }).state;
    nothingGivenAway(s);
    const showdown = go(s);
    expect(showdown.state.result).toBeNull();
    expect(go(showdown.state).state.result).not.toBeNull();
  });

  it("a called river bet: the call, then the hands, then the result", () => {
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1 }).state;
    s = go(paced(s, { type: "ACTION", seat: 1, action: "CALL" }).state).state;
    while (s.status === "BETTING") {
      const r = paced(s, { type: "ACTION", seat: s.toAct!, action: "CHECK" });
      expect(r.state.seats.some((x) => x.shown)).toBe(false);
      s = go(r.state).state;
    }
    expect(s.status).toBe("SHOWDOWN");
    expect(s.result).toBeNull();
    expect(go(s).state.status).toBe("POST_HAND");
  });
});

describe("CONTINUE", () => {
  it("is refused when nothing is held", () => {
    const s = start({ stacks: { 1: 100, 2: 100 }, button: 1 }).state;
    const r = apply(s, { type: "CONTINUE" }, { paced: true });
    expect(!r.ok && r.error.code).toBe("NOT_OFFERED");
  });

  it("random hands of every game: paced or not, the same events in the same order and the same result", () => {
    const held = { ACTION: 0, BOARD: 0, SHOWDOWN: 0 };
    for (const variant of ["NLHE", "PLO4", "PIN", "DBO"] as const) {
      for (let seed = 1; seed <= 150; seed++) {
        const played = playRandomHand(seed, undefined, variant);
        let s = played.start();
        const events: DomainEvent[] = played.events.slice(0, played.events.length - played.inputs.reduce((a, i, k) => a + (apply(played.states[k]!, i) as Extract<Transition, { ok: true }>).events.length, 0));
        for (const input of played.inputs) {
          const r = paced(s, input);
          s = r.state;
          events.push(...r.events);
          while (s.held) {
            held[s.held.kind] += 1;
            if (s.held.kind !== "ACTION") expect(s.result).toBeNull();
            const n = go(s);
            s = n.state;
            events.push(...n.events);
          }
        }
        expect(events, `${variant} ${seed}`).toEqual(played.events);
        expect(s, `${variant} ${seed}`).toEqual(played.final);
      }
    }
    for (const n of Object.values(held)) expect(n).toBeGreaterThan(50);
  });
});
