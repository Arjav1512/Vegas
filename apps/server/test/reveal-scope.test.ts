// A player's shuffle reveal must contain only the hands they were dealt into, over HTTP and WebSocket (owner,
// 2026-12-27). A player dealt into one hand must not receive the seeds of hands they never played.
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { allUntil, createTable, joinTable, passive, post, sit, startServer, TestClient, type TestServer } from "./helpers";

const open: TestClient[] = [];
let srv: TestServer;
afterEach(async () => {
  for (const c of open.splice(0)) c.close();
  await srv?.close();
});

function seeds() {
  let n = 0;
  return { seed: () => createHash("sha256").update(`seed ${++n}`).digest() };
}

describe("a reveal is scoped to the hands the participant was dealt into (owner, 2026-12-27)", () => {
  it("over HTTP and WebSocket, returns only the requester's own hands", async () => {
    srv = await startServer(undefined, { deps: { fairness: seeds() } });
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    const catToken = await joinTable(srv.base, t.inviteToken, "Cat");
    const cat = await TestClient.connect(srv.port, t.tableId, catToken);
    open.push(host, ben, cat);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    await sit(cat, 3, 100, host);

    const betting = () => host.latest?.hand?.status === "BETTING";

    // Hand 1: all three are dealt in.
    await host.intent({ type: "START" });
    await allUntil([host, ben, cat], (v) => v.handNumber === 1 && v.hand !== null, "hand 1");
    while (betting()) await passive([host, ben, cat], "fold");

    // Cat leaves, so hand 2 deals to host and Ben only.
    await cat.intent({ type: "LEAVE_SEAT" });
    srv.time.advance(15_000);
    await allUntil([host, ben], (v) => v.handNumber === 2 && v.hand !== null, "hand 2");
    while (betting()) await passive([host, ben], "fold");

    await host.intent({ type: "END_SESSION" });
    srv.time.advance(10_000);
    await allUntil([host, ben], (v) => v.ended, "ended");

    // HTTP: Cat was dealt into hand 1 only; host into both.
    const catHttp = await post(srv.base, `/api/tables/${t.tableId}/fairness`, { guestToken: catToken });
    expect(catHttp.status).toBe(200);
    expect((catHttp.body as { hands: { hand: number }[] }).hands.map((h) => h.hand).sort()).toEqual([1]);
    const hostHttp = await post(srv.base, `/api/tables/${t.tableId}/fairness`, { guestToken: t.hostToken });
    expect((hostHttp.body as { hands: { hand: number }[] }).hands.map((h) => h.hand).sort()).toEqual([1, 2]);

    // WebSocket: the same scoping.
    expect(await cat.intent({ type: "FAIRNESS_REVEAL" })).toMatchObject({ type: "ACK" });
    const catWs = cat.frames.find((f) => f.type === "FAIRNESS_REVEAL") as { reveal: { hands: { hand: number }[] } } | undefined;
    expect(catWs?.reveal.hands.map((h) => h.hand).sort()).toEqual([1]);
  });
});
