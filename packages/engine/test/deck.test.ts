// game-rules.md §4.2, §19.1 — canonical order, unbiased uniformInt, seeded Fisher–Yates.
import { describe, expect, it } from "vitest";
import { canonicalDeck, isCard, shuffle, uniformInt } from "../src/index";
import { scriptedRng, seededRng } from "../test-support/seeded-rng";

describe("canonical deck", () => {
  it("has 52 distinct cards, ranks ascending, suits c d h s within rank", () => {
    const d = canonicalDeck();
    expect(d).toHaveLength(52);
    expect(new Set(d).size).toBe(52);
    expect(d.slice(0, 5)).toEqual(["2c", "2d", "2h", "2s", "3c"]);
    expect(d.at(-1)).toBe("As");
  });

  it("isCard accepts exactly the 52 encodings", () => {
    expect(canonicalDeck().every(isCard)).toBe(true);
    for (const bad of ["1c", "Ax", "10h", "a", "", 42, null, "ah"]) expect(isCard(bad)).toBe(false);
  });
});

describe("uniformInt", () => {
  it("rejects invalid bounds", () => {
    const rng = seededRng(1);
    for (const n of [0, -1, 1.5, 2 ** 32 + 1, Number.NaN]) expect(() => uniformInt(rng, n)).toThrow(RangeError);
  });

  it("uses rejection sampling: values at or above the unbiased limit are redrawn (no modulo bias)", () => {
    // n = 3: limit = floor(2^32 / 3) * 3 = 4294967295, so 0xFFFFFFFF must be rejected.
    expect(uniformInt(scriptedRng([0xffffffff, 5]), 3)).toBe(2);
    expect(uniformInt(scriptedRng([7]), 3)).toBe(1);
  });

  it("returns 0 for a single option", () => {
    expect(uniformInt(seededRng(9), 1)).toBe(0);
  });

  it("is uniform over seeded draws (chi-square, df = 5, p > 0.001)", () => {
    const rng = seededRng(2024);
    const counts = new Array<number>(6).fill(0);
    const N = 60_000;
    for (let i = 0; i < N; i++) counts[uniformInt(rng, 6)]!++;
    const expected = N / 6;
    const chi = counts.reduce((a, c) => a + (c - expected) ** 2 / expected, 0);
    expect(chi).toBeLessThan(20.52);
  });
});

describe("shuffle (Fisher–Yates)", () => {
  it("is reproducible with the same seed and differs across seeds", () => {
    expect(shuffle(seededRng(42), canonicalDeck())).toEqual(shuffle(seededRng(42), canonicalDeck()));
    expect(shuffle(seededRng(42), canonicalDeck())).not.toEqual(shuffle(seededRng(43), canonicalDeck()));
  });

  it("returns a permutation and does not mutate its input", () => {
    const input = canonicalDeck();
    const copy = [...input];
    const out = shuffle(seededRng(5), input);
    expect(input).toEqual(copy);
    expect([...out].sort()).toEqual([...copy].sort());
  });

  it("produces every permutation of 3 items equally often (chi-square, df = 5, p > 0.001)", () => {
    const rng = seededRng(77);
    const counts = new Map<string, number>();
    const N = 60_000;
    for (let i = 0; i < N; i++) {
      const k = shuffle(rng, ["a", "b", "c"]).join("");
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    const expected = N / 6;
    const chi = [...counts.values()].reduce((a, c) => a + (c - expected) ** 2 / expected, 0);
    expect(chi).toBeLessThan(20.52);
  });
});
