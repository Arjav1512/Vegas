// The host can replace the invite link; older links stop working at once (SEC-05, INV-002).
import { afterEach, describe, expect, it } from "vitest";
import { createTable, joinTable, post, startServer, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open.length = 0;
  await srv.close();
});

describe("new invite link (SEC-05)", () => {
  it("the host gets a new link; the old one is refused, also for a removed player coming back", async () => {
    srv = await startServer();
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const mallory = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Mallory"));
    open.push(host, mallory);
    const alias = mallory.latest!.you.alias;
    expect(await host.intent({ type: "REMOVE_PLAYER", alias })).toMatchObject({ type: "ACK" });
    expect(await host.intent({ type: "NEW_INVITE" })).toMatchObject({ type: "ACK" });
    const invite = host.frames.find((f) => f.type === "INVITE");
    expect(invite).toMatchObject({ type: "INVITE", tableId: t.tableId });
    const fresh = (invite as { inviteToken: string }).inviteToken;
    expect(fresh).not.toBe(t.inviteToken);
    expect(await post(srv.base, `/api/invites/${t.inviteToken}/join`, {})).toMatchObject({ status: 404, body: { error: { code: "INVITE_INVALID" } } });
    expect((await post(srv.base, `/api/invites/${fresh}/join`, {})).status).toBe(200);
    // Only the host's tab hears the new token.
    expect(mallory.frames.some((f) => f.type === "INVITE")).toBe(false);
  });

  it("only the host or a co-host can replace it", async () => {
    srv = await startServer();
    const t = await createTable(srv.base);
    const ben = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Ben"));
    open.push(ben);
    expect(await ben.intent({ type: "NEW_INVITE" })).toMatchObject({ type: "REJECT", code: "NOT_HOST" });
    expect((await post(srv.base, `/api/invites/${t.inviteToken}/join`, {})).status).toBe(200);
  });
});
