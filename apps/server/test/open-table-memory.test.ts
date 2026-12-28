// Open-table memory budget (owner, 2026-12-28): new tables are refused once open tables together hold too many events,
// and past a higher mark the largest open table finishes its hand and ends — so the server's memory stays bounded even
// when many large tables are pushed at it. Small budgets here; the real figures are proved in
// scripts/measure-open-table-memory.mjs.
import { afterEach, describe, expect, it } from "vitest";
import { allUntil, createTable, joinTable, passive, post, sit, startServer, sync, TABLE, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await srv.close();
});

/** A table with two seated players and a hand started; returns handles and plays `hands` complete hands first. */
async function playing(label: string, hands: number): Promise<{ tableId: string; clients: TestClient[] }> {
  const t = await createTable(srv.base, { tableName: label });
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  const ben = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, `${label}-Ben`));
  open.push(host, ben);
  await sit(host, 1, 100, host);
  await sit(ben, 2, 100, host);
  await host.intent({ type: "START" });
  const clients = [host, ben];
  for (let h = 0; h < hands; h++) {
    await allUntil(clients, (v) => v.ended || v.turn !== null, "a turn");
    for (let guard = 0; guard < 30 && host.latest?.hand?.status === "BETTING"; guard++) await passive(clients, "checkfold");
    srv.time.advance(15_000);
    await sync(clients);
  }
  await allUntil(clients, (v) => v.turn !== null, "mid-hand"); // leave a hand running
  return { tableId: t.tableId, clients };
}

describe("open-table memory budget", () => {
  it("refuses a new table once open tables hold the event budget; the open one keeps playing", async () => {
    srv = await startServer(undefined, { deps: { openEventsRefuse: 30, pacing: false } });
    const reg = srv.app.registry;
    const { tableId } = await playing("A", 3);
    expect(reg.openEventTotal()).toBeGreaterThanOrEqual(30);
    // A new table is refused with the same "full" answer as the other guards.
    const r = await post(srv.base, "/api/tables", TABLE);
    expect(r.status).toBe(503);
    expect(r.body).toMatchObject({ error: { code: "SERVER_FULL" } });
    // The table already open is untouched.
    expect(reg.table(tableId)!.isEnded).toBe(false);
  });

  it("past the shed budget the largest open table finishes its hand, then ends with its results saved", async () => {
    srv = await startServer(undefined, { deps: { openEventsRefuse: 1_000_000, openEventsShed: 30, pacing: false } });
    const reg = srv.app.registry;
    const big = await playing("Big", 3); // more events
    const small = await playing("Small", 0); // fewer events, also a hand running
    expect(reg.table(big.tableId)!.eventCount).toBeGreaterThan(reg.table(small.tableId)!.eventCount);
    expect(reg.openEventTotal()).toBeGreaterThanOrEqual(30);

    // Shedding picks the largest and tells it to end — but it is mid-hand, so it doesn't end yet.
    expect(reg.shedOverBudget()).toBe(big.tableId);
    expect(reg.table(big.tableId)!.isEnding).toBe(true);
    expect(reg.table(big.tableId)!.isEnded).toBe(false);
    // The smaller table is untouched.
    expect(reg.table(small.tableId)!.isEnded).toBe(false);
    expect(reg.table(small.tableId)!.isEnding).toBe(false);

    // Finish the big table's hand: now it ends, with its results saved.
    for (let guard = 0; guard < 30 && big.clients[0]!.latest?.hand?.status === "BETTING"; guard++) await passive(big.clients, "checkfold");
    srv.time.advance(15_000);
    await allUntil(big.clients, (v) => v.ended, "big table ended");
    expect(reg.table(big.tableId)!.isEnded).toBe(true);
    expect(reg.table(big.tableId)!.ledgerSnapshot().final).toBe(true);
    expect(reg.table(big.tableId)!.ledgerSnapshot().rows.length).toBeGreaterThan(0);
  });
});
