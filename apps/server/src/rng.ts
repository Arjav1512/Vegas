/**
 * Production randomness: the platform CSPRNG behind the engine's Rng interface (security.md §4, ADR 0003).
 * Lives in the server, not the engine, so the engine purity rule can ban crypto with no exceptions.
 * Phase 2 replaces this with the provably fair keyed generator (security.md §5).
 */
import { randomBytes } from "node:crypto";
import type { Rng } from "@vegas/engine";

export function cryptoRng(poolBytes = 1024): Rng {
  let pool = randomBytes(poolBytes);
  let offset = 0;
  return {
    nextUint32() {
      if (offset + 4 > pool.length) {
        pool = randomBytes(poolBytes);
        offset = 0;
      }
      const v = pool.readUInt32BE(offset);
      offset += 4;
      return v;
    },
  };
}
