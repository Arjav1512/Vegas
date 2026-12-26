// Owner controls read from the database on the server's periodic poll: pause new tables while open games keep
// playing, and close a chosen table. The owner sets both from SQL; the server only reads. A failed read keeps the
// last known state.
import { afterEach, describe, expect, it } from "vitest";
import { MemoryStore } from "../src/persist/store";
import { createTable, joinTable, sit, startServer, TestClient, type TestServer } from "./helpers";

const servers: TestServer[] = [];
const clients: TestClient[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
  for (const s of servers.splice(0)) await s.close().catch(() => undefined);
});

const create = (base: string) =>
  fetch(`${base}/api/tables`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tableName: "Controls", hostNickname: "Ana", maxSeats: 6, smallBlind: 1, bigBlind: 2, minBuyIn: 100, actionTimeoutSec: 30 }) });
/** Fire the periodic poll (it rides the bandwidth flush) and let its async read settle. */
async function poll(srv: TestServer): Promise<void> {
  srv.time.advance(61_000);
  await new Promise((r) => setTimeout(r, 30));
}

describe("owner stop-switch (pause) read from the database", () => {
  it("refuses new tables while paused, lets an open game keep playing, and resumes", async () => {
    const store = new MemoryStore();
    const srv = await startServer(undefined, { store, deps: { bandwidthPeriodStartDay: 1 } });
    servers.push(srv);
    const t = await createTable(srv.base);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    clients.push(host, ben);
    await sit(host, 1, 200, host);
    await sit(ben, 2, 200, host);

    store.controls.paused = true;
    await poll(srv);
    expect((await create(srv.base)).status).toBe(503); // new tables refused
    expect(await host.intent({ type: "START" })).toMatchObject({ type: "ACK" }); // the open game plays on
    expect(srv.app.registry.table(t.tableId)!.isEnded).toBe(false);

    store.controls.paused = false;
    await poll(srv);
    expect((await create(srv.base)).status).toBe(201); // resumed
  });

  it("still reads the controls when the bandwidth write fails", async () => {
    const store = new MemoryStore();
    const srv = await startServer(undefined, { store, deps: { bandwidthPeriodStartDay: 1 } });
    servers.push(srv);
    store.addBandwidth = async () => {
      throw new Error("bandwidth write failed");
    };
    store.controls.paused = true;
    await poll(srv);
    expect((await create(srv.base)).status).toBe(503); // the pause is picked up even though the bandwidth write threw
  });

  it("keeps the last known state when the database read fails", async () => {
    const store = new MemoryStore();
    const srv = await startServer(undefined, { store, deps: { bandwidthPeriodStartDay: 1 } });
    servers.push(srv);
    store.controls.paused = true;
    await poll(srv);
    expect((await create(srv.base)).status).toBe(503);
    // the database can no longer be read, and underneath it now says "resume": the server must stay paused.
    store.readControls = async () => {
      throw new Error("database unreachable");
    };
    store.controls.paused = false;
    await poll(srv);
    expect((await create(srv.base)).status).toBe(503); // still paused: last known state kept
  });
});

describe("close a table by owner control", () => {
  it("ends the session of a table the owner asked to close, and leaves others open", async () => {
    const store = new MemoryStore();
    const srv = await startServer(undefined, { store, deps: { bandwidthPeriodStartDay: 1 } });
    servers.push(srv);
    const closing = await createTable(srv.base);
    const other = await createTable(srv.base, { tableName: "Other" });
    store.controls.closeRequested.add(closing.tableId);
    await poll(srv);
    expect(srv.app.registry.table(closing.tableId)!.isEnded).toBe(true);
    expect(srv.app.registry.table(other.tableId)!.isEnded).toBe(false);
  });
});
