// game-rules.md §2, §4.3, §4.4, §19.1 — variant framework, deal order, deck capacity, boards override.
import { describe, expect, it } from "vitest";
import { ENABLED_VARIANTS, VARIANTS, cardsNeeded, dealLayout, deckFits, newHand, viewFor, type Card } from "../src/index";
import { rngForDeck, stackedRng } from "../test-support/decks";
import { canonicalDeck } from "../src/cards";
import { act, CFG, stacks, start } from "./helpers";

describe("variant specs", () => {
  it("describes all four v1 variants per game-rules.md §2.2", () => {
    expect(VARIANTS.NLHE).toMatchObject({ holeCards: 2, boards: 1, betting: "NO_LIMIT", handUse: "ANY_FIVE", discard: null });
    expect(VARIANTS.PLO4).toMatchObject({ holeCards: 4, boards: 1, betting: "POT_LIMIT", handUse: "EXACTLY_TWO_PLUS_THREE" });
    expect(VARIANTS.PIN).toMatchObject({ holeCards: 3, boards: 1, betting: "NO_LIMIT", discard: { count: 1, after: "PREFLOP" } });
    expect(VARIANTS.DBO).toMatchObject({ holeCards: 4, boards: 2, betting: "POT_LIMIT", handUse: "EXACTLY_TWO_PLUS_THREE" });
  });

  it("all four v1 variants are enabled; anything else is refused", () => {
    expect(ENABLED_VARIANTS).toEqual(["NLHE", "PLO4", "PIN", "DBO"]);
    const r = newHand({ ...CFG, variant: "STUD" as "NLHE" }, {}, [{ seat: 1, stack: 100 }, { seat: 2, stack: 100 }], 1, rngForDeck(canonicalDeck()));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("VARIANT_NOT_ENABLED");
  });
});

describe("dealLayout (single source of deal order)", () => {
  it("deals 2 hole cards round-robin, then burn + flop, burn + turn, burn + river", () => {
    expect(dealLayout(2, 3, 1)).toEqual({
      holes: [[0, 3], [1, 4], [2, 5]],
      boards: [[7, 8, 9, 11, 13]],
      burns: [6, 10, 12],
      total: 14,
    });
  });

  it("handles 3 and 4 hole cards", () => {
    expect(dealLayout(3, 2, 1).holes).toEqual([[0, 2, 4], [1, 3, 5]]);
    expect(dealLayout(4, 2, 1).holes).toEqual([[0, 2, 4, 6], [1, 3, 5, 7]]);
  });

  it("deals two boards per street, board 1 then board 2, each with its own burn", () => {
    expect(dealLayout(4, 2, 2)).toEqual({
      holes: [[0, 2, 4, 6], [1, 3, 5, 7]],
      boards: [[9, 10, 11, 17, 21], [13, 14, 15, 19, 23]],
      burns: [8, 12, 16, 18, 20, 22],
      total: 24,
    });
  });
});

describe("deck capacity (§4.4)", () => {
  it("9-handed DBO uses exactly 52 cards; a second run would not fit", () => {
    expect(cardsNeeded(VARIANTS.DBO, 9, 2, 1)).toBe(52);
    expect(deckFits(VARIANTS.DBO, 9, 2, 1)).toBe(true);
    expect(deckFits(VARIANTS.DBO, 9, 2, 2)).toBe(false);
    expect(cardsNeeded(VARIANTS.PIN, 9, 1, 1)).toBe(35);
  });

  it("newHand refuses a board override the deck cannot supply", () => {
    const seats = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((seat) => ({ seat, stack: 100 }));
    const r = newHand(CFG, { boards: 5 }, seats, 1, rngForDeck(canonicalDeck()));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("DECK_CAPACITY");
  });
});

describe("hole card deal order", () => {
  it("heads-up: the non-button seat receives the first card", () => {
    const order = canonicalDeck();
    // Put known cards at positions 0..3: 0 → seat 2 (non-button), 1 → seat 1 (button), 2 → seat 2, 3 → seat 1.
    const top: Card[] = ["As", "Kd", "Ah", "Kh"];
    const deck = [...top, ...order.filter((c) => !top.includes(c))];
    const { state } = start({ stacks: { 1: 100, 2: 100 }, button: 1, rng: rngForDeck(deck) });
    expect(state.seats.find((s) => s.seat === 2)!.holeCards).toEqual(["As", "Ah"]);
    expect(state.seats.find((s) => s.seat === 1)!.holeCards).toEqual(["Kd", "Kh"]);
  });

  it("3+ handed: starts left of the button and goes clockwise", () => {
    const top: Card[] = ["2c", "3c", "4c", "5c", "6c", "7c"];
    const deck = [...top, ...canonicalDeck().filter((c) => !top.includes(c))];
    const { state } = start({ stacks: { 1: 100, 3: 100, 5: 100 }, button: 5, rng: rngForDeck(deck) });
    expect(state.seats.map((s) => [s.seat, s.holeCards])).toEqual([
      [1, ["2c", "5c"]],
      [3, ["3c", "6c"]],
      [5, ["4c", "7c"]],
    ]);
  });

  it("burn cards never reach the board or any view", () => {
    const burns: Card[] = ["9h", "9d", "9c"];
    const rng = stackedRng({ seats: [1, 2, 3], button: 1, boards: [["2s", "3s", "4d", "5h", "Kc"]], burns });
    let { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1, rng });
    state = act(state, 1, "CALL");
    state = act(state, 2, "CALL");
    state = act(state, 3, "CHECK");
    for (let street = 0; street < 3; street++) for (const seat of [2, 3, 1]) state = act(state, seat, "CHECK");
    expect(state.boards).toEqual([["2s", "3s", "4d", "5h", "Kc"]]);
    for (const viewer of [1, 2, 3, null]) {
      const json = JSON.stringify(viewFor(state, viewer));
      for (const b of burns) expect(json).not.toContain(`"${b}"`);
    }
  });
});

describe("HandModifiers.boards overrides the variant's board count everywhere (§2.3)", () => {
  it("deals, evaluates and splits two boards in NLHE, odd chip to board 1", () => {
    const rng = stackedRng({
      seats: [1, 2, 3],
      button: 1,
      boardsCount: 2,
      holes: { 2: ["Ah", "Ad"], 3: ["Kh", "Kd"], 1: ["2c", "3d"] },
      boards: [
        ["As", "7c", "8d", "2s", "4c"],
        ["Ks", "7h", "8h", "2d", "9s"],
      ],
    });
    let { state } = start({ stacks: { 1: 100, 2: 100, 3: 100 }, button: 1, config: { ante: 1 }, modifiers: { boards: 2 }, rng });
    expect(state.boards).toHaveLength(2);
    state = act(state, 1, "FOLD");
    state = act(state, 2, "CALL");
    state = act(state, 3, "CHECK");
    for (let street = 0; street < 3; street++) for (const seat of [2, 3]) state = act(state, seat, "CHECK");
    expect(state.boards[0]).toEqual(["As", "7c", "8d", "2s", "4c"]);
    expect(state.boards[1]).toEqual(["Ks", "7h", "8h", "2d", "9s"]);
    // Pot 7 (3 antes + 2 + 2): board 1 half = 4 → seat 2 (trip aces); board 2 half = 3 → seat 3 (trip kings).
    expect(stacks(state)).toEqual({ 1: 99, 2: 101, 3: 100 });
    const portions = state.result!.pots[0]!.portions;
    expect(portions.map((p) => [p.board, p.amount, p.winners])).toEqual([
      [1, 4, [2]],
      [2, 3, [3]],
    ]);
  });
});
