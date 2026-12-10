// QA-12 (owner, 2026-12-10): on a short phone the gap under the console shrinks first, then the console compresses
// (no target shrinks: it never scales below 1), then the table shrinks; a narrow phone reflows the console to its width.
import { describe, expect, it } from "vitest";
import { CONSOLE_SQUEEZE_MAX, fitStage, heroCardsCentre, MIN_TABLE_SCALE } from "../src/table/counter/useStage";

const TABLE_TOP = 80;
const TABLE_BOTTOM = 481;

/** The console's top in window pixels. */
function consoleTop(split: NonNullable<ReturnType<typeof fitStage>["split"]>): number {
  const c = split.chrome;
  return c.top + (c.height - c.bottom - (330 - c.squeeze)) * c.scale;
}

describe("fitStage on a phone", () => {
  it("a full-size phone (390 x 844) is the designed stage: both layers at scale 1, nothing squeezed", () => {
    const { split } = fitStage(390, 844, false);
    expect(split!.chrome).toMatchObject({ scale: 1, left: 0, top: 0, width: 390, height: 844, bottom: 24, consoleWidth: 374, squeeze: 0 });
    expect(split!.table).toEqual({ scale: 1, left: 0, top: 0 });
    expect(split!.hero).toEqual({ x: 88, y: 548 });
  });

  it("a taller or wider phone scales both layers together, as before", () => {
    const fit = fitStage(430, 932, false);
    expect(fit.scale).toBeGreaterThan(1);
    expect(fit.split!.chrome.scale).toBe(fit.scale);
    expect(fit.split!.table).toEqual({ scale: fit.scale, left: fit.left, top: fit.top });
  });

  it("the gap under the console goes first (24 to 8), then the console's spacing, then the table", () => {
    const at = (h: number) => fitStage(390, h, false).split!;
    expect(at(836).chrome).toMatchObject({ bottom: 16, squeeze: 0 });
    expect(at(828).chrome).toMatchObject({ bottom: 8, squeeze: 0 });
    expect(at(818).chrome).toMatchObject({ bottom: 8, squeeze: 10 });
    expect(at(798).chrome.squeeze).toBe(CONSOLE_SQUEEZE_MAX);
    expect(at(798).table.scale).toBe(1);
    expect(at(700).table.scale).toBeLessThan(1);
  });

  for (const [w, h] of [
    [390, 664],
    [375, 600],
    [360, 640],
  ] as const) {
    it(`${w} x ${h}: the console at scale 1, fully squeezed, inside the window; the table fits between header and console`, () => {
      const { split } = fitStage(w, h, false);
      const c = split!.chrome;
      expect(c.scale).toBe(1);
      expect(c.squeeze).toBe(CONSOLE_SQUEEZE_MAX);
      expect(c.width).toBe(Math.min(390, w));
      expect(c.consoleWidth).toBe(Math.min(374, w - 8));
      expect(consoleTop(split!) + 300).toBeCloseTo(h - 8);
      const t = split!.table;
      expect(t.scale).toBeGreaterThanOrEqual(MIN_TABLE_SCALE);
      expect(t.top + TABLE_TOP * t.scale).toBeGreaterThanOrEqual(56 - 1e-9);
      expect(t.top + TABLE_BOTTOM * t.scale).toBeLessThanOrEqual(consoleTop(split!) - 9 + 1e-9);
      expect(t.left).toBeGreaterThanOrEqual(0);
    });
  }

  it("the table at 375 x 600 is bigger than with the console unsqueezed (0.46): 0.57", () => {
    expect(fitStage(375, 600, false).split!.table.scale).toBeCloseTo(227 / 401);
  });

  it("the hero point is where your cards are in the console, in the table layer's pixels", () => {
    for (const [w, h] of [
      [390, 664],
      [375, 600],
      [360, 640],
    ] as const) {
      const s = fitStage(w, h, false).split!;
      const cards = heroCardsCentre(s.chrome.squeeze);
      const real = { x: s.chrome.left + ((s.chrome.width - s.chrome.consoleWidth) / 2 + cards.x) * s.chrome.scale, y: consoleTop(s) + cards.y * s.chrome.scale };
      expect(s.table.left + s.hero.x * s.table.scale).toBeCloseTo(real.x);
      expect(s.table.top + s.hero.y * s.table.scale).toBeCloseTo(real.y);
    }
  });

  it("the action banner sits 6 px under the header, whatever the table's scale", () => {
    const s = fitStage(375, 600, false).split!;
    expect(s.table.top + s.bannerTop * s.table.scale).toBeCloseTo(62);
  });

  it("a phone held sideways (844 x 390) has no room for the table beside the console: the whole stage scales", () => {
    const fit = fitStage(844, 390, false);
    expect(fit.split!.chrome.scale).toBe(fit.scale);
    expect(fit.split!.table.scale).toBe(fit.scale);
  });

  it("desktop has no split", () => {
    expect(fitStage(1440, 900, false).split).toBeUndefined();
  });
});
