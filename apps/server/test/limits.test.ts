// Abuse limits (SEC-02, SEC-09, SEC-11; security audit 2026-12-09): an invite-link holder can't flood the
// append-only log, multiply snapshots with sockets, or crowd a table; per-IP limits use the real client address.
import type { IncomingMessage } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { clientIp, describeIpHeaders, MAX_SOCKETS_PER_IP } from "../src/app";
import { MAX_PARTICIPANTS_PER_TABLE, MAX_SOCKETS_PER_PARTICIPANT, SEAT_REQUEST_COOLDOWN_MS, Table } from "../src/table";
import { createTable, get, joinTable, post, sit, startServer, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open.length = 0;
  await srv.close();
});

async function hostAndGuest() {
  srv = await startServer(undefined, { deps: { limits: { joinPerMinute: 1000 } } });
  const t = await createTable(srv.base);
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  const token = await joinTable(srv.base, t.inviteToken, "Mallory");
  const guest = await TestClient.connect(srv.port, t.tableId, token);
  open.push(host, guest);
  return { t, host, guest, token };
}

const sessionEvents = (tableId: string) => srv.log.read(`${tableId}:session`).map((e) => e.type);
const ask = (c: TestClient, seat = 3) => c.intent({ type: "REQUEST_SEAT", seat, nickname: "Mallory", stack: 100, away: false });

describe("seat requests don't write to the log until the host answers (SEC-02)", () => {
  it("a request and a cancel append nothing; the next request waits out the cooldown", async () => {
    const { t, guest } = await hostAndGuest();
    const before = sessionEvents(t.tableId).length;
    expect(await ask(guest)).toMatchObject({ type: "ACK" });
    expect(await guest.intent({ type: "CANCEL_SEAT_REQUEST" })).toMatchObject({ type: "ACK" });
    expect(sessionEvents(t.tableId).length).toBe(before);
    expect(await ask(guest)).toMatchObject({ type: "REJECT", code: "RATE_LIMITED" });
    srv.time.advance(SEAT_REQUEST_COOLDOWN_MS);
    expect(await ask(guest)).toMatchObject({ type: "ACK" });
    expect(sessionEvents(t.tableId).length).toBe(before);
  });

  it("an answered request is logged, then the seat; a declined one is logged and starts the cooldown", async () => {
    const { t, host, guest } = await hostAndGuest();
    expect(await ask(guest)).toMatchObject({ type: "ACK" });
    await host.until(() => host.latest!.requests.length === 1, "host sees it");
    const alias = host.latest!.requests[0]!.alias;
    expect(await host.intent({ type: "ANSWER_SEAT_REQUEST", alias, accept: false })).toMatchObject({ type: "ACK" });
    expect(sessionEvents(t.tableId).slice(-2)).toEqual(["SEAT_REQUESTED", "SEAT_REQUEST_REJECTED"]);
    expect(await ask(guest)).toMatchObject({ type: "REJECT", code: "RATE_LIMITED" });
    srv.time.advance(SEAT_REQUEST_COOLDOWN_MS);
    expect(await ask(guest)).toMatchObject({ type: "ACK" });
    expect(await host.intent({ type: "ANSWER_SEAT_REQUEST", alias, accept: true })).toMatchObject({ type: "ACK" });
    expect(sessionEvents(t.tableId).slice(-2)).toEqual(["SEAT_REQUESTED", "SEAT_TAKEN"]);
  });

  it("the audit's flood (request, cancel, repeat) appends nothing", async () => {
    const { t, guest } = await hostAndGuest();
    const before = sessionEvents(t.tableId).length;
    for (let i = 0; i < 20; i++) {
      expect(await ask(guest)).toMatchObject({ type: "ACK" });
      expect(await guest.intent({ type: "CANCEL_SEAT_REQUEST" })).toMatchObject({ type: "ACK" });
      srv.time.advance(SEAT_REQUEST_COOLDOWN_MS);
    }
    expect(sessionEvents(t.tableId).length).toBe(before);
  });
});

describe("connection caps (SEC-02, SEC-09)", () => {
  it(`at most ${MAX_SOCKETS_PER_PARTICIPANT} connections per participant`, async () => {
    const { t, token } = await hostAndGuest();
    for (let i = 1; i < MAX_SOCKETS_PER_PARTICIPANT; i++) open.push(await TestClient.connect(srv.port, t.tableId, token));
    const extra = await TestClient.open(srv.port);
    open.push(extra);
    extra.sendRaw({ type: "HELLO", tableId: t.tableId, guestToken: token });
    await extra.until(() => extra.closed, "closed");
    expect(extra.frames).toContainEqual(expect.objectContaining({ type: "ERROR", code: "TOO_MANY_CONNECTIONS" }));
    expect(extra.latest).toBeNull();
  });

  it("messages are limited per participant across connections, not per connection", async () => {
    const { t, token, guest } = await hostAndGuest();
    const second = await TestClient.connect(srv.port, t.tableId, token);
    open.push(second);
    // 12 from one tab, then 12 from the other: each tab alone is under its own limit of 20.
    for (let i = 0; i < 12; i++) second.sendRaw({ type: "CANCEL_SEAT_REQUEST", intentId: `b${i}` });
    await second.until(() => second.frames.filter((f) => f.type === "REJECT").length === 12, "12 replies");
    for (let i = 0; i < 12; i++) guest.sendRaw({ type: "CANCEL_SEAT_REQUEST", intentId: `a${i}` });
    await guest.until(() => guest.frames.some((f) => f.type === "ERROR" && f.code === "RATE_LIMITED"), "rate limited");
  });

  it(`at most ${MAX_PARTICIPANTS_PER_TABLE} participants per table`, async () => {
    srv = await startServer(undefined, { deps: { limits: { joinPerMinute: 1000 } } });
    const t = await createTable(srv.base);
    for (let i = 1; i < MAX_PARTICIPANTS_PER_TABLE; i++) expect((await post(srv.base, `/api/invites/${t.inviteToken}/join`, {})).status).toBe(200);
    expect(await post(srv.base, `/api/invites/${t.inviteToken}/join`, {})).toMatchObject({ status: 409, body: { error: { code: "TABLE_CROWDED" } } });
  });

  it("a home game on one Wi-Fi fits: 40 sockets from one address (owner, 2026-12-10)", () => {
    expect(MAX_SOCKETS_PER_IP).toBe(40);
  });

  it(`at most ${MAX_SOCKETS_PER_IP} open sockets per client address`, async () => {
    srv = await startServer();
    const sockets: WebSocket[] = [];
    for (let i = 0; i < MAX_SOCKETS_PER_IP; i++) {
      const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
      await new Promise((r) => ws.once("open", r));
      sockets.push(ws);
    }
    const refused = await new Promise<number>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
      ws.once("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0));
      ws.once("open", () => resolve(101));
    });
    expect(refused).toBe(429);
    // Closing one frees a slot.
    await new Promise((r) => {
      sockets[0]!.once("close", r);
      sockets[0]!.close();
    });
    await new Promise((r) => setTimeout(r, 20));
    const again = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
    await new Promise((r) => again.once("open", r));
    for (const ws of [...sockets, again]) ws.close();
  });

  it("health checks are limited per client address", async () => {
    srv = await startServer();
    let last = 0;
    for (let i = 0; i < 121; i++) last = (await get(srv.base, "/api/health")).status;
    expect(last).toBe(429);
  });
});

describe("the client's address behind Cloudflare and Render", () => {
  const req = (headers: Record<string, string>) => ({ socket: { remoteAddress: "10.0.0.9" }, headers }) as unknown as IncomingMessage;

  it("prefers the configured header, then X-Forwarded-For, then the socket", () => {
    expect(clientIp(req({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "6.6.6.6, 203.0.113.7, 172.68.1.1" }), 1, "cf-connecting-ip")).toBe("203.0.113.7");
    expect(clientIp(req({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" }), 1, "cf-connecting-ip")).toBe("203.0.113.7");
    expect(clientIp(req({}), 0, "cf-connecting-ip")).toBe("10.0.0.9");
  });

  it("describes the headers without any address in the log line", () => {
    const line = describeIpHeaders(req({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "203.0.113.7, 172.68.1.1" }), "cf-connecting-ip");
    expect(line).toBe("[vegas] client address headers: x-forwarded-for (2 entries), cf-connecting-ip; cf-connecting-ip is x-forwarded-for entry 1 of 2");
    expect(line).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
  });
});

describe("an exception in message handling closes one socket, not the server (SEC-11)", () => {
  it("the server keeps serving", async () => {
    const lines: string[] = [];
    srv = await startServer(undefined, { deps: { logger: (l) => lines.push(l) } });
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    open.push(host);
    const original = Table.prototype.handle;
    Table.prototype.handle = () => {
      throw new Error("boom");
    };
    try {
      host.sendRaw({ type: "PAUSE", intentId: "x1" });
      await host.until(() => host.closed, "closed");
    } finally {
      Table.prototype.handle = original;
    }
    expect(lines.some((l) => l.includes("error handling a WebSocket message"))).toBe(true);
    expect(lines.join("\n")).not.toContain("boom");
    const again = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    open.push(again);
    expect(await sit(again, 1, 100, again)).toMatchObject({ type: "ACK" });
  });
});
