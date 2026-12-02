// REST API: create table, invite preview, guest join (PRD §11.2; security.md §6–§7).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { INVITE_TTL_MS } from "../src/registry";
import { createTable, get, joinTable, post, startServer, TABLE, type TestServer } from "./helpers";

let srv: TestServer;
beforeEach(async () => (srv = await startServer()));
afterEach(async () => srv.close());

describe("REST API", () => {
  it("health reports versions", async () => {
    const r = await get(srv.base, "/api/health");
    expect(r).toMatchObject({ status: 200, body: { ok: true, protocolVersion: 1 } });
  });

  it("creates a table and returns a guest token and a one-time invite path", async () => {
    const r = await post(srv.base, "/api/tables", TABLE);
    expect(r.status).toBe(201);
    expect(r.body.tableId).toMatch(/^tbl_/);
    expect(r.body.guestToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(r.body.invitePath).toMatch(/^\/join\/[A-Za-z0-9_-]{22}$/);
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
    expect(r.body).toEqual({ tableName: "Test table", hostNickname: "Host", variant: "NLHE", smallBlind: 1, bigBlind: 2, maxSeats: 6, freeSeats: 6, minBuyIn: 40, maxBuyIn: 400, guestsAllowed: true });
  });

  it("rejects unknown, malformed and expired invites", async () => {
    expect((await get(srv.base, `/api/invites/${"x".repeat(22)}`)).status).toBe(404);
    expect((await get(srv.base, `/api/invites/short`)).status).toBe(404);
    const t = await createTable(srv.base);
    srv.time.advance(INVITE_TTL_MS);
    const r = await get(srv.base, `/api/invites/${t.inviteToken}`);
    expect(r).toMatchObject({ status: 410, body: { error: { code: "INVITE_EXPIRED" } } });
    expect((await post(srv.base, `/api/invites/${t.inviteToken}/join`, { nickname: "Late", ageConfirmed: true })).status).toBe(410);
  });

  it("joins as a guest; nicknames are unique per table (case-insensitive)", async () => {
    const t = await createTable(srv.base);
    const token = await joinTable(srv.base, t.inviteToken, "Ben");
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const dup = await post(srv.base, `/api/invites/${t.inviteToken}/join`, { nickname: "ben", ageConfirmed: true });
    expect(dup).toMatchObject({ status: 409, body: { error: { code: "NICKNAME_TAKEN" } } });
    const noAge = await post(srv.base, `/api/invites/${t.inviteToken}/join`, { nickname: "Cat" });
    expect(noAge.status).toBe(400);
  });

  it("rate-limits invite acceptance per IP (10/min)", async () => {
    const t = await createTable(srv.base);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await post(srv.base, `/api/invites/${t.inviteToken}/join`, { nickname: `P${i}x`, ageConfirmed: true })).status);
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
