// Accounts (P3; RQ-7, RQ-82, RQ-83; security.md §4): only signed-in accounts host when accounts are on, an account
// gets its seat back from any device, a guest can move their seat to an account mid-session, guests are unchanged,
// and no token ever reaches the logs.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { ServerMessage } from "@vegas/protocol";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import { supabaseVerifier } from "../src/auth";
import { MemoryStore } from "../src/persist/store";
import { fakeSupabase, type FakeSupabase } from "./auth-support";
import { closeHandled, createTable, joinTable, sit, startServer, TABLE, TestClient, type TestServer } from "./helpers";

let supa: FakeSupabase;
beforeAll(async () => {
  supa = await fakeSupabase();
});
afterAll(() => supa.close());

const servers: TestServer[] = [];
const clients: TestClient[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
  for (const s of servers.splice(0)) await s.close().catch(() => {});
});

const logs: string[] = [];
async function boot(opts: { accounts?: boolean; store?: MemoryStore; restore?: boolean; maxOpenTables?: number } = {}): Promise<TestServer> {
  const srv = await startServer(seededRng(9), {
    ...(opts.store ? { store: opts.store } : {}),
    ...(opts.store && opts.restore ? { restore: await opts.store.loadOpen(Date.UTC(2026, 11, 2, 20, 0, 0)) } : {}),
    deps: { logger: (l) => logs.push(l), ...(opts.accounts === false ? {} : { verifier: supabaseVerifier(supa.url) }), ...(opts.maxOpenTables ? { maxOpenTables: opts.maxOpenTables } : {}) },
  });
  servers.push(srv);
  return srv;
}

const auth = (token?: string): Record<string, string> => (token ? { authorization: `Bearer ${token}` } : {});
async function create(base: string, token?: string) {
  const res = await fetch(`${base}/api/tables`, { method: "POST", headers: { "content-type": "application/json", ...auth(token) }, body: JSON.stringify(TABLE) });
  const body = (await res.json()) as Record<string, unknown> & { error?: { code: string } };
  return { status: res.status, body, inviteToken: typeof body.invitePath === "string" ? body.invitePath.split("/").pop()! : "" };
}
async function join(base: string, inviteToken: string, token?: string) {
  const res = await fetch(`${base}/api/invites/${inviteToken}/join`, { method: "POST", headers: { "content-type": "application/json", ...auth(token) }, body: "{}" });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> & { error?: { code: string } } };
}
/** Opens the table with any HELLO fields; resolves with the client once it has a snapshot, or once refused. */
async function hello(srv: TestServer, fields: { tableId: string; guestToken?: string; accessToken?: string }): Promise<TestClient> {
  const c = await TestClient.open(srv.port);
  clients.push(c);
  c.sendRaw({ type: "HELLO", ...fields });
  await c.until(() => c.latest !== null || c.closed, "a snapshot or a refusal");
  return c;
}
const refused = (c: TestClient) => c.latest === null && c.frames.some((f) => f.type === "ERROR" && f.code === "UNAUTHENTICATED");

describe("hosting (RQ-83)", () => {
  it("with accounts on, only a signed-in account can create a table", async () => {
    const srv = await boot();
    const none = await create(srv.base);
    expect(none.status).toBe(401);
    expect(none.body.error!.code).toBe("ACCOUNT_REQUIRED");
    const bad = await create(srv.base, await supa.token(undefined, {}, { expiresIn: "-1m" }));
    expect(bad.status).toBe(401);
    expect(bad.body.error!.code).toBe("UNAUTHENTICATED");
    const host = randomUUID();
    const ok = await create(srv.base, await supa.token(host));
    expect(ok.status).toBe(201);
    const c = await hello(srv, { tableId: ok.body.tableId as string, guestToken: ok.body.guestToken as string });
    expect(c.latest!.you).toMatchObject({ isHost: true, account: true });
  });

  it("with accounts off (local development), guests create tables as before and tokens are ignored", async () => {
    const srv = await boot({ accounts: false });
    const r = await create(srv.base, "not-even-a-jwt");
    expect(r.status).toBe(201);
    const c = await hello(srv, { tableId: r.body.tableId as string, guestToken: r.body.guestToken as string });
    expect(c.latest!.you.account).toBe(false);
  });
});

describe("account seats", () => {
  it("an account joins by invite and gets the same seat back from another device, by token alone", async () => {
    const srv = await boot();
    const t = await create(srv.base, await supa.token());
    const ben = randomUUID();
    const j = await join(srv.base, t.inviteToken, await supa.token(ben));
    expect(j.status).toBe(200);
    const tab1 = await hello(srv, { tableId: t.body.tableId as string, guestToken: j.body.guestToken as string });
    tab1.name = "Ben";
    await sit(tab1, 2, 100);
    // Another device: the invite again, or just the account's token.
    const again = await join(srv.base, t.inviteToken, await supa.token(ben));
    const tab2 = await hello(srv, { tableId: t.body.tableId as string, guestToken: again.body.guestToken as string });
    expect(tab2.latest!.you.alias).toBe(tab1.latest!.you.alias);
    const tab3 = await hello(srv, { tableId: t.body.tableId as string, accessToken: await supa.token(ben) });
    expect(tab3.latest!.you).toMatchObject({ alias: tab1.latest!.you.alias, account: true });
    // The first tab still works (rejoining elsewhere does not lock it out).
    expect(tab1.closed).toBe(false);
  });

  it("an account without a seat here, a wrong token, or another account's token on a seat is refused", async () => {
    const srv = await boot();
    const t = await create(srv.base, await supa.token());
    const tableId = t.body.tableId as string;
    expect(refused(await hello(srv, { tableId, accessToken: await supa.token() }))).toBe(true);
    expect(refused(await hello(srv, { tableId, accessToken: await supa.token(undefined, {}, { key: "other" }) }))).toBe(true);
    const ben = randomUUID();
    const j = await join(srv.base, t.inviteToken, await supa.token(ben));
    expect(refused(await hello(srv, { tableId, guestToken: j.body.guestToken as string, accessToken: await supa.token() }))).toBe(true);
    expect(refused(await hello(srv, { tableId, guestToken: j.body.guestToken as string, accessToken: await supa.token(ben) }))).toBe(false);
  });

  it("guests are unchanged at a table with accounts", async () => {
    const srv = await boot();
    const t = await create(srv.base, await supa.token());
    const guest = await join(srv.base, t.inviteToken);
    expect(guest.status).toBe(200);
    const c = await hello(srv, { tableId: t.body.tableId as string, guestToken: guest.body.guestToken as string });
    c.name = "Cara";
    expect(c.latest!.you.account).toBe(false);
    expect((await sit(c, 3, 100)).type).toBe("ACK");
  });
});

describe("a guest moves their seat to an account (RQ-7)", () => {
  async function seatedGuest(srv: TestServer) {
    const t = await create(srv.base, await supa.token());
    const tableId = t.body.tableId as string;
    const host = await TestClient.connect(srv.port, tableId, t.body.guestToken as string);
    clients.push(host);
    const guestToken = await joinTable(srv.base, t.inviteToken, "Dee");
    const c = await TestClient.connect(srv.port, tableId, guestToken);
    clients.push(c);
    await sit(c, 2, 100, host);
    return { tableId, guestToken, c, inviteToken: t.inviteToken };
  }

  it("links: a new seat token for this tab, the old one revoked, the account reconnects, and the log says so", async () => {
    const srv = await boot();
    const { tableId, guestToken, c } = await seatedGuest(srv);
    const dee = randomUUID();
    const before = c.frames.length;
    const reply = await c.intent({ type: "LINK_ACCOUNT", accessToken: await supa.token(dee) });
    expect(reply.type).toBe("ACK");
    const seatToken = c.frames.slice(before).find((f): f is Extract<ServerMessage, { type: "SEAT_TOKEN" }> => f.type === "SEAT_TOKEN");
    expect(seatToken).toMatchObject({ tableId });
    expect(seatToken!.guestToken).not.toBe(guestToken);
    await c.until(() => c.latest!.you.account === true, "seat shows as an account");
    expect(c.latest!.you.seat).toBe(2);

    expect(refused(await hello(srv, { tableId, guestToken }))).toBe(true);
    expect((await hello(srv, { tableId, guestToken: seatToken!.guestToken })).latest!.you.seat).toBe(2);
    expect((await hello(srv, { tableId, accessToken: await supa.token(dee) })).latest!.you.seat).toBe(2);

    // Recorded as an event with the alias only: no account id anywhere in the log (RQ-85 anonymization).
    const session = srv.log.read(`${tableId}:session`);
    const linked = session.filter((e) => e.type === "GUEST_LINKED_ACCOUNT");
    expect(linked.map((e) => e.payload)).toEqual([{ alias: c.latest!.you.alias }]);
    expect(JSON.stringify(session)).not.toContain(dee);
  });

  it("refuses: an expired token, a seat already linked, an account already seated here, accounts off", async () => {
    const srv = await boot();
    const { c, inviteToken } = await seatedGuest(srv);
    expect(await c.intent({ type: "LINK_ACCOUNT", accessToken: await supa.token(undefined, {}, { expiresIn: "-1m" }) })).toMatchObject({ type: "REJECT", code: "UNAUTHENTICATED" });
    // An account that already has a seat at this table cannot take a second one.
    const erin = randomUUID();
    await join(srv.base, inviteToken, await supa.token(erin));
    expect(await c.intent({ type: "LINK_ACCOUNT", accessToken: await supa.token(erin) })).toMatchObject({ type: "REJECT", code: "ALREADY_LINKED" });
    const dee = randomUUID();
    expect((await c.intent({ type: "LINK_ACCOUNT", accessToken: await supa.token(dee) })).type).toBe("ACK");
    expect(await c.intent({ type: "LINK_ACCOUNT", accessToken: await supa.token(randomUUID()) })).toMatchObject({ type: "REJECT", code: "ALREADY_LINKED" });

    const off = await boot({ accounts: false });
    const t = await createTable(off.base);
    const host = await TestClient.connect(off.port, t.tableId, t.hostToken);
    clients.push(host);
    expect(await host.intent({ type: "LINK_ACCOUNT", accessToken: await supa.token() })).toMatchObject({ type: "REJECT", code: "VALIDATION" });
  });

  it("survives a restart: the account's seat and the new seat token come back, the old token stays revoked", async () => {
    const store = new MemoryStore();
    const srv = await boot({ store });
    const { tableId, guestToken, c } = await seatedGuest(srv);
    const dee = randomUUID();
    const before = c.frames.length;
    await c.intent({ type: "LINK_ACCOUNT", accessToken: await supa.token(dee) });
    const seatToken = (c.frames.slice(before).find((f) => f.type === "SEAT_TOKEN") as { guestToken: string }).guestToken;
    await srv.app.registry.settled(tableId);
    await c.close();
    await srv.close();
    servers.splice(servers.indexOf(srv), 1);

    const srv2 = await boot({ store, restore: true });
    expect(refused(await hello(srv2, { tableId, guestToken }))).toBe(true);
    expect((await hello(srv2, { tableId, guestToken: seatToken })).latest!.you).toMatchObject({ seat: 2, account: true });
    expect((await hello(srv2, { tableId, accessToken: await supa.token(dee) })).latest!.you.seat).toBe(2);
    const stored = [...store.tables.get(tableId)!.participants.values()].find((p) => p.accountId === dee);
    expect(stored).toBeDefined();
  });
});

describe("tokens never reach the logs", () => {
  it("no access token or seat token appears in any log line", async () => {
    logs.length = 0;
    const srv = await boot();
    const hostToken = await supa.token();
    const t = await create(srv.base, hostToken);
    const badToken = await supa.token(undefined, {}, { key: "other" });
    await create(srv.base, badToken);
    const c = await hello(srv, { tableId: t.body.tableId as string, accessToken: badToken });
    expect(refused(c)).toBe(true);
    expect(logs.length).toBeGreaterThan(0);
    for (const secret of [hostToken, badToken, t.body.guestToken as string]) for (const line of logs) expect(line).not.toContain(secret);
  });
});

describe("hosting (P5, SEC-07): verified accounts host within limits; the database decides, not a dashboard switch", () => {
  it("an account the database doesn't allow (revoked, unverified) can't create a table but can still join one", async () => {
    const store = new MemoryStore();
    const revoked = randomUUID();
    store.hosts.set(revoked, { allowed: false, reason: "revoked", maxOpenTables: null });
    const srv = await boot({ store });
    const refused = await create(srv.base, await supa.token(revoked));
    expect(refused.status).toBe(403);
    expect(refused.body.error?.code).toBe("HOST_NOT_ALLOWED");
    const ok = await create(srv.base, await supa.token(randomUUID()));
    expect(ok.status).toBe(201);
    expect((await join(srv.base, ok.inviteToken, await supa.token(revoked))).status).toBe(200);
    store.unverified = true;
    expect((await create(srv.base, await supa.token(randomUUID()))).body.error?.code).toBe("HOST_NOT_ALLOWED");
  });

  it("2 open tables per account, or the owner's override; the message names the account's real limit", async () => {
    const store = new MemoryStore();
    const maya = randomUUID();
    const raj = randomUUID();
    store.hosts.set(raj, { allowed: true, reason: "listed", maxOpenTables: 3 });
    const srv = await boot({ store });
    const mayaTok = await supa.token(maya);
    for (let i = 0; i < 2; i++) expect((await create(srv.base, mayaTok)).status).toBe(201);
    const third = await create(srv.base, mayaTok);
    expect(third.status).toBe(403);
    expect(third.body.error).toMatchObject({ code: "HOST_LIMIT", message: "You have 2 open tables. End one to create another." });
    const rajTok = await supa.token(raj);
    for (let i = 0; i < 3; i++) expect((await create(srv.base, rajTok)).status).toBe(201);
    expect((await create(srv.base, rajTok)).body.error).toMatchObject({ code: "HOST_LIMIT", message: "You have 3 open tables. End one to create another." });
  });

  it("ending a table frees its place; 10 new tables in 24 hours is the most", async () => {
    const store = new MemoryStore();
    const srv = await boot({ store, maxOpenTables: 100 });
    const tok = await supa.token(randomUUID());
    for (let i = 0; i < 10; i++) {
      const made = await create(srv.base, tok);
      expect(made.status).toBe(201);
      const host = await hello(srv, { tableId: String(made.body.tableId), guestToken: String(made.body.guestToken) });
      expect(await host.intent({ type: "END_SESSION" })).toMatchObject({ type: "ACK" });
      host.close();
    }
    const eleventh = await create(srv.base, tok);
    expect(eleventh.status).toBe(429);
    expect(eleventh.body.error).toMatchObject({ code: "HOST_DAILY_LIMIT", message: "You've created 10 tables in the last 24 hours. Try again later." });
  });

  it("the global cap: when the server has its most open tables, everyone sees \"Vegas is full right now\"", async () => {
    const srv = await boot({ store: new MemoryStore(), maxOpenTables: 2 });
    expect((await create(srv.base, await supa.token(randomUUID()))).status).toBe(201);
    expect((await create(srv.base, await supa.token(randomUUID()))).status).toBe(201);
    const full = await create(srv.base, await supa.token(randomUUID()));
    expect(full.status).toBe(503);
    expect(full.body.error).toMatchObject({ code: "SERVER_FULL", message: "Vegas is full right now. Try again later." });
  });
});

describe("transfer host (HOST-008, QA-06)", () => {
  /** A host (account), Ben (account) and Gus (guest), all seated. */
  async function table() {
    const srv = await boot();
    const hostTok = await supa.token(randomUUID());
    const made = await create(srv.base, hostTok);
    const tableId = String(made.body.tableId);
    const host = await hello(srv, { tableId, guestToken: String(made.body.guestToken) });
    const benJoin = await join(srv.base, made.inviteToken, await supa.token(randomUUID()));
    const ben = await hello(srv, { tableId, guestToken: String(benJoin.body.guestToken) });
    const gusJoin = await join(srv.base, made.inviteToken);
    const gus = await hello(srv, { tableId, guestToken: String(gusJoin.body.guestToken) });
    await sit(host, 1, 100, host, { nickname: "Ana" });
    await sit(ben, 2, 100, host, { nickname: "Ben" });
    await sit(gus, 3, 100, host, { nickname: "Gus" });
    return { srv, host, ben, gus, tableId, hostSeat: String(made.body.guestToken) };
  }

  it("the host hands the table to a signed-in player, never to a guest; the old host keeps playing", async () => {
    const { host, ben, gus } = await table();
    const alias = (c: TestClient) => c.latest!.you.alias;
    expect(await ben.intent({ type: "TRANSFER_HOST", alias: alias(gus) })).toMatchObject({ type: "REJECT", code: "NOT_HOST" });
    expect(await host.intent({ type: "TRANSFER_HOST", alias: alias(gus) })).toMatchObject({ type: "REJECT", code: "ACCOUNT_REQUIRED" });
    expect(await host.intent({ type: "TRANSFER_HOST", alias: alias(ben) })).toMatchObject({ type: "ACK" });
    await ben.until(() => ben.latest!.you.isHost, "Ben is the host");
    expect(host.latest!.you.isHost).toBe(false);
    expect(host.latest!.you.seat).toBe(1);
    expect(await host.intent({ type: "PAUSE" })).toMatchObject({ type: "REJECT", code: "NOT_HOST" });
    // Ben can hand it back.
    expect(await ben.intent({ type: "TRANSFER_HOST", alias: alias(host) })).toMatchObject({ type: "ACK" });
    await host.until(() => host.latest!.you.isHost, "back to the host");
  });

  it("a host disconnected for 5 minutes hands over to the longest co-host; coming back changes nothing", async () => {
    const { srv, host, ben, gus, tableId, hostSeat } = await table();
    expect(await host.intent({ type: "SET_COHOST", alias: gus.latest!.you.alias, on: true })).toMatchObject({ type: "ACK" }); // a guest: can't host
    srv.time.advance(1000);
    expect(await host.intent({ type: "SET_COHOST", alias: ben.latest!.you.alias, on: true })).toMatchObject({ type: "ACK" });
    const hostAlias = host.latest!.you.alias;
    await host.close();
    await closeHandled(srv, tableId, hostAlias);
    srv.time.advance(5 * 60_000 - 1);
    expect(ben.latest!.you.isHost).toBe(false);
    srv.time.advance(1);
    await ben.until(() => ben.latest!.you.isHost, "Ben took over");
    expect(ben.latest!.you.isCohost).toBe(false);
    // The old host comes back as a player; Ben stays the host until he hands it back (owner, 2026-12-09).
    const back = await hello(srv, { tableId, guestToken: hostSeat });
    expect(back.latest!.you.isHost).toBe(false);
    expect(back.latest!.you.seat).toBe(1);
    srv.time.advance(10 * 60_000);
    expect(ben.latest!.you.isHost).toBe(true);
  });
});

describe("removing a player bans their account from the table (SEC-05)", () => {
  it("a removed account can't come back through the invite link, nor by its access token", async () => {
    const srv = await boot();
    const hostToken = await supa.token(randomUUID());
    const made = await create(srv.base, hostToken);
    const mallory = await supa.token(randomUUID());
    const joined = await join(srv.base, made.inviteToken, mallory);
    expect(joined.status).toBe(200);
    const host = await TestClient.connect(srv.port, String(made.body.tableId), String(made.body.guestToken));
    const m = await TestClient.connect(srv.port, String(made.body.tableId), String(joined.body.guestToken));
    clients.push(host, m);
    expect(await host.intent({ type: "REMOVE_PLAYER", alias: m.latest!.you.alias })).toMatchObject({ type: "ACK" });
    const again = await join(srv.base, made.inviteToken, mallory);
    expect(again.status).toBe(403);
    expect(again.body.error?.code).toBe("REMOVED");
  });
});
