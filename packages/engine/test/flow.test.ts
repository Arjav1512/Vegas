// game-rules.md §5.2–5.3, §7, §10.1, §11.1, §15.6, §19.2, §19.4 — action order, streets, runout, walk, button, post-hand.
import { describe, expect, it } from "vitest";
import { apply, nextButton, pendingInputs, viewFor, type DomainEvent, type HandInput, type HandModifiers, type HandState, type TableConfig } from "../src/index";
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

describe("paced runout: one street per RUNOUT_NEXT, so every player sees each card at the same moment", () => {
  /** Raw transition: no automatic runout (the helpers run it out for the rules tests). */
  const raw = (s: HandState, i: HandInput) => {
    const r = apply(s, i);
    if (!r.ok) throw new Error(`${i.type}: ${r.error.code}`);
    return r;
  };
  const allIn = (modifiers: HandModifiers = {}, config: Partial<TableConfig> = {}, stack = 100) => {
    let s = start({ stacks: { 1: stack, 2: stack }, button: 1, modifiers, config }).state;
    s = raw(s, { type: "ACTION", seat: 1, action: "ALL_IN" }).state;
    return raw(s, { type: "ACTION", seat: 2, action: "CALL" });
  };
  const next = (s: HandState) => raw(s, { type: "RUNOUT_NEXT" });
  const dealt = (events: readonly DomainEvent[]) => events.filter((e) => e.type === "STREET_DEALT").map((e) => (e.payload as { street: string; run: number }).street);

  it("all-in preflop: nothing is dealt with the call; then the flop, the turn and the river, one per step", () => {
    const called = allIn();
    let s = called.state;
    expect(s.status).toBe("RUNOUT");
    expect(s.toAct).toBeNull();
    expect(pendingInputs(s)).toEqual([]);
    expect(s.boards[0]).toEqual([]);
    expect(called.events.map((e) => e.type)).toContain("RUNOUT_STARTED");
    expect(dealt(called.events)).toEqual([]);
    const flop = next(s);
    s = flop.state;
    expect(dealt(flop.events)).toEqual(["FLOP"]);
    expect(s.boards[0]).toHaveLength(3);
    expect(s.status).toBe("RUNOUT");
    const turn = next(s);
    s = turn.state;
    expect(dealt(turn.events)).toEqual(["TURN"]);
    expect(s.boards[0]).toHaveLength(4);
    const river = next(s);
    s = river.state;
    expect(dealt(river.events)).toEqual(["RIVER"]);
    expect(s.boards[0]).toHaveLength(5);
    // The river goes straight on to the showdown.
    expect(s.status).toBe("POST_HAND");
    expect(s.result).not.toBeNull();
    expect(river.events.filter((e) => e.type === "SHOWDOWN_REVEAL")).toHaveLength(2);
  });

  it("undealt cards are never in the state or any view before their street, and the deck is used in the same order", () => {
    let s = allIn().state;
    const d = s.deck;
    // Deck order: 4 hole cards, then burn + flop, burn + turn, burn + river (same as dealing it all at once).
    const expected = [[], [d[5], d[6], d[7]], [d[5], d[6], d[7], d[9]], [d[5], d[6], d[7], d[9], d[11]]];
    for (let step = 0; step < 4; step++) {
      expect(s.boards[0]).toEqual(expected[step]);
      expect(s.deckIndex).toBe([4, 8, 10, 12][step]);
      for (const viewer of [1, 2, null]) {
        const v = viewFor(s, viewer);
        expect(v.boards[0]).toEqual(expected[step]);
        const shownBoard = JSON.stringify(v.boards);
        for (const card of d.slice(s.deckIndex)) expect(shownBoard).not.toContain(card);
      }
      if (step < 3) s = next(s).state;
    }
  });

  it("all-in on the turn: one step deals the river and goes to the showdown", () => {
    let s = start({ stacks: { 1: 100, 2: 100 }, button: 1 }).state;
    s = act(s, 1, "CALL");
    s = act(s, 2, "CHECK");
    while (s.street !== "TURN") s = act(s, s.toAct!, "CHECK");
    s = raw(s, { type: "ACTION", seat: s.toAct!, action: "ALL_IN" }).state;
    s = raw(s, { type: "ACTION", seat: s.toAct!, action: "CALL" }).state;
    expect(s.status).toBe("RUNOUT");
    const river = next(s);
    expect(dealt(river.events)).toEqual(["RIVER"]);
    expect(river.state.status).toBe("POST_HAND");
  });

  it("run it twice: run 1 street by street, then run 2 from the shared cards, then the showdown", () => {
    let s = allIn({ ritAllowed: true }).state;
    expect(s.status).toBe("RIT_DECISION");
    s = raw(s, { type: "RIT_VOTE", seat: 2, vote: true }).state;
    s = raw(s, { type: "RIT_VOTE", seat: 1, vote: true }).state;
    expect(s.status).toBe("RUNOUT");
    const seen: string[] = [];
    while (s.status === "RUNOUT") {
      const r = next(s);
      seen.push(...r.events.filter((e) => e.type === "STREET_DEALT").map((e) => `${(e.payload as { run: number }).run}:${(e.payload as { street: string }).street}`));
      if (seen.length <= 3) expect(r.state.secondRun).toBeNull(); // run 2 appears only when it starts
      s = r.state;
    }
    expect(seen).toEqual(["1:FLOP", "1:TURN", "1:RIVER", "2:FLOP", "2:TURN", "2:RIVER"]);
    expect(s.status).toBe("POST_HAND");
    expect(s.result!.runs).toBe(2);
  });

  it("double board: each step deals the street on both boards", () => {
    // Pot limit: short stacks so the preflop shove is within the pot.
    let s = allIn({}, { variant: "DBO" }, 5).state;
    expect(s.status).toBe("RUNOUT");
    s = next(s).state;
    expect(s.boards.map((b) => b.length)).toEqual([3, 3]);
  });

  it("nothing else is accepted during a runout, and RUNOUT_NEXT only during one", () => {
    const s = allIn().state;
    expect(apply(s, { type: "ACTION", seat: 1, action: "CHECK" }).ok).toBe(false);
    expect(apply(s, { type: "RABBIT_HUNT", seat: 1 }).ok).toBe(false);
    expect(apply(s, { type: "CLOSE_HAND" }).ok).toBe(false);
    const betting = start({ stacks: { 1: 100, 2: 100 }, button: 1 }).state;
    const no = apply(betting, { type: "RUNOUT_NEXT" });
    expect(no.ok).toBe(false);
    if (!no.ok) expect(no.error.code).toBe("NOT_OFFERED");
    let done = s;
    while (done.status === "RUNOUT") done = next(done).state;
    const after = apply(done, { type: "RUNOUT_NEXT" });
    expect(after.ok).toBe(false);
    if (!after.ok) expect(after.error.code).toBe("HAND_COMPLETE");
  });
});
