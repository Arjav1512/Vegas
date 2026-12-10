// Other players see when someone's connection dropped (QA-03, QA audit 2026-12-09), after a short grace.
import { afterEach, describe, expect, it } from "vitest";
import { OFFLINE_GRACE_MS } from "../src/table";
import { createTable, joinTable, sit, startServer, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open.length = 0;
  await srv.close();
});

describe("disconnected players (QA-03)", () => {
  it("a dropped player shows as disconnected after the grace, and connected again on return", async () => {
    srv = await startServer();
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const token = await joinTable(srv.base, t.inviteToken, "Ben");
    const ben = await TestClient.connect(srv.port, t.tableId, token);
    open.push(host);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    const benSlot = () => host.latest!.seats[1]!.player!;
    const benRow = () => host.latest!.players.find((p) => p.nickname === "Ben")!;
    await host.until(() => benSlot().connected, "Ben connected");
    const seq = host.latestSeq;
    await ben.close();
    await host.until(() => host.latestSeq > seq, "the server noticed the close");
    // A quick network switch: still shown as connected.
    srv.time.advance(OFFLINE_GRACE_MS - 1);
    expect(benSlot().connected).toBe(true);
    srv.time.advance(1);
    await host.until(() => benSlot().connected === false, "Ben disconnected");
    expect(benRow().connected).toBe(false);
    const back = await TestClient.connect(srv.port, t.tableId, token);
    open.push(back);
    await host.until(() => benSlot().connected, "Ben back");
  });
});
