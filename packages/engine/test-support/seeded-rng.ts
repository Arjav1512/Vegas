/**
 * TEST-ONLY random sources. Never exported from @vegas/engine and never importable by production
 * code (eslint.config.js guard + package "exports" map; see ADR 0003).
 */
import type { Rng } from "../src/rng";

/** Deterministic, seedable PRNG (SFC32 seeded via SplitMix32). Statistically good enough for tests; NOT cryptographic. */
export function seededRng(seed: number): Rng {
  let s = seed >>> 0;
  const splitmix = (): number => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
  let a = splitmix();
  let b = splitmix();
  let c = splitmix();
  let d = splitmix();
  const next = (): number => {
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = ((c << 21) | (c >>> 11)) >>> 0;
    c = (c + t) >>> 0;
    return t >>> 0;
  };
  for (let i = 0; i < 12; i++) next();
  return { nextUint32: next };
}

/** Returns the given raw 32-bit values in order, then throws. Used to test rejection sampling and stacked decks. */
export function scriptedRng(values: readonly number[]): Rng {
  let i = 0;
  return {
    nextUint32() {
      if (i >= values.length) throw new Error("scriptedRng exhausted");
      return values[i++]! >>> 0;
    },
  };
}
