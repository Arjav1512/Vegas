// One browser, one seat (QA-02, QA audit 2026-12-09): following an invite with a seat token this browser already holds
// for that table gives the same seat back instead of a new participant; a removed player stays out (SEC-05).
import { afterEach, describe, expect, it } from "vitest";
import { createTable, joinTable, post, sit, startServer, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open.length = 0;
  await srv.close();
});

describe("joining with the seat tokens this browser holds (QA-02)", () => {
  it("a token for this table gives that seat back; tokens for other tables are ignored", async () => {
    srv = await startServer();
    const t = await createTable(srv.base);
    const other = await createTable(srv.base);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    open.push(host, ben);
    await sit(ben, 2, 100, host);
    const players = () => host.latest!.players.length;
    const before = players();
    const again = await post(srv.base, `/api/invites/${t.inviteToken}/join`, { seatTokens: [other.hostToken, benToken] });
    expect(again).toMatchObject({ status: 200, body: { tableId: t.tableId, guestToken: benToken } });
    await host.until(() => host.latest !== null, "snapshot");
    expect(players()).toBe(before); // no second participant
    // Without the token it is a new participant, as before.
    expect((await post(srv.base, `/api/invites/${t.inviteToken}/join`, {})).body.guestToken).not.toBe(benToken);
  });

  it("a removed guest's own browser is turned away at the invite", async () => {
    srv = await startServer();
    const t = await createTable(srv.base);
    const token = await joinTable(srv.base, t.inviteToken, "Mallory");
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const m = await TestClient.connect(srv.port, t.tableId, token);
    open.push(host, m);
    expect(await host.intent({ type: "REMOVE_PLAYER", alias: m.latest!.you.alias })).toMatchObject({ type: "ACK" });
    expect(await post(srv.base, `/api/invites/${t.inviteToken}/join`, { seatTokens: [token] })).toMatchObject({ status: 403, body: { error: { code: "REMOVED" } } });
  });

  it("the request is validated: at most 10 tokens", async () => {
    srv = await startServer();
    const t = await createTable(srv.base);
    const many = Array.from({ length: 11 }, (_, i) => `${"x".repeat(20)}${i}`);
    expect((await post(srv.base, `/api/invites/${t.inviteToken}/join`, { seatTokens: many })).status).toBe(400);
  });
});
