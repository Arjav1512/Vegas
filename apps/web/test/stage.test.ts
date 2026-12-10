// QA-12: on a short phone the header and console keep their designed size and only the table area shrinks.
import { describe, expect, it } from "vitest";
import { fitStage, MIN_TABLE_SCALE } from "../src/table/counter/useStage";

const CONSOLE_H = 330;
const TABLE_H = 481 - 56;

describe("fitStage on a phone", () => {
  it("a full-size phone (390 x 844) is the designed stage: both layers at scale 1", () => {
    const fit = fitStage(390, 844, false);
    expect(fit.split).toEqual({ chrome: { scale: 1, left: 0, top: 0, height: 844, bottom: 24 }, table: { scale: 1, left: 0, top: 0 } });
  });

  it("a taller or wider phone scales both layers together, as before", () => {
    const fit = fitStage(430, 932, false);
    expect(fit.scale).toBeGreaterThan(1);
    expect(fit.split!.chrome.scale).toBe(fit.scale);
    expect(fit.split!.table).toEqual({ scale: fit.scale, left: fit.left, top: fit.top });
  });

  it("an iPhone in Safari (390 x 664): the console stays at scale 1, 8 from the bottom; the table fits above it", () => {
    const { split } = fitStage(390, 664, false);
    expect(split!.chrome).toEqual({ scale: 1, left: 0, top: 0, height: 664, bottom: 8 });
    const consoleTop = 664 - 8 - CONSOLE_H;
    // The table area (56 to 481 on the stage) ends 9 above the console.
    expect(split!.table.top + 481 * split!.table.scale).toBeCloseTo(consoleTop - 9);
    expect(split!.table.top + 56 * split!.table.scale).toBeCloseTo(56);
    expect(split!.table.scale).toBeCloseTo((consoleTop - 9 - 56) / TABLE_H);
  });

  it("375 x 600: the console still at scale 1 (centred: the 390 stage overhangs by 7.5 each side), the table smaller", () => {
    const { split } = fitStage(375, 600, false);
    expect(split!.chrome.scale).toBe(1);
    expect(split!.chrome.left).toBe(-7.5);
    expect(split!.table.scale).toBeGreaterThanOrEqual(MIN_TABLE_SCALE);
    expect(split!.table.scale).toBeLessThan(0.5);
  });

  it("the gap under the console shrinks from 24 to 8 before the table does", () => {
    expect(fitStage(390, 836, false).split!.chrome.bottom).toBe(16);
    expect(fitStage(390, 828, false).split!.chrome.bottom).toBe(8);
  });

  it("narrower than the console (360 wide) the console fits the width", () => {
    const { split } = fitStage(360, 780, false);
    expect(split!.chrome.scale).toBeCloseTo(360 / 374);
  });

  it("a phone held sideways (844 x 390) has no room for the table beside a full-size console: the whole stage scales", () => {
    const fit = fitStage(844, 390, false);
    expect(fit.split!.chrome.scale).toBe(fit.scale);
    expect(fit.split!.table.scale).toBe(fit.scale);
  });

  it("desktop has no split", () => {
    expect(fitStage(1440, 900, false).split).toBeUndefined();
  });
});
