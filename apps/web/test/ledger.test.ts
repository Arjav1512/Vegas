import type { LedgerView } from "@vegas/protocol";
import { describe, expect, it } from "vitest";
import { biggestPot, csvCell, csvFileName, describeEvent, formatDuration, formatNet, inFilter, ledgerCsv, sessionStart, settleSummary, timelineLine } from "../src/game/ledger";

const ledger: LedgerView = {
  rows: [
    { alias: "a", nickname: "Ana", seat: 1, buyIn: 100, rebuys: { count: 1, amount: 50 }, adjustments: 0, cashOut: 0, stack: 220, net: 70 },
    { alias: "b", nickname: "=Ben", seat: null, buyIn: 100, rebuys: { count: 0, amount: 0 }, adjustments: 20, cashOut: 50, stack: 0, net: -70 },
  ],
  totals: { buyIn: 200, rebuys: 50, adjustments: 20, cashOut: 50, stack: 220, net: 0 },
  jackpot: null,
  timeline: [
    { at: "2026-12-04T20:00:00.000Z", handNumber: 0, kind: "BUY_IN", alias: "a", nickname: "Ana", amount: 100, by: null, reason: null, detail: "1" },
    { at: "2026-12-04T20:05:00.000Z", handNumber: 3, kind: "ADJUSTMENT", alias: "b", nickname: "=Ben", amount: 20, by: "Ana", reason: 'Paid "cash", thanks', detail: null },
  ],
  final: true,
  settlement: [{ from: "b", fromNickname: "=Ben", to: "a", toNickname: "Ana", amount: 70, paid: false }],
  preview: null,
  hands: 3,
};

describe("ledger helpers", () => {
  it("formats nets with a sign", () => {
    expect([formatNet(1200), formatNet(-35), formatNet(0)]).toEqual(["+1,200", "−35", "0"]);
  });

  it("CSV cells: quoting, and formulas defused", () => {
    expect(csvCell("Ana")).toBe("Ana");
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell("@x")).toBe("'@x");
    expect(csvCell(-70)).toBe("-70");
    expect(csvCell(null)).toBe("");
  });

  it("CSV has players, the total row, the timeline and the settlement", () => {
    const csv = ledgerCsv(ledger, "Friday game");
    const lines = csv.trim().split("\r\n");
    expect(lines).toContain("Ana,100,1,50,0,0,220,70");
    expect(lines).toContain("'=Ben,100,0,0,20,50,0,-70");
    expect(lines).toContain("Total,200,1,50,20,50,220,0");
    expect(lines).toContain('2026-12-04T20:05:00.000Z,3,Stack adjusted,\'=Ben,20,Ana,"Paid ""cash"", thanks"');
    expect(lines).toContain("Settle up: from,To,Chips,Paid,Left");
    expect(lines).toContain("'=Ben,Ana,70,0,70");
    expect(lines[1]).toBe("Final (session ended)");
  });

  it("describes timeline events in words", () => {
    expect(describeEvent(ledger.timeline[1]!)).toBe('Ana adjusted =Ben\'s stack by +20 (Paid "cash", thanks)');
    expect(describeEvent(ledger.timeline[0]!)).toBe("Ana bought in for 100");
  });

  it("file name", () => {
    expect(csvFileName("Friday Game!", new Date("2026-12-04T22:00:00Z"))).toBe("vegas-ledger-friday-game-2026-12-04.csv");
    expect(csvFileName("🂡", new Date("2026-12-04T22:00:00Z"))).toBe("vegas-ledger-table-2026-12-04.csv");
  });
});

describe("ledger timeline and settle-up (P8, P9)", () => {
  const ev = (kind: LedgerView["timeline"][number]["kind"], extra: Partial<LedgerView["timeline"][number]> = {}) => ({ at: "2026-12-04T22:41:00.000Z", handNumber: 48, kind, alias: "m", nickname: "Maya", amount: 0, by: null, reason: null, detail: null, ...extra });
  it("rows in the design's words, naming you", () => {
    expect(timelineLine(ev("HAND_WON", { amount: 240, detail: "Three kings" }), "a").text).toBe("Hand #48 · Maya won 240 with three kings");
    expect(timelineLine(ev("REBUY", { alias: "l", nickname: "Leo", amount: 200, by: "you" }), "a")).toEqual({ icon: "plus", text: "Leo added chips · approved by you", amount: "+200" });
    expect(timelineLine(ev("BOUNTY", { alias: "a", nickname: "Ana", amount: 35 }), "a")).toEqual({ icon: "spark", text: "7-2 bounty · you won it", amount: "+35" });
    expect(timelineLine(ev("LEVEL_UP", { alias: "", nickname: "", amount: 2, detail: "2/4" }), "a").text).toBe("Level 2 · blinds 2/4");
    expect(timelineLine(ev("SEAT_REQUESTED", { nickname: "Kabir", detail: "4" }), "a").text).toBe("Kabir asked for seat 4");
    expect(timelineLine(ev("SESSION_STARTED", { alias: "", nickname: "", detail: "NLH 1/2" }), "a").text).toBe("Session started · NLH 1/2");
  });
  it("filters: chips, hands, seats", () => {
    expect([inFilter(ev("REBUY"), "chips"), inFilter(ev("REBUY"), "hands"), inFilter(ev("HAND_WON"), "hands"), inFilter(ev("SEAT_REQUESTED"), "seats"), inFilter(ev("BUY_IN"), "seats")]).toEqual([true, false, true, true, true]);
  });
  it("copy summary", () => {
    expect(settleSummary("Friday Night", [{ fromNickname: "Ollie", toNickname: "Raj", amount: 302, paid: true }, { fromNickname: "Nina", toNickname: "Maya", amount: 56, paid: false }], false)).toBe("Friday Night · settle up (so far)\nOllie pays Raj 302 (paid)\nNina pays Maya 56\nPlay chips only.");
    expect(settleSummary("Friday Night", [{ fromNickname: "Priya", toNickname: "Maya", amount: 204, paid: false, paidAmount: 100 }], true)).toBe("Friday Night · settle up\nPriya pays Maya 204 (100 paid, 104 left)\nPlay chips only.");
  });
});

describe("session summary (P1, P7, P14)", () => {
  it("length from the SESSION_STARTED row; biggest pot by hand", () => {
    const l = { ...ledger, timeline: [{ at: "2026-12-04T20:27:00.000Z", handNumber: 0, kind: "SESSION_STARTED" as const, alias: "", nickname: "", amount: 0, by: null, reason: null, detail: "NLH 1/2" }, { at: "2026-12-04T21:40:00.000Z", handNumber: 30, kind: "HAND_WON" as const, alias: "a", nickname: "Ana", amount: 400, by: null, reason: null, detail: null }, { at: "2026-12-04T21:40:00.000Z", handNumber: 30, kind: "HAND_WON" as const, alias: "b", nickname: "Ben", amount: 312, by: null, reason: null, detail: null }] };
    expect(formatDuration(Date.parse("2026-12-04T22:41:00.000Z") - sessionStart(l)!)).toBe("2h 14m");
    expect(formatDuration(14 * 60_000)).toBe("14m");
    expect(biggestPot(l)).toBe(712);
    expect(sessionStart(null)).toBeNull();
  });
});
