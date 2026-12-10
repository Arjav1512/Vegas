// Reconnecting after an outage (QA-04, QA audit 2026-12-09): never more than a few seconds behind the network.
import { describe, expect, it } from "vitest";
import { isSilent, PING_EVERY_MS, reconnectDelayMs, SILENT_LIMIT_MS } from "../src/table/reconnect";

describe("reconnect policy (QA-04)", () => {
  it("retries after 1 s, 2 s, then every 3 s: never the old 30 s back-off", () => {
    expect([0, 1, 2, 3, 4, 10, 50].map(reconnectDelayMs)).toEqual([1000, 2000, 3000, 3000, 3000, 3000, 3000]);
  });

  it("an outage of 45 s is followed by a retry within 3 s of the network returning", () => {
    let t = 0;
    let attempt = 0;
    const tries: number[] = [];
    while (t < 60_000) {
      t += reconnectDelayMs(attempt++);
      tries.push(t);
    }
    const back = 45_000;
    const next = tries.find((x) => x >= back)!;
    expect(next - back).toBeLessThanOrEqual(3000);
  });

  it("a socket silent for two missed PONGs is replaced", () => {
    expect(SILENT_LIMIT_MS).toBeGreaterThan(2 * PING_EVERY_MS);
    expect(isSilent(0, SILENT_LIMIT_MS)).toBe(false);
    expect(isSilent(0, SILENT_LIMIT_MS + 1)).toBe(true);
  });
});
