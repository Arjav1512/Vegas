import { describe, expect, it } from "vitest";
import { blindsAtLevel, levelAt, LEVEL_MULTIPLIERS } from "../src/blinds";

describe("rising blind levels", () => {
  it("levels advance every N minutes of play", () => {
    expect([0, 59_999, 60_000 * 20 - 1, 60_000 * 20, 60_000 * 45].map((t) => levelAt(t, 20))).toEqual([0, 0, 0, 1, 2]);
  });
  it("the ladder keeps whole chips and stops at the top", () => {
    const base = { smallBlind: 1, bigBlind: 2, ante: 0 };
    expect([0, 1, 2, 3, 4].map((l) => blindsAtLevel(base, l))).toEqual([
      { smallBlind: 1, bigBlind: 2, ante: 0 },
      { smallBlind: 2, bigBlind: 4, ante: 0 },
      { smallBlind: 3, bigBlind: 6, ante: 0 },
      { smallBlind: 4, bigBlind: 8, ante: 0 },
      { smallBlind: 6, bigBlind: 12, ante: 0 },
    ]);
    expect(blindsAtLevel({ smallBlind: 5, bigBlind: 10, ante: 1 }, 99)).toEqual({ smallBlind: 2500, bigBlind: 5000, ante: 500 });
    expect(LEVEL_MULTIPLIERS.every((m, i) => i === 0 || m > LEVEL_MULTIPLIERS[i - 1]!)).toBe(true);
  });
});
