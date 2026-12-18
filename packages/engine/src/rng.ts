/**
 * Randomness interface. The engine holds NO implementation (ADR 0003): production injects a CSPRNG
 * (apps/server), or with FAIRNESS=on the verifiable shuffle's keyed generator (apps/server/src/fairness.ts,
 * security.md §5); tests inject a seeded RNG (packages/engine/test-support).
 */
export interface Rng {
  /** A uniformly distributed integer in [0, 2^32). */
  nextUint32(): number;
}

const TWO_32 = 0x1_0000_0000;

/** Unbiased integer in [0, maxExclusive) by rejection sampling: no modulo bias (security.md §4). */
export function uniformInt(rng: Rng, maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > TWO_32) {
    throw new RangeError(`uniformInt: maxExclusive must be an integer in [1, 2^32], got ${maxExclusive}`);
  }
  if (maxExclusive === 1) return 0;
  const limit = TWO_32 - (TWO_32 % maxExclusive);
  for (;;) {
    const v = rng.nextUint32() >>> 0;
    if (v < limit) return v % maxExclusive;
  }
}

/** Fisher–Yates: for i from n-1 down to 1, swap i with uniformInt(i + 1). Returns a new array (game-rules.md §4.2). */
export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = uniformInt(rng, i + 1);
    const tmp = a[i]!;
    a[i] = a[j]!;
    a[j] = tmp;
  }
  return a;
}
