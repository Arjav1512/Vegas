// Event-log size limits (owner, 2026-12-27): a per-table event cap that ends the session gracefully (the current hand
// finishes first), a per-participant share that refuses only optional intents, a per-participant reveal byte budget,
// and the database-size guard on new tables and /api/health.
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryStore } from "../src/persist/store";
import { LAZY_IDLE_MS, LAZY_SWEEP_MS } from "../src/registry";
import { actorReady, allUntil, createTable, get, joinTable, passive, post, sit, startServer, sync, TABLE, TestClient, type TestServer, waitFor } from "./helpers";

/** loadOpen needs a time within the results window; the manual clock starts around here (as in restart.test.ts). */
const NOW = Date.UTC(2026, 11, 2, 20, 0, 0);

const open: TestClient[] = [];
let srv: TestServer;
afterEach(async () => {
  for (const c of open.splice(0)) c.close();
  await srv?.close();
});

/** A deterministic seed source for the shuffle (as in fairness-table.test.ts). */
function seeds() {
  let n = 0;
  return { seed: () => createHash("sha256").update(`seed ${++n}`).digest() };
}

/** Fire the periodic poll (it rides the bandwidth flush) and let its async read settle. */
async function poll(s: TestServer): Promise<void> {
  s.time.advance(61_000);
  await new Promise((r) => setTimeout(r, 30));
}

describe("per-table event cap (owner, 2026-12-27)", () => {
  it("ends the session once the table's event budget is reached, after the current hand, results saved", async () => {
    srv = await startServer(undefined, { deps: { limits: { tableEvents: 40 } } });
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    open.push(host, ben);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    const table = () => srv.app.registry.table(t.tableId)!;
    await host.intent({ type: "START" });

    // Play hands until the budget ends the session (a generous loop guard; the cap is reached in a few hands).
    for (let i = 0; i < 60 && !table().ledgerSnapshot().final; i++) {
      await allUntil([host, ben], (v) => v.ended || v.turn !== null, "a turn or the session ending");
      if (table().ledgerSnapshot().final) break;
      await passive([host, ben], "checkfold");
      srv.time.advance(15_000);
      await sync([host, ben]);
    }

    const sess = srv.log.read(`${t.tableId}:session`);
    expect(table().ledgerSnapshot().final).toBe(true);
    expect(sess.some((e) => e.type === "SESSION_ENDED")).toBe(true);
    // At least one hand played, and the cap never cut one: every hand that started also ended.
    expect(host.latest!.handNumber).toBeGreaterThanOrEqual(1);
    expect(sess.filter((e) => e.type === "HAND_ENDED").length).toBe(host.latest!.handNumber);
    // The results are saved.
    expect(table().ledgerSnapshot().rows.length).toBeGreaterThan(0);
  });
});

describe("per-participant event share (owner, 2026-12-27)", () => {
  it("refuses a participant's optional intents past their share, but never a hand action", async () => {
    // A share of 1 puts the host over it after they take a seat; the table cap stays at its default so the game runs.
    srv = await startServer(undefined, { deps: { limits: { participantEvents: 1 } } });
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    open.push(host, ben);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    expect(await host.intent({ type: "START" })).toMatchObject({ type: "ACK" });
    await allUntil([host, ben], (v) => v.handNumber === 1 && v.turn !== null, "hand 1");

    // The in-hand action always goes through, even though the actor is over their share.
    const actor = await actorReady([host, ben]);
    expect(await actor.act(actor.latest!.legal!.canCheck ? "CHECK" : "FOLD")).toMatchObject({ type: "ACK" });

    // Optional intents from the over-share host are refused, with the same reason each time.
    const msg = "rebuys, seat changes and settings";
    const settings = await host.intent({ type: "UPDATE_SETTINGS", settings: { chatEnabled: false } });
    expect(settings).toMatchObject({ type: "REJECT", code: "RATE_LIMITED" });
    expect((settings as { message: string }).message).toContain(msg);
    // The host is told in the table log.
    await sync([host]);
    expect(JSON.stringify(host.frames)).toContain("reached this table's limit for rebuys, seat changes and settings");
    expect(await host.intent({ type: "REBUY", amount: 50 })).toMatchObject({ type: "REJECT", code: "RATE_LIMITED" });
    expect(await host.intent({ type: "REQUEST_SEAT", seat: 3, nickname: "Host", stack: 40, away: false })).toMatchObject({ type: "REJECT", code: "RATE_LIMITED" });
  });
});

describe("per-participant reveal byte budget (owner, 2026-12-27)", () => {
  it("serves a participant their first reveal, then refuses once the byte budget is spent", async () => {
    srv = await startServer(undefined, { deps: { fairness: seeds(), limits: { revealBytes: 1 } } });
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    open.push(host, ben);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    await host.intent({ type: "START" });
    await allUntil([host, ben], (v) => v.hand !== null && v.handNumber === 1, "hand 1");
    while (host.latest!.hand?.status === "BETTING") await passive([host, ben], "fold");
    await host.intent({ type: "END_SESSION" });
    srv.time.advance(10_000);
    await allUntil([host, ben], (v) => v.ended, "ended");

    // The first reveal is always served (a viewer is never cut off), even though it alone exceeds the tiny budget.
    expect(await ben.intent({ type: "FAIRNESS_REVEAL" })).toMatchObject({ type: "ACK" });
    // The budget is now spent, so the next reveal is refused.
    expect(await ben.intent({ type: "FAIRNESS_REVEAL" })).toMatchObject({ type: "REJECT", code: "RATE_LIMITED" });
  });
});

describe("database-size guard (owner, 2026-12-27)", () => {
  it("refuses new tables over the size limit and reports the size on /api/health", async () => {
    const store = new MemoryStore();
    store.sizeBytes = async () => 450 * 1024 * 1024; // over the 400 MB refuse line
    srv = await startServer(undefined, { store, deps: { bandwidthPeriodStartDay: 1 } });
    await poll(srv);

    const h = await get(srv.base, "/api/health");
    const db = (h.body as { db: { bytes: number; refusing: boolean } }).db;
    expect(db.bytes).toBe(450 * 1024 * 1024);
    expect(db.refusing).toBe(true);

    // A new table is refused (an open game would keep playing).
    expect((await post(srv.base, "/api/tables", TABLE)).status).toBe(503);
  });

  it("does not refuse new tables when the database is within its limit", async () => {
    const store = new MemoryStore();
    store.sizeBytes = async () => 10 * 1024 * 1024;
    srv = await startServer(undefined, { store, deps: { bandwidthPeriodStartDay: 1 } });
    await poll(srv);
    expect((await post(srv.base, "/api/tables", TABLE)).status).toBe(201);
    const h = await get(srv.base, "/api/health");
    expect((h.body as { db: { refusing: boolean } }).db.refusing).toBe(false);
  });
});

describe("the limits survive a restart / unload (owner, 2026-12-27)", () => {
  it("seeds the table's event count from storage, so a restart doesn't reset the cap", async () => {
    const store = new MemoryStore();
    // First boot: start a hand so events are stored; the session stays open.
    const srv1 = await startServer(undefined, { store });
    const t = await createTable(srv1.base);
    const benToken = await joinTable(srv1.base, t.inviteToken, "Ben");
    const host = await TestClient.connect(srv1.port, t.tableId, t.hostToken);
    const ben = await TestClient.connect(srv1.port, t.tableId, benToken);
    await sit(host, 1, 200, host);
    await sit(ben, 2, 300, host);
    await host.intent({ type: "START" });
    await allUntil([host, ben], (v) => v.handNumber === 1 && v.hand !== null, "hand 1");
    await host.close();
    await ben.close();
    await srv1.close();

    // Restart with a cap far below what is already stored: the count carries over, so the next deal ends the session.
    srv = await startServer(undefined, { store, restore: await store.loadOpen(NOW), deps: { limits: { tableEvents: 5 } } });
    const table = () => srv.app.registry.table(t.tableId);
    expect(table()).toBeDefined();
    expect(table()!.ledgerSnapshot().final).toBe(false); // restored open (paused)
    const host2 = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    open.push(host2);
    await host2.intent({ type: "RESUME" });
    srv.time.advance(15_000);
    await waitFor(() => table()!.ledgerSnapshot().final, "the carried-over cap ends the session");
    expect(table()!.ledgerSnapshot().final).toBe(true);
  });

  it("clears a table's reveal-byte records when it is unloaded, so a later viewer is served again", async () => {
    const store = new MemoryStore();
    const srv1 = await startServer(undefined, { store, deps: { fairness: seeds() } });
    const t = await createTable(srv1.base);
    const benToken = await joinTable(srv1.base, t.inviteToken, "Ben");
    const host = await TestClient.connect(srv1.port, t.tableId, t.hostToken);
    const ben = await TestClient.connect(srv1.port, t.tableId, benToken);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    await host.intent({ type: "START" });
    await allUntil([host, ben], (v) => v.hand !== null && v.handNumber === 1, "hand 1");
    const betting = () => host.latest?.hand?.status === "BETTING";
    while (betting()) await passive([host, ben], "fold");
    await host.intent({ type: "END_SESSION" });
    srv1.time.advance(10_000);
    await allUntil([host, ben], (v) => v.ended, "ended");
    await srv1.app.registry.settled(t.tableId);
    await host.close();
    await ben.close();
    await srv1.close();

    // Restart with a tiny reveal budget; the ended session loads on demand when its results are opened.
    srv = await startServer(undefined, { store, restore: await store.loadOpen(NOW), deps: { fairness: seeds(), limits: { revealBytes: 1 } } });
    const reveal = () => post(srv.base, `/api/tables/${t.tableId}/fairness`, { guestToken: t.hostToken });
    expect((await reveal()).status).toBe(200); // first served (a viewer is never cut off)
    expect((await reveal()).status).toBe(429); // budget spent

    // Let the on-demand session go idle and be swept out of memory; its reveal-byte records go with it.
    srv.time.advance(LAZY_IDLE_MS + LAZY_SWEEP_MS + 1_000);
    await waitFor(() => srv.app.registry.table(t.tableId) === undefined, "the idle session is unloaded");

    // Reopening reloads it with a fresh budget, so a viewer is served again.
    expect((await reveal()).status).toBe(200);
  });
});
