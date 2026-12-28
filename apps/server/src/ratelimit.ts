/** Fixed-window rate limiter keyed by caller (security.md §7). In memory: the counts start again when the server restarts. */
import type { Clock } from "./clock";

export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly clock: Clock,
  ) {}

  /** Returns true if the call is allowed. */
  take(key: string): boolean {
    const now = this.clock.now();
    const w = this.windows.get(key);
    if (!w || now - w.start >= this.windowMs) {
      this.windows.set(key, { start: now, count: 1 });
      if (this.windows.size > 10_000) this.prune(now);
      return true;
    }
    w.count += 1;
    return w.count <= this.limit;
  }

  private prune(now: number): void {
    for (const [k, w] of this.windows) if (now - w.start >= this.windowMs) this.windows.delete(k);
  }
}

/**
 * Token bucket keyed by caller (owner, 2026-12-28): up to `capacity` in a burst, then one more every `refillMs`. Unlike
 * the fixed window, a steady caller is never starved for the rest of a window after a burst — tokens come back smoothly.
 * In memory: a full bucket at a restart.
 */
export class TokenBucket {
  private readonly buckets = new Map<string, { tokens: number; at: number }>();

  constructor(
    private readonly capacity: number,
    private readonly refillMs: number,
    private readonly clock: Clock,
  ) {}

  /** Returns true if a token was available (and consumes it). */
  take(key: string): boolean {
    const now = this.clock.now();
    const b = this.buckets.get(key);
    if (!b) {
      this.buckets.set(key, { tokens: this.capacity - 1, at: now });
      if (this.buckets.size > 10_000) this.prune(now);
      return true;
    }
    // Add whole tokens accrued since the last update, keeping the leftover time so slow refills aren't lost.
    const gained = Math.floor((now - b.at) / this.refillMs);
    if (gained > 0) {
      b.tokens = Math.min(this.capacity, b.tokens + gained);
      b.at += gained * this.refillMs;
    }
    if (b.tokens >= 1) {
      b.tokens -= 1;
      return true;
    }
    return false;
  }

  private prune(now: number): void {
    // A bucket idle long enough to have refilled to full carries no state worth keeping.
    for (const [k, b] of this.buckets) if (now - b.at >= this.capacity * this.refillMs) this.buckets.delete(k);
  }
}
