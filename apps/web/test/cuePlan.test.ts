import { CONFIG, HAND_EXTRA, VIEW_EXTRA, YOU } from "./fixtures";
import type { Cue, TableView } from "@vegas/protocol";
import { describe, expect, it } from "vitest";
import { betPoint, planCues, POT_POINT, winningCards } from "../src/lib/cuePlan";
import { parsePrefs, speedFactor } from "../src/lib/prefs";

const positions = new Map([
  [1, { x: 50, y: 96 }],
  [2, { x: 50, y: 3 }],
]);

function view(patch: { handNumber?: number; cues?: Cue[]; bets?: Record<number, number>; boards?: string[][]; result?: NonNullable<TableView["hand"]>["result"] }): TableView {
  const bets = patch.bets ?? {};
  return {
    protocolVersion: 1,
    tableId: "tbl_x",
    name: "t",
    config: CONFIG,
    status: "RUNNING",
    started: true,
    handNumber: patch.handNumber ?? 1,
    nextHandAt: null,
    you: YOU,
    requests: [],
    players: [],
    paused: false,
    pausedAt: null,
    jackpotHit: null,
    chipRequests: [],
    pausePending: false,
    ended: false,
    canShuffle: false,
    seats: [],
    hand: {
      variant: "NLHE",
      street: "PREFLOP",
      status: "BETTING",
      button: 1,
      sbSeat: 1,
      bbSeat: 2,
      boards: patch.boards ?? [[]],
      currentBet: 2,
      potTotal: 3,
      pots: [],
      toAct: 1,
      seats: [1, 2].map((seat) => ({ seat, stack: 100, streetContribution: bets[seat] ?? 0, folded: false, allIn: false, lastAction: null, cardCount: 2, cards: null, shown: false, mucked: false, shownCards: [], hasDiscarded: false, discarded: null })),
      result: patch.result ?? null,
      ...HAND_EXTRA,
    },
    ...VIEW_EXTRA,
    turn: null,
    legal: null,
    canStart: false,
    cues: patch.cues ?? [],
  };
}

describe("planCues", () => {
  it("deals two cards to each seat from the dealer, then shows hole cards", () => {
    const p = planCues(null, view({ cues: [{ kind: "HAND_STARTED", button: 1, seats: [1, 2] }] }), positions, 1);
    expect(p.flights.filter((f) => f.kind === "card")).toHaveLength(4);
    expect(p.sounds.filter((s) => s.name === "deal")).toHaveLength(4);
    expect(p.flights[0]!.to).toEqual(positions.get(2)); // first card goes left of the button
    expect(p.seatCardDelays[1]).toBeGreaterThan(p.seatCardDelays[2]!);
    expect(p.revealed).toEqual([]); // dealt, not revealed
    // #2 tokens: deal 260 with the card ease, 60 ms between cards (stagger.dealCard).
    expect(p.flights.slice(0, 2).map((f) => [f.at, f.duration, f.ease])).toEqual([
      [0, 260, "enter"],
      [60, 260, "enter"],
    ]);
  });

  it("slides a raise from the seat to its bet spot with the amount added", () => {
    const prev = view({ bets: { 1: 1, 2: 2 } });
    const next = view({ bets: { 1: 6, 2: 2 }, cues: [{ kind: "ACTION", seat: 1, action: "RAISE", amount: 6, allIn: false, timeout: false }] });
    const p = planCues(prev, next, positions, 1);
    expect(p.flights).toEqual([{ kind: "chips", from: positions.get(1), to: betPoint(positions.get(1)!, true, "landscape"), at: 0, duration: 200, ease: "standard", amount: 5 }]);
    expect(p.sounds.map((s) => s.name)).toEqual(["raise"]);
    expect(p.folds).toEqual([]);
  });

  it("a bet settles as its chips land, a raise harder; an all in pushes three chips (owner, 2026-12-20)", () => {
    const act = (action: "CALL" | "RAISE", allIn: boolean) => planCues(view({ bets: { 1: 1, 2: 2 } }), view({ bets: { 1: 6, 2: 2 }, cues: [{ kind: "ACTION", seat: 1, action, amount: 6, allIn, timeout: false }] }), positions, 1);
    expect(act("CALL", false).lands).toEqual([{ seat: 1, at: 200, strong: false }]);
    expect(act("RAISE", false).lands).toEqual([{ seat: 1, at: 200, strong: true }]);
    const all = act("RAISE", true);
    expect(all.lands).toEqual([{ seat: 1, at: 280, strong: true }]); // with the last chip
    expect(all.flights.map((f) => [f.at, f.duration])).toEqual([[0, 200], [40, 200], [80, 200]]);
    expect(all.total).toBe(act("CALL", false).total); // the server's times don't change
    const check = planCues(view({}), view({ cues: [{ kind: "ACTION", seat: 2, action: "CHECK", amount: null, allIn: false, timeout: false }] }), positions, 1);
    expect(check.lands).toEqual([]);
  });

  it("marks folding seats so their cards can animate away", () => {
    const p = planCues(view({}), view({ cues: [{ kind: "ACTION", seat: 2, action: "FOLD", amount: null, allIn: false, timeout: false }] }), positions, 1);
    expect(p.folds).toEqual([2]);
    expect(p.sounds.map((s) => s.name)).toEqual(["fold"]);
    // #7 the opponent's card backs fly to the centre (m 200, exit); your own fold animates in the console.
    expect(p.flights).toEqual([{ kind: "card", from: positions.get(2), to: POT_POINT, at: 0, duration: 200, ease: "exit" }]);
    const mine = planCues(view({}), view({ cues: [{ kind: "ACTION", seat: 1, action: "FOLD", amount: null, allIn: false, timeout: false }] }), positions, 1);
    expect(mine.flights).toEqual([]);
  });

  it("returns an uncalled bet, then sweeps the remaining bets into the pot, then deals the flop", () => {
    const prev = view({ bets: { 1: 100, 2: 2 }, boards: [[]] });
    const next = view({
      boards: [["Ah", "Kd", "7c"]],
      cues: [
        { kind: "ACTION", seat: 2, action: "CALL", amount: 48, allIn: true, timeout: false },
        { kind: "UNCALLED", seat: 1, amount: 50 },
        { kind: "COLLECT" },
        { kind: "STREET", street: "FLOP", run: 1, board: 1, count: 3 },
      ],
    });
    const p = planCues(prev, next, positions, 1);
    const kinds = p.sounds.map((s) => s.name);
    expect(kinds).toEqual(["allIn", "chips", "sweep", "flip", "flip", "flip"]); // the call is all-in
    const collect = p.flights.filter((f) => f.to === POT_POINT);
    expect(collect.map((f) => f.amount).sort()).toEqual([50, 50]); // 100 - 50 back, and 2 + 48
    expect(p.labels[0]).toMatchObject({ text: "+50 back", tone: "return" });
    expect(p.boardDelays.Ah!).toBeLessThan(p.boardDelays.Kd!);
    expect(p.boardDelays.Ah!).toBeGreaterThan(collect[0]!.at);
    // #3 the gather: l 320, 40 ms between seats, and the pot counts up over it.
    expect(collect.map((f) => f.duration)).toEqual([320, 320]);
    expect(collect[1]!.at - collect[0]!.at).toBe(40);
    expect(p.collect).toMatchObject({ at: collect[0]!.at, duration: 360 });
    expect(p.collect!.to).toBeGreaterThan(p.collect!.from); // the pot counts up over the gather
    // #1 flop cards 90 ms apart (stagger.flop).
    expect(p.boardDelays.Kd! - p.boardDelays.Ah!).toBe(90);
  });

  it("awards each share with three chips, a counting stack and one win sound (no floating label)", () => {
    const next = view({ cues: [{ kind: "AWARD", pot: 0, run: 1, board: 1, shares: [{ seat: 1, amount: 4 }, { seat: 2, amount: 3 }] }] });
    const p = planCues(null, next, positions, 1);
    expect(p.labels).toEqual([]);
    expect(p.flights.filter((f) => f.to === positions.get(1)).map((f) => [f.at, f.duration])).toEqual([
      [0, 420],
      [40, 420],
      [80, 420],
    ]);
    expect(p.awards).toEqual([
      { seat: 1, amount: 4, at: 0, duration: 500 },
      { seat: 2, amount: 3, at: 0, duration: 500 },
    ]);
    expect(p.sounds.filter((s) => s.name === "win")).toHaveLength(1);
  });

  it("scales with animation speed, and drops all motion when off (sounds still play)", () => {
    const next = view({ cues: [{ kind: "HAND_STARTED", button: 1, seats: [1, 2] }] });
    const fast = planCues(null, next, positions, speedFactor("fast"));
    const normal = planCues(null, next, positions, 1);
    expect(fast.total).toBeLessThan(normal.total);
    const off = planCues(null, next, positions, speedFactor("off"));
    expect(off.flights).toEqual([]);
    expect(off.total).toBe(0);
    expect(off.reduced).toBe(true);
    expect(normal.reduced).toBe(false);
    expect(off.sounds).toHaveLength(4);
  });
});

describe("winningCards", () => {
  it("collects the best five of every winner on the board they won, and marks shown losers", () => {
    const v = view({
      result: {
        endedBy: "SHOWDOWN",
        pots: [{ index: 0, amount: 10, portions: [{ run: 1, board: 1, amount: 10, winners: [2], shares: [{ seat: 2, amount: 10 }], handName: "Pair of aces" }] }],
        reveals: [
          { seat: 1, cards: ["2c", "3d"], handNames: ["High card, king"], bestCards: [["Kc", "Qd", "9h", "5s", "3d"]] },
          { seat: 2, cards: ["Ah", "Ad"], handNames: ["Pair of aces"], bestCards: [["Ah", "Ad", "Kc", "Qd", "9h"]] },
        ],
        mucks: [],
        runs: 1,
        jackpotDrop: 0,
      },
    });
    const w = winningCards(v);
    expect([...w.winners]).toEqual([2]);
    expect([...w.losers]).toEqual([1]);
    expect([...w.cards].sort()).toEqual(["Ad", "Ah", "Kc", "Qd", "9h"].sort());
  });
});

describe("prefs", () => {
  it("defaults sound on at 70% (RQ-58), shortcuts on, and motion off when the system asks for reduced motion", () => {
    expect(parsePrefs(null, false)).toMatchObject({ sound: true, volume: 0.7, shortcuts: true, largeIndex: false });
    expect(parsePrefs(null, true).animation).toBe("off");
    // Your-turn alert (P4): on by default; a stored choice is kept; junk falls back.
    expect(parsePrefs(null, false).turnAlert).toBe(true);
    expect(parsePrefs(JSON.stringify({ turnAlert: false }), false).turnAlert).toBe(false);
    expect(parsePrefs(JSON.stringify({ turnAlert: "no" }), false).turnAlert).toBe(true);
    expect(parsePrefs(null, false).animation).toBe("normal");
  });
  it("ignores corrupted or out-of-range stored values", () => {
    expect(parsePrefs("{bad", false)).toEqual(parsePrefs(null, false));
    expect(parsePrefs(JSON.stringify({ volume: 7, animation: "warp", sound: false }), false)).toMatchObject({ volume: 0.7, animation: "normal", sound: false, shortcuts: true });
  });
});
