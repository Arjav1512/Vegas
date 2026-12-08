// REST API: create table, invite preview, guest join (PRD §11.2; security.md §6–§7).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { INVITE_TTL_MS } from "../src/registry";
import { createTable, get, joinTable, post, startServer, TABLE, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
beforeEach(async () => (srv = await startServer()));
afterEach(async () => srv.close());

describe("REST API", () => {
  it("health reports versions", async () => {
    const r = await get(srv.base, "/api/health");
    expect(r).toMatchObject({ status: 200, body: { ok: true, protocolVersion: 1 } });
  });

  it("health answers HEAD (uptime monitors use it) with GET's status and headers and no body", async () => {
    const getRes = await fetch(`${srv.base}/api/health`);
    const head = await fetch(`${srv.base}/api/health`, { method: "HEAD" });
    expect(head.status).toBe(200);
    for (const h of ["content-type", "content-length", "cache-control", "x-content-type-options"]) expect(head.headers.get(h), h).toBe(getRes.headers.get(h));
    expect(Number(head.headers.get("content-length"))).toBe((await getRes.text()).length);
    expect(await head.text()).toBe("");
  });

  it("creates a table and returns a guest token and a one-time invite path", async () => {
    const r = await post(srv.base, "/api/tables", TABLE);
    expect(r.status).toBe(201);
    expect(r.body.tableId).toMatch(/^tbl_/);
    expect(r.body.guestToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(r.body.invitePath).toMatch(/^\/join\/[A-Za-z0-9_-]{22}$/);
  });

  it("Create table (E2) can set house rules up front; the blinds and timer in the request win", async () => {
    const t = await createTable(srv.base, { settings: { runItTwice: true, rabbitHunt: true, highHand: true, bigBlind: 50 } });
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    await host.until(() => host.latest !== null, "snapshot");
    expect(host.latest!.config).toMatchObject({ runItTwice: true, rabbitHunt: true, highHand: true, bigBlind: TABLE.bigBlind });
    expect(host.latest!.pendingSettings).toBeNull();
    await host.close();
  });

  it("validates the create body with the error envelope", async () => {
    const r = await post(srv.base, "/api/tables", { ...TABLE, maxSeats: 12 });
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: { code: "VALIDATION", message: expect.any(String), details: {} } });
    const bad = await fetch(srv.base + "/api/tables", { method: "POST", body: "{nope" });
    expect(bad.status).toBe(400);
    const huge = await fetch(srv.base + "/api/tables", { method: "POST", body: JSON.stringify({ pad: "x".repeat(20_000) }) });
    expect(huge.status).toBe(413);
  });

  it("previews an invite with only the allowed fields", async () => {
    const t = await createTable(srv.base);
    const r = await get(srv.base, `/api/invites/${t.inviteToken}`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ tableName: "Test table", hostNickname: "Host", variant: "NLHE", smallBlind: 1, bigBlind: 2, maxSeats: 6, freeSeats: 6, minBuyIn: 40, guestsAllowed: true });
  });

  it("rejects unknown, malformed and expired invites", async () => {
    expect((await get(srv.base, `/api/invites/${"x".repeat(22)}`)).status).toBe(404);
    expect((await get(srv.base, `/api/invites/short`)).status).toBe(404);
    const t = await createTable(srv.base);
    srv.time.advance(INVITE_TTL_MS);
    const r = await get(srv.base, `/api/invites/${t.inviteToken}`);
    expect(r).toMatchObject({ status: 410, body: { error: { code: "INVITE_EXPIRED" } } });
    expect((await post(srv.base, `/api/invites/${t.inviteToken}/join`, {})).status).toBe(410);
  });

  it("following the link needs no details; the nickname comes with the seat request", async () => {
    const t = await createTable(srv.base);
    const token = await joinTable(srv.base, t.inviteToken, "Ben");
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const withFields = await post(srv.base, `/api/invites/${t.inviteToken}/join`, { nickname: "Cat" });
    expect(withFields.status).toBe(400);
  });

  it("rate-limits invite acceptance per IP (10/min)", async () => {
    const t = await createTable(srv.base);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await post(srv.base, `/api/invites/${t.inviteToken}/join`, {})).status);
    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it("never exposes the event log or unknown routes", async () => {
    for (const path of ["/api/events", "/api/tables", "/api/log", "/api/tables/x/hands"]) {
      const r = await get(srv.base, path);
      expect(r.status).toBe(404);
    }
  });
});
