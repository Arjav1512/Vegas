// The token bucket behind the host-intent limit (owner, 2026-12-28): a burst up to capacity, then a steady refill.
import { describe, expect, it } from "vitest";
import { TokenBucket } from "../src/ratelimit";
import { ManualTime } from "./helpers";

describe("TokenBucket", () => {
  it("allows a burst of capacity, then one token every refill interval", () => {
    const time = new ManualTime();
    const b = new TokenBucket(20, 5000, time); // 20, then 1 per 5 s
    for (let i = 0; i < 20; i++) expect(b.take("h")).toBe(true); // the whole burst
    expect(b.take("h")).toBe(false); // empty
    time.advance(4999);
    expect(b.take("h")).toBe(false); // not quite a token yet
    time.advance(1);
    expect(b.take("h")).toBe(true); // one refilled at 5 s
    expect(b.take("h")).toBe(false);
  });

  it("refills smoothly, not in whole-window jumps, and never past capacity", () => {
    const time = new ManualTime();
    const b = new TokenBucket(3, 1000, time);
    expect(b.take("h")).toBe(true);
    expect(b.take("h")).toBe(true);
    expect(b.take("h")).toBe(true);
    expect(b.take("h")).toBe(false);
    time.advance(2500); // two whole tokens back (the 0.5 remainder is kept, not lost)
    expect(b.take("h")).toBe(true);
    expect(b.take("h")).toBe(true);
    expect(b.take("h")).toBe(false);
    time.advance(10_000); // long idle cannot overfill
    for (let i = 0; i < 3; i++) expect(b.take("h")).toBe(true);
    expect(b.take("h")).toBe(false);
  });

  it("is keyed per caller: one key's burst does not touch another's", () => {
    const time = new ManualTime();
    const b = new TokenBucket(2, 1000, time);
    expect(b.take("a")).toBe(true);
    expect(b.take("a")).toBe(true);
    expect(b.take("a")).toBe(false);
    expect(b.take("b")).toBe(true); // b has its own full bucket
    expect(b.take("b")).toBe(true);
    expect(b.take("b")).toBe(false);
  });
});
