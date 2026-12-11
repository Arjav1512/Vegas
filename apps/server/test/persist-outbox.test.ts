// The outbox writes each table's batches in order, retries failures without skipping ahead, and drains on demand.
import { describe, expect, it } from "vitest";
import { Outbox } from "../src/persist/outbox";
import { MemoryStore, type Batch } from "../src/persist/store";

const table = (id: string): Batch => ({ table: { id, name: id, config: {}, settings: {}, createdAt: "2026-12-06T00:00:00.000Z" } });
const ev = (streamId: string, seq: number) => ({ streamId, seq, type: "X", visibility: "PUBLIC" as const, payload: {}, schemaVersion: 1, occurredAt: "2026-12-06T00:00:00.000Z" });

describe("outbox", () => {
  it("keeps each table's writes in order and reports when they are stored", async () => {
    const store = new MemoryStore();
    const box = new Outbox(store);
    const done: number[] = [];
    await box.write("tbl_a", table("tbl_a"));
    const w = [1, 2, 3].map((n) => box.write("tbl_a", { events: [ev("tbl_a:session", n)] }).then(() => done.push(n)));
    await Promise.all(w);
    expect(done).toEqual([1, 2, 3]);
    expect([...store.tables.get("tbl_a")!.events.keys()]).toEqual(["tbl_a:session#1", "tbl_a:session#2", "tbl_a:session#3"]);
  });

  it("retries a failed write before anything behind it, and flags itself unhealthy meanwhile", async () => {
    const store = new MemoryStore();
    const logs: string[] = [];
    const box = new Outbox(store, { retryDelayMs: () => 1, logger: (l) => logs.push(l) });
    await box.write("tbl_a", table("tbl_a"));
    store.failNext = 2;
    const first = box.write("tbl_a", { events: [ev("tbl_a:session", 1)] });
    const second = box.write("tbl_a", { events: [ev("tbl_a:session", 2)] });
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(box.healthy()).toBe(false);
    await Promise.all([first, second]);
    expect(box.healthy()).toBe(true);
    expect([...store.tables.get("tbl_a")!.events.keys()]).toEqual(["tbl_a:session#1", "tbl_a:session#2"]);
    expect(logs.some((l) => l.includes("retrying"))).toBe(true);
    expect(logs.join(" ")).not.toContain("unavailable"); // only an error code, never the message
  });

  it("drains everything queued, across tables", async () => {
    const store = new MemoryStore();
    const box = new Outbox(store);
    void box.write("tbl_a", table("tbl_a"));
    void box.write("tbl_b", table("tbl_b"));
    void box.write("tbl_a", { events: [ev("tbl_a:session", 1)] });
    expect(await box.drain()).toBe(true);
    expect(store.tables.size).toBe(2);
    expect(store.tables.get("tbl_a")!.events.size).toBe(1);
  });

  it("a batch the database refuses for good is stored row by row, skipping only the refused row (SEC-04)", async () => {
    const store = new MemoryStore();
    const logs: string[] = [];
    const box = new Outbox(store, { retryDelayMs: () => 1, logger: (l) => logs.push(l) });
    await box.write("tbl_a", table("tbl_a"));
    // Like an integer column overflowing (22003): any batch holding the session result over 2^31 - 1.
    const big = { alias: "sp_m", nickname: "M", buyIn: 3_000_000_100, rebuys: 0, adjustments: 0, cashOut: 0, net: -3_000_000_100, endedAt: "2026-12-06T01:00:00.000Z" };
    const fine = { ...big, alias: "sp_h", buyIn: 100, net: 100 };
    store.refuse = (b) => ((b.results ?? []).some((r) => r.buyIn > 2 ** 31 - 1) ? "22003" : null);
    await box.write("tbl_a", { events: [ev("tbl_a:session", 1)], endedAt: "2026-12-06T01:00:00.000Z", results: [fine, big] });
    await box.write("tbl_a", { events: [ev("tbl_a:session", 2)] });
    const t = store.tables.get("tbl_a")!;
    expect([...t.events.keys()]).toEqual(["tbl_a:session#1", "tbl_a:session#2"]);
    expect(t.endedAt).toBe("2026-12-06T01:00:00.000Z");
    expect([...t.results.keys()]).toEqual(["sp_h"]);
    expect(box.healthy()).toBe(true);
    expect(logs).toEqual([
      "[vegas] database refused a write for tbl_a (22003); storing it row by row, skipping refused rows",
      "[vegas] database refused one session result row for tbl_a (22003); it was skipped and is not stored",
    ]);
  });

  it("a passing outage is still retried in full, not split", async () => {
    const store = new MemoryStore();
    const box = new Outbox(store, { retryDelayMs: () => 1 });
    await box.write("tbl_a", table("tbl_a"));
    store.failNext = 3;
    const before = store.writes;
    await box.write("tbl_a", { events: [ev("tbl_a:session", 1), ev("tbl_a:session", 2)] });
    expect(store.writes - before).toBe(1);
  });
});
