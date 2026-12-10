// A session nobody has been connected to for 2 hours ends on its own, results saved (owner, 2026-12-09; SEC-12).
import { afterEach, describe, expect, it } from "vitest";
import { IDLE_END_MS } from "../src/table";
import { closeHandled, createTable, joinTable, sit, startServer, TestClient, type TestServer, waitFor } from "./helpers";

let srv: TestServer;
afterEach(async () => srv.close());

describe("idle sessions end (SEC-12)", () => {
  it("2 hours with nobody connected ends the session and saves the results; a connection resets the clock", async () => {
    srv = await startServer();
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 150, host);
    const table = () => srv.app.registry.table(t.tableId)!;
    const nobodyHere = () => waitFor(() => [...table().participants.values()].every((q) => q.sockets.size === 0), "every connection closed");
    const benAlias = ben.latest!.you.alias;
    await ben.close();
    await closeHandled(srv, t.tableId, benAlias);
    srv.time.advance(IDLE_END_MS); // Ana is still here: nothing happens
    expect(table().ledgerSnapshot().final).toBe(false);
    await host.close();
    await nobodyHere();
    srv.time.advance(IDLE_END_MS - 60_000);
    // Someone comes back for a moment: the clock starts again from their leaving.
    const back = await TestClient.connect(srv.port, t.tableId, benToken);
    await back.close();
    await nobodyHere();
    srv.time.advance(IDLE_END_MS - 1);
    expect(table().ledgerSnapshot().final).toBe(false);
    srv.time.advance(1);
    const l = table().ledgerSnapshot();
    expect(l.final).toBe(true);
    expect(l.rows.map((r) => [r.nickname, r.cashOut])).toEqual([
      ["Host", 100],
      ["Ben", 150],
    ]);
    expect(srv.log.read(`${t.tableId}:session`).some((e) => e.type === "SESSION_ENDED")).toBe(true);
  });
});
