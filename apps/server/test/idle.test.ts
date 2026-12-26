// A session nobody has been connected to for 2 hours ends on its own, results saved (owner, 2026-12-09; SEC-12).
import { afterEach, describe, expect, it } from "vitest";
import { IDLE_END_MS, NO_HAND_END_MS, NO_SEAT_END_MS } from "../src/table";
import { actorReady, allUntil, closeHandled, createTable, joinTable, sit, startServer, sync, TestClient, type TestServer, waitFor } from "./helpers";

let srv: TestServer;
afterEach(async () => srv.close());

describe("idle sessions end (SEC-12)", () => {
  // SEC-12 (nobody connected for two hours) is kept as a safety net, but the no-hand rule (also two hours, counted from
  // creation) now reaches that point first for any abandoned table, so this tests the observable outcome: an abandoned
  // session ends within two hours and saves the results.
  it("an abandoned session ends within two hours and saves the results", async () => {
    srv = await startServer();
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 150, host);
    const table = () => srv.app.registry.table(t.tableId)!;
    const nobodyHere = () => waitFor(() => [...table().participants.values()].every((q) => q.sockets.size === 0), "every connection closed");
    await ben.close();
    await host.close();
    await nobodyHere();
    expect(table().ledgerSnapshot().final).toBe(false);
    srv.time.advance(IDLE_END_MS);
    const l = table().ledgerSnapshot();
    expect(l.final).toBe(true);
    expect(l.rows.map((r) => [r.nickname, r.cashOut])).toEqual([
      ["Host", 100],
      ["Ben", 150],
    ]);
    expect(srv.log.read(`${t.tableId}:session`).some((e) => e.type === "SESSION_ENDED")).toBe(true);
  });
});

describe("a game that goes idle ends on its own (owner, 2026-12-26)", () => {
  async function seated(buyIns: [number, number] = [200, 200]) {
    srv = await startServer();
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    await sit(host, 1, buyIns[0], host);
    await sit(ben, 2, buyIns[1], host);
    const table = () => srv.app.registry.table(t.tableId)!;
    const final = () => table().ledgerSnapshot().final;
    return { t, host, ben, benToken, table, final };
  }

  it("2 hours after the last hand, a started game that has stopped dealing ends; the clock runs from the hand", async () => {
    const { host, ben, final } = await seated();
    await host.intent({ type: "START" });
    await allUntil([host, ben], (v) => v.handNumber === 1 && v.hand !== null, "hand 1");
    const handStarted = srv.time.now(); // the no-hand clock runs from here
    // Ben leaves; once this hand is over only the host is seated, so no new hand can start.
    await ben.intent({ type: "LEAVE_SEAT" });
    const a = await actorReady([host, ben]);
    await a.act("FOLD");
    srv.time.advance(5_000); // hand 1 closes; hand 2 cannot start with one player
    await sync([host, ben]);
    expect(final()).toBe(false);
    // Just before two hours from the hand: still open. Then it ends.
    srv.time.advance(handStarted + NO_HAND_END_MS - 1 - srv.time.now());
    expect(final()).toBe(false);
    srv.time.advance(1);
    expect(final()).toBe(true);
  });

  it("a new table that never plays a hand ends at two hours, even with someone connected the whole time", async () => {
    const { host, ben, final } = await seated();
    // Seated and connected the whole time, but no hand ever: the no-hand clock runs from creation.
    srv.time.advance(NO_HAND_END_MS - 1);
    await sync([host, ben]);
    expect(final()).toBe(false);
    srv.time.advance(1);
    expect(final()).toBe(true);
  });

  it("1 hour after the last seat empties, a table with nobody seated ends, even with people still connected", async () => {
    const { host, ben, final } = await seated();
    expect(await host.intent({ type: "LEAVE_SEAT" })).toMatchObject({ type: "ACK" });
    expect(await ben.intent({ type: "LEAVE_SEAT" })).toMatchObject({ type: "ACK" });
    await sync([host, ben]);
    // Both still connected, but nobody is seated.
    srv.time.advance(NO_SEAT_END_MS - 1);
    expect(final()).toBe(false);
    srv.time.advance(1);
    expect(final()).toBe(true);
  });

  it("everyone seated but disconnected: the nobody-seated rule does not fire, because the seats are still held", async () => {
    const { t, host, ben, final } = await seated([100, 150]);
    const hostAlias = host.latest!.you.alias;
    const benAlias = ben.latest!.you.alias;
    await host.close();
    await ben.close();
    await closeHandled(srv, t.tableId, hostAlias);
    await closeHandled(srv, t.tableId, benAlias);
    // Over an hour with nobody connected but everybody still seated: the nobody-seated rule must not end it (seats held).
    srv.time.advance(NO_SEAT_END_MS + 60_000);
    expect(final()).toBe(false);
    // It still ends on its own by two hours (the no-hand / nobody-connected clocks), just not for "nobody seated".
    srv.time.advance(IDLE_END_MS);
    expect(final()).toBe(true);
  });
});
