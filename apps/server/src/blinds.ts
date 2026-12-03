/**
 * Rising blind levels (host setting): pure. Each level multiplies the table's base blinds and ante by a fixed
 * ladder, so chips stay whole numbers (1/2 → 2/4 → 3/6 → 4/8 → 6/12 → 8/16 → 10/20 → 15/30 …).
 */
export const LEVEL_MULTIPLIERS = [1, 2, 3, 4, 6, 8, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 400, 500] as const;

export interface Blinds {
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly ante: number;
}

/** Level (0-based) after `elapsedMs` of play with levels of `minutes`. */
export function levelAt(elapsedMs: number, minutes: number): number {
  return Math.max(0, Math.floor(elapsedMs / (minutes * 60_000)));
}

export function blindsAtLevel(base: Blinds, level: number): Blinds {
  const m = LEVEL_MULTIPLIERS[Math.min(level, LEVEL_MULTIPLIERS.length - 1)]!;
  return { smallBlind: base.smallBlind * m, bigBlind: base.bigBlind * m, ante: base.ante * m };
}
