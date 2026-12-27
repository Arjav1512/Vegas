// Measurement (owner's cost brief): how much heap one open table's in-memory event log holds, to size a memory budget
// for keeping the server under 512 MB with 20 large tables. Not a guard — it prints numbers. Run with GC exposed for a
// stable reading:  node --expose-gc node_modules/.bin/vitest run apps/server/test/memory-per-table.test.ts
// (rename to .test.ts to run; it is .measure.ts so CI skips it.)
import { describe, expect, it } from "vitest";
import { InMemoryEventLog } from "../src/eventlog";

const gc: undefined | (() => void) = (globalThis as { gc?: () => void }).gc;

function heap(): number {
  gc?.();
  gc?.();
  return process.memoryUsage().heapUsed;
}

/** A spread of events like a real hand writes: a few small public ones and the private hole-card rows. */
function handEvents(n: number): { type: string; visibility: "PUBLIC" | "SEAT_PRIVATE"; payload: Record<string, unknown>; seat?: number }[] {
  const out: { type: string; visibility: "PUBLIC" | "SEAT_PRIVATE"; payload: Record<string, unknown>; seat?: number }[] = [];
  for (let i = 0; i < n; i++) {
    const r = i % 10;
    if (r === 0) out.push({ type: "HAND_STARTED", visibility: "PUBLIC", payload: { button: 3, handNumber: i } });
    else if (r <= 2) out.push({ type: "HOLE_CARDS_DEALT", visibility: "SEAT_PRIVATE", payload: { seat: r, cards: ["Ah", "Kd"] }, seat: r });
    else out.push({ type: "ACTION_TAKEN", visibility: "PUBLIC", payload: { seat: r, action: "CALL", amount: 20 } });
  }
  return out;
}

describe("memory per open table (measurement, not a guard)", () => {
  it("prints the heap held per event and per large table", () => {
    const COUNT = 200_000; // a very large table: at the per-table event cap (100k) this is two such tables' worth
    const base = heap();
    const log = new InMemoryEventLog();
    const chunk = 1000;
    for (let i = 0; i < COUNT; i += chunk) {
      log.append(`tbl_m:hand:${i}`, 0, handEvents(chunk), "2026-12-28T00:00:00.000Z");
    }
    const after = heap();
    const perEvent = (after - base) / COUNT;
    const atCap = perEvent * 100_000; // one table at the 100k per-table event cap
    const twentyTables = atCap * 20;
    const mb = (n: number) => `${(n / 1_000_000).toFixed(1)} MB`;
    // eslint-disable-next-line no-console
    console.log(
      `\n=== In-memory event log heap ${gc ? "(GC forced)" : "(no --expose-gc; noisier)"} ===\n` +
        `events measured: ${COUNT}\n` +
        `heap held: ${mb(after - base)}  ->  ${perEvent.toFixed(0)} bytes/event\n` +
        `one table at the 100k event cap: ${mb(atCap)}\n` +
        `twenty such tables: ${mb(twentyTables)}   [server limit 512 MB]\n` +
        `events that fit in a 300 MB budget: ${Math.round((300_000_000 / perEvent) / 1000)}k total across all open tables\n`,
    );
    expect(log.read("tbl_m:hand:0").length).toBe(chunk);
    expect(perEvent).toBeGreaterThan(0);
  });
});
