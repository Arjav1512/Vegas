import type { LedgerView } from "@vegas/protocol";
import { describe, expect, it } from "vitest";
import { csvCell, csvFileName, describeEvent, formatNet, ledgerCsv } from "../src/game/ledger";

const ledger: LedgerView = {
  rows: [
    { alias: "a", nickname: "Ana", seat: 1, buyIn: 100, rebuys: { count: 1, amount: 50 }, adjustments: 0, cashOut: 0, stack: 220, net: 70 },
    { alias: "b", nickname: "=Ben", seat: null, buyIn: 100, rebuys: { count: 0, amount: 0 }, adjustments: 20, cashOut: 50, stack: 0, net: -70 },
  ],
  totals: { buyIn: 200, rebuys: 50, adjustments: 20, cashOut: 50, stack: 220, net: 0 },
  jackpot: null,
  timeline: [
    { at: "2026-12-04T20:00:00.000Z", handNumber: 0, kind: "BUY_IN", alias: "a", nickname: "Ana", amount: 100, by: null, reason: null },
    { at: "2026-12-04T20:05:00.000Z", handNumber: 3, kind: "ADJUSTMENT", alias: "b", nickname: "=Ben", amount: 20, by: "Ana", reason: 'Paid "cash", thanks' },
  ],
  final: true,
  settlement: [{ from: "b", fromNickname: "=Ben", to: "a", toNickname: "Ana", amount: 70 }],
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
    expect(lines).toContain("'=Ben,Ana,70");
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
