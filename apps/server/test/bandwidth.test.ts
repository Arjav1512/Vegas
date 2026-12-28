// The bandwidth guard (P5, owner 2026-12-12): counted per Render billing period, a warning at 3 GB, new tables
// refused at 4 GB, open tables untouched, and /api/health shows the count.
import { afterEach, describe, expect, it } from "vitest";
import { BANDWIDTH_REFUSE_BYTES, BANDWIDTH_WARN_BYTES, batchBytes, periodStart } from "../src/bandwidth";
import { MemoryStore, type Batch } from "../src/persist/store";
import { startServer, waitFor, type TestServer } from "./helpers";

describe("batchBytes: the real size of a database batch, for the bandwidth guard", () => {
  const ROW = 300; // must match bandwidth.ts
  const ENC = 1400; // must match bandwidth.ts (private payloads carry the per-player wire cost)
  const ev = (type: string, payload: Record<string, unknown>, visibility: "PUBLIC" | "SEAT_PRIVATE" = "PUBLIC") => ({ streamId: "tbl_x:session", seq: 1, type, visibility, schemaVersion: 1, payload, occurredAt: "2026-12-28T00:00:00.000Z" });

  it("counts each event payload and a per-row allowance", () => {
    const b: Batch = { events: [ev("HAND_STARTED", {}), ev("REBUY", { alias: "sp_a", amount: 50 })] };
    const expected = ROW + Buffer.byteLength("{}") + ROW + Buffer.byteLength(JSON.stringify({ alias: "sp_a", amount: 50 }));
    expect(batchBytes(b)).toBe(expected);
  });

  it("counts a private payload at its larger encrypted size", () => {
    const payload = { seat: 2, cards: ["Ah", "Kd"] };
    const pub: Batch = { events: [ev("X", payload, "PUBLIC")] };
    const priv: Batch = { events: [ev("HOLE_CARDS_DEALT", payload, "SEAT_PRIVATE")] };
    expect(batchBytes(priv)).toBe(batchBytes(pub) + ENC);
  });

  it("counts the latest-state row, which the old flat estimate missed entirely", () => {
    const state = { seats: Array.from({ length: 40 }, (_, i) => `sp_${i}`), handNumber: 3 };
    const withSnap: Batch = { snapshot: { handNumber: 3, sessionSeq: 9, state } };
    expect(batchBytes(withSnap)).toBe(ROW + Buffer.byteLength(JSON.stringify(state)));
    // A bigger state (more participants) costs proportionally more.
    const bigger: Batch = { snapshot: { handNumber: 3, sessionSeq: 9, state: { ...state, extra: "x".repeat(1000) } } };
    expect(batchBytes(bigger)).toBeGreaterThan(batchBytes(withSnap) + 1000);
  });

  it("an empty batch is zero", () => {
    expect(batchBytes({})).toBe(0);
  });
});

describe("periodStart: Render's billing period, from its start day (UTC)", () => {
  const at = (iso: string) => Date.parse(iso);
  it("the 1st: the calendar month", () => {
    expect(periodStart(at("2026-12-01T00:00:00Z"), 1)).toBe("2026-12-01");
    expect(periodStart(at("2026-12-31T23:59:59Z"), 1)).toBe("2026-12-01");
    expect(periodStart(at("2027-01-01T00:00:00Z"), 1)).toBe("2027-01-01");
  });
  it("another day: before it, the period began last month (across a year end too)", () => {
    expect(periodStart(at("2026-12-14T10:00:00Z"), 15)).toBe("2026-11-15");
    expect(periodStart(at("2026-12-15T00:00:00Z"), 15)).toBe("2026-12-15");
    expect(periodStart(at("2027-01-03T00:00:00Z"), 15)).toBe("2026-12-15");
  });
});

describe("the bandwidth guard", () => {
  const servers: TestServer[] = [];
  afterEach(async () => {
    for (const s of servers.splice(0)) await s.close().catch(() => undefined);
  });
  const create = (base: string) =>
    fetch(`${base}/api/tables`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tableName: "Bandwidth", hostNickname: "Ana", maxSeats: 6, smallBlind: 1, bigBlind: 2, minBuyIn: 100, actionTimeoutSec: 30 }),
    });

  it("counts the bytes the server sends, into the store, and shows them in /api/health", async () => {
    const store = new MemoryStore();
    const srv = await startServer(undefined, { store, deps: { bandwidthPeriodStartDay: 1 } });
    servers.push(srv);
    for (let i = 0; i < 3; i++) await (await fetch(`${srv.base}/api/health`)).text();
    srv.time.advance(61_000);
    const period = periodStart(srv.time.now(), 1);
    await waitFor(() => (store.bandwidth.get(period) ?? 0) > 300, "three health responses counted"); // headers and bodies
    const health = (await (await fetch(`${srv.base}/api/health`)).json()) as { bandwidth: { bytes: number; refusing: boolean } };
    expect(health.bandwidth.bytes).toBeGreaterThan(300);
    expect(health.bandwidth.refusing).toBe(false);
  });

  it("leaves out answers to Render's own health checks, which it doesn't bill; a monitor's through the edge counts", async () => {
    const store = new MemoryStore();
    const srv = await startServer(undefined, { store, deps: { bandwidthPeriodStartDay: 1, trustProxy: 1, clientIpHeader: "cf-connecting-ip" } });
    servers.push(srv);
    const period = periodStart(srv.time.now(), 1);
    const edge = { "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "203.0.113.7" };
    for (let i = 0; i < 20; i++) await (await fetch(`${srv.base}/api/health`)).text(); // from inside Render: no edge headers
    await (await fetch(`${srv.base}/api/health`, { headers: edge })).text();
    srv.time.advance(61_000);
    await waitFor(() => (store.bandwidth.get(period) ?? 0) > 0, "the monitor's check counted");
    expect(store.bandwidth.get(period)).toBeGreaterThan(200);
    expect(store.bandwidth.get(period)).toBeLessThan(900); // one answer, not twenty-one
  });

  it("counts the store's estimate of the server's own traffic once, and keeps it when the database can't be reached", async () => {
    const store = new MemoryStore() as MemoryStore & { takeOwnTraffic(): number };
    let own = 1_000_000;
    store.takeOwnTraffic = () => {
      const n = own;
      own = 0;
      return n;
    };
    const add = store.addBandwidth.bind(store);
    let down = true;
    let tries = 0;
    store.addBandwidth = async (p, n) => {
      tries += 1;
      if (down) throw new Error("unreachable");
      return add(p, n);
    };
    const srv = await startServer(undefined, { store, deps: { bandwidthPeriodStartDay: 1 } });
    servers.push(srv);
    await waitFor(() => tries === 1, "the first flush");
    expect(own).toBe(0);
    down = false;
    srv.time.advance(61_000);
    await waitFor(() => srv.app.bandwidth().bytes > 0, "a flush that reaches the database");
    expect(srv.app.bandwidth().bytes).toBe(1_000_000);
  });

  it("at 4 GB new tables are refused with \"Vegas is full right now\"; a warning is logged once at 3 GB", async () => {
    const store = new MemoryStore();
    const lines: string[] = [];
    const srv0 = await startServer(undefined, { store, deps: { bandwidthPeriodStartDay: 1, logger: (l) => lines.push(l) } });
    servers.push(srv0);
    const period = periodStart(srv0.time.now(), 1);
    expect((await create(srv0.base)).status).toBe(201);
    // The rest of the period happened elsewhere (another server, before a restart): the store holds it.
    store.bandwidth.set(period, BANDWIDTH_WARN_BYTES + 1);
    srv0.time.advance(61_000); // the next flush reads the period's total back
    await waitFor(() => srv0.app.bandwidth().bytes > BANDWIDTH_WARN_BYTES, "the flush after 3 GB");
    expect(lines.filter((l) => l.startsWith("[vegas] bandwidth:"))).toHaveLength(1);
    expect((await create(srv0.base)).status).toBe(201);
    store.bandwidth.set(period, BANDWIDTH_REFUSE_BYTES);
    srv0.time.advance(61_000);
    await waitFor(() => srv0.app.bandwidth().refusing, "the flush after 4 GB");
    const full = await create(srv0.base);
    expect(full.status).toBe(503);
    expect(((await full.json()) as { error: { code: string; message: string } }).error).toMatchObject({ code: "SERVER_FULL", message: "Vegas is full right now. Try again later." });
    const health = (await (await fetch(`${srv0.base}/api/health`)).json()) as { bandwidth: Record<string, unknown> };
    expect(health.bandwidth).toMatchObject({ periodStart: period, warnAt: 3_000_000_000, refuseAt: 4_000_000_000, refusing: true });
    expect(lines.filter((l) => l.startsWith("[vegas] bandwidth:"))).toHaveLength(1);
  });
});
