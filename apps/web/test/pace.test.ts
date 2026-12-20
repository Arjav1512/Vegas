// Pacing on the web side (owner, 2026-12-20): the server's pauses are long enough for the animations it times, and the
// table shows the rest after an action, a clock that hasn't started, and the showdown before its result.
import { CONFIG, HAND_EXTRA, VIEW_EXTRA, YOU } from "./fixtures";
import { cuesMs, MOTION_MS, PACE_TIMES, PACES, RUNOUT_PAUSE_MS, type Cue, type TableView } from "@vegas/protocol";
import { describe, expect, it } from "vitest";
import { NOW, SCREENS } from "../src/dev/fixtures";
import { consoleMode, facingLine, potModel, restLine, seatModel, turnClock } from "../src/game/tableModel";
import { planCues } from "../src/lib/cuePlan";
import { TOKENS } from "../src/styles/tokens";

const s6b = SCREENS.S6bPreActionsBet!.view;

describe("the server's times and the animations agree", () => {
  it("the shared durations are the motion tokens", () => {
    const d = TOKENS.motion.duration;
    const st = TOKENS.motion.stagger;
    expect(MOTION_MS).toEqual({ deal: d.deal, flip: d.flip, bet: d.m, gather: d.l, blind: d.s, award: d.chips, perHoleCard: st.dealCard, perFlopCard: st.flop, perChip: st.chip });
    expect(d.runoutPause).toBe(RUNOUT_PAUSE_MS);
  });

  const seats = (bets: readonly number[]): TableView => ({ ...(view([]) as TableView), hand: { ...view([]).hand!, seats: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((seat) => ({ seat, stack: 100, streetContribution: bets.includes(seat) ? 10 : 0, folded: false, allIn: false, lastAction: null, cardCount: 2, cards: null, shown: false, mucked: false, shownCards: [], hasDiscarded: false, discarded: null })) } });
  function view(cues: readonly Cue[], boards: string[][] = [[]]): TableView {
    return { protocolVersion: 1, tableId: "tbl_x", name: "t", config: CONFIG, status: "RUNNING", started: true, handNumber: 1, nextHandAt: null, you: YOU, requests: [], players: [], paused: false, pausedAt: null, jackpotHit: null, chipRequests: [], pausePending: false, ended: false, canShuffle: false, seats: [], hand: { variant: "NLHE", street: "FLOP", status: "BETTING", button: 1, sbSeat: 1, bbSeat: 2, boards, currentBet: 0, potTotal: 3, pots: [], toAct: 1, seats: [], result: null, ...HAND_EXTRA }, ...VIEW_EXTRA, turn: null, legal: null, canStart: false, cues: [...cues] };
  }
  const positions = new Map([1, 2, 3, 4, 5, 6, 7, 8, 9].map((s) => [s, { x: 10 * s, y: 10 }]));

  it.each([2, 3, 6, 9])("%i players: the browser finishes the deal, the gather and every street exactly when the server thinks", (n) => {
    const who = Array.from({ length: n }, (_, i) => i + 1);
    const deal: Cue[] = [{ kind: "HAND_STARTED", button: 1, seats: who }, { kind: "BLIND", seat: 1, amount: 1, dead: false }, { kind: "BLIND", seat: 2, amount: 2, dead: false }];
    expect(planCues(null, view(deal), positions, 1).total).toBe(cuesMs(deal, 0));
    for (const boards of [[["Ah", "Kd", "7c"]], [["Ah", "Kd", "7c"], ["2s", "3s", "4s"]]]) {
      const flop: Cue[] = [{ kind: "UNCALLED", seat: 1, amount: 3 }, { kind: "COLLECT" }, ...boards.map((_, i): Cue => ({ kind: "STREET", street: "FLOP", run: 1, board: i + 1, count: 3 }))];
      expect(planCues(seats(who), view(flop, boards), positions, 1).total).toBe(cuesMs(flop, n));
    }
    const turn: Cue[] = [{ kind: "STREET", street: "TURN", run: 1, board: 1, count: 1 }];
    expect(planCues(seats([]), view(turn, [["Ah"]]), positions, 1).total).toBe(cuesMs(turn, 0));
  });

  it("hands turn up one after the other, with the pace's pause between them", () => {
    const cues: Cue[] = [1, 2, 3].map((seat) => ({ kind: "REVEAL", seat }));
    const plan = planCues(seats([]), view(cues), positions, 1);
    expect([1, 2, 3].map((s) => plan.seatCardDelays[s])).toEqual([0, 800, 1600]);
    expect(plan.total).toBe(cuesMs(cues, 0));
  });

  it("every pace gives each bet time to land, each street time to be dealt and looked at, and players' seeds time to arrive", () => {
    for (const p of PACES) {
      const t = PACE_TIMES[p];
      for (const ms of [t.fold, t.check, t.call, t.raise]) expect(ms).toBeGreaterThanOrEqual(MOTION_MS.bet);
      // A double-board flop is the longest street; then at least 0.2 s to look (0.7 s for one board).
      expect(t.street - cuesMs([{ kind: "STREET", street: "FLOP", run: 1, board: 1, count: 3 }], 0)).toBeGreaterThanOrEqual(700);
      expect(t.street - 2 * cuesMs([{ kind: "STREET", street: "FLOP", run: 1, board: 1, count: 3 }], 0)).toBeGreaterThanOrEqual(0);
      expect(Math.min(t.next, t.nextFold)).toBeGreaterThan(2000); // FAIRNESS_REVEAL_MS
    }
    expect([PACE_TIMES.FAST, PACE_TIMES.NORMAL, PACE_TIMES.RELAXED].map((t) => t.raise)).toEqual([600, 1000, 1500]);
  });
});

describe("the rest after an action", () => {
  const rest = (seat: number, lastAction: string, streetContribution: number, folded = false): TableView => ({
    ...s6b,
    turn: null,
    hand: { ...s6b.hand!, toAct: null, acted: seat, seats: s6b.hand!.seats.map((s) => (s.seat === seat ? { ...s, lastAction, streetContribution, folded } : s)) },
  });

  it("the player who acted stays lit, without a clock; nobody else is", () => {
    const v = rest(6, "RAISE", 60);
    expect(seatModel(v, 6, NOW)).toMatchObject({ state: "in", lit: true, secondsLeft: 0 });
    expect(seatModel(v, 8, NOW)).toMatchObject({ state: "in", lit: false });
    expect(seatModel(s6b, 8, NOW)).toMatchObject({ state: "acting", lit: true });
    // A folded player has nothing to light up.
    expect(seatModel(rest(6, "FOLD", 0, true), 6, NOW)).toMatchObject({ state: "folded", lit: false });
  });

  it("the console says what just happened, in words, yours too", () => {
    expect(restLine(rest(6, "RAISE", 60))).toBe("Maya raises to 60");
    expect(restLine(rest(6, "BET", 20))).toBe("Maya bets 20");
    expect(restLine(rest(6, "CHECK", 0))).toBe("Maya checks");
    expect(restLine(rest(6, "CALL", 20))).toBe("Maya calls");
    expect(restLine(rest(6, "FOLD", 0, true))).toBe("Maya folds");
    expect(restLine(rest(6, "ALL_IN", 356))).toBe("Maya is all in for 356");
    expect(restLine(rest(1, "BET", 20))).toBe("You bet 20");
    expect(restLine(s6b)).toBe("");
    expect(facingLine(s6b)).toBe("Maya bet 20.");
  });

  it("an older server that doesn't rest changes nothing", () => {
    const { acted: _, ...hand } = { ...s6b.hand!, acted: null };
    expect(seatModel({ ...s6b, hand }, 6, NOW)).toMatchObject({ state: "in", lit: false });
  });
});

describe("a clock that hasn't started yet", () => {
  it("shows the full time while the cards are dealt, never more", () => {
    const v = { ...s6b, turn: { ...s6b.turn!, deadline: NOW + 30_000 + 1060 } };
    expect(turnClock(v, NOW)).toEqual({ seconds: 30, total: 30 });
    expect(turnClock(v, NOW + 1060 + 12_000)).toEqual({ seconds: 18, total: 30 });
  });
});

describe("the showdown, before its result", () => {
  const base = SCREENS.H1Showdown!.view;
  const showdown: TableView = { ...base, nextHandAt: null, hand: { ...base.hand!, status: "SHOWDOWN", result: null } };

  it("shows the hands and the pot, and nobody as the winner", () => {
    expect(seatModel(showdown, 6, NOW)).toMatchObject({ state: "showdown", cards: ["Ah", "6h"], result: "show", pill: undefined });
    expect(potModel(showdown)).toMatchObject({ label: "Pot", tone: "pot", hand: undefined });
    expect(consoleMode(showdown)).toBe("showdown");
  });

  it("a player who folded keeps their folded console", () => {
    const v: TableView = { ...showdown, hand: { ...showdown.hand!, seats: showdown.hand!.seats.map((s) => (s.seat === 1 ? { ...s, folded: true } : s)) } };
    expect(consoleMode(v)).toBe("folded");
  });
});
