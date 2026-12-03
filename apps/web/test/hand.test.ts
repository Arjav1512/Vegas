import type { TableView } from "@vegas/protocol";
import { describe, expect, it } from "vitest";
import { boardRows, boardWinner, resultLines, ritVoteLines, secondsLeft, visibleCards } from "../src/game/hand";

type Hand = NonNullable<TableView["hand"]>;
const seat = (n: number, o: Partial<Hand["seats"][number]> = {}) => ({ seat: n, stack: 100, streetContribution: 0, folded: false, allIn: false, lastAction: null, cardCount: 2, cards: null, shown: false, mucked: false, shownCards: [], hasDiscarded: false, discarded: null, ...o });
const hand = (o: Partial<Hand>): Hand => ({ variant: "NLHE", street: "RIVER", status: "POST_HAND", button: 1, sbSeat: 1, bbSeat: 2, boards: [["As", "Kd", "2c"]], currentBet: 0, potTotal: 0, pots: [], toAct: null, seats: [seat(1), seat(2)], result: null, secondRun: null, rabbit: null, bombPot: false, bounty: null, ...o });
const view = (h: Hand, extra: Partial<TableView> = {}) =>
  ({ hand: h, seats: [1, 2].map((s) => ({ seat: s, player: { nickname: s === 1 ? "Ana" : "Ben" } })), rit: null, ...extra }) as unknown as TableView;

describe("hand display", () => {
  it("one board: no label; rabbit cards fill the rest", () => {
    expect(boardRows(hand({ rabbit: [["9h", "Td"]] }))).toEqual([{ key: "0-0", label: "", cards: ["As", "Kd", "2c"], rabbit: ["9h", "Td"] }]);
  });
  it("run it twice on two boards: four labelled rows", () => {
    const rows = boardRows(hand({ boards: [["As"], ["Kd"]], secondRun: [["As", "2h"], ["Kd", "3h"]] }));
    expect(rows.map((r) => r.label)).toEqual(["Run 1 · Board 1", "Run 1 · Board 2", "Run 2 · Board 1", "Run 2 · Board 2"]);
  });
  it("result lines name runs and boards, the bounty and the jackpot drop", () => {
    const h = hand({
      boards: [["As"], ["Kd"]],
      bounty: { winner: 2, total: 40 },
      result: {
        endedBy: "SHOWDOWN",
        runs: 1,
        jackpotDrop: 2,
        reveals: [],
        mucks: [],
        pots: [{ index: 0, amount: 20, portions: [{ run: 1, board: 1, amount: 10, winners: [1], shares: [], handName: "Flush, ace high" }, { run: 1, board: 2, amount: 10, winners: [1, 2], shares: [], handName: "Pair of kings" }] }],
      },
    });
    expect(resultLines(view(h))).toEqual(["Ana wins the pot (board 1): 10 with flush, ace high", "Ana and Ben split the pot (board 2): 10 with pair of kings", "7-2 bounty: Ben collects 40", "2 to the bad beat jackpot"]);
  });
  it("each board's winner, for two boards", () => {
    const h = hand({
      boards: [["As"], ["Kd"]],
      result: { endedBy: "SHOWDOWN", runs: 1, jackpotDrop: 0, reveals: [], mucks: [], pots: [{ index: 0, amount: 20, portions: [{ run: 1, board: 1, amount: 10, winners: [1], shares: [], handName: null }, { run: 1, board: 2, amount: 10, winners: [1, 2], shares: [], handName: null }] }] },
    });
    expect([boardWinner(view(h), 0, 0), boardWinner(view(h), 0, 1)]).toEqual(["Ana wins", "Ana and Ben split"]);
    expect(boardWinner(view(hand({})), 0, 0)).toBeNull();
    expect(secondsLeft(10_500, 1_000)).toBe(10);
  });
  it("run-it-twice votes in words", () => {
    const v = view(hand({}), { rit: { deadline: 0, votes: [{ seat: 1, vote: true }, { seat: 2, vote: null }] } });
    expect(ritVoteLines(v)).toEqual([
      { name: "Ana", text: "wants to run it twice" },
      { name: "Ben", text: "deciding…" },
    ]);
  });
  it("shown cards: some face up, the rest face down", () => {
    expect(visibleCards(seat(2, { shownCards: ["Ah"] }))).toEqual(["Ah", null]);
    expect(visibleCards(seat(2))).toBeNull();
    expect(visibleCards(seat(2, { cards: ["Ah", "Kd"] }))).toEqual(["Ah", "Kd"]);
  });
});
