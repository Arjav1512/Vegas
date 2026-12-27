// Per-address, per-participant and per-seat rate limits (owner, 2026-12-23): a reconnect storm, a rebuy or host-intent
// flood, or a stream of verify requests from one seat is bounded, while real play fits easily.
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { CHAT_KEEP } from "../src/table";
import { createTable, get, joinTable, post, sit, startServer, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await srv.close();
});

async function hostGuest(limits: Record<string, number> = {}) {
  srv = await startServer(undefined, { deps: { limits: { joinPerMinute: 1000, ...limits } } });
  const t = await createTable(srv.base);
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  const token = await joinTable(srv.base, t.inviteToken, "Mallory");
  const guest = await TestClient.connect(srv.port, t.tableId, token);
  open.push(host, guest);
  return { t, host, guest, token };
}

/** A table and a seat token that has not opened a socket yet (the open count starts at zero). */
async function freshToken(limits: Record<string, number> = {}) {
  srv = await startServer(undefined, { deps: { limits: { joinPerMinute: 1000, ...limits } } });
  const t = await createTable(srv.base);
  const token = await joinTable(srv.base, t.inviteToken, "Mallory");
  return { t, token };
}

describe("rate limits (owner, 2026-12-23)", () => {
  it("rebuys are limited to two a minute per seat", async () => {
    const { host, guest } = await hostGuest();
    await sit(guest, 2, 100, host);
    for (let i = 0; i < 2; i++) expect(await guest.intent({ type: "REBUY", amount: 50 })).toMatchObject({ type: "ACK" });
    expect(await guest.intent({ type: "REBUY", amount: 50 })).toMatchObject({ type: "REJECT", code: "RATE_LIMITED" });
    srv.time.advance(60_000);
    expect(await guest.intent({ type: "REBUY", amount: 50 })).toMatchObject({ type: "ACK" });
  });

  it("host/config intents allow a burst of twenty, then about one every five seconds", async () => {
    const { host } = await hostGuest();
    // Spread over seconds so the 20/s per-participant message limit never interferes; all land in the 100 s host window.
    // Twenty host intents pass through to the handler; the twenty-first is refused for rate (not for any other reason).
    for (let i = 0; i < 20; i++) {
      const r = await host.intent({ type: "UPDATE_SETTINGS", settings: { allowRebuys: i % 2 === 1 } });
      expect(r.type === "ACK" || (r.type === "REJECT" && r.code !== "RATE_LIMITED")).toBe(true);
      srv.time.advance(1000);
    }
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { allowRebuys: true } })).toMatchObject({ type: "REJECT", code: "RATE_LIMITED" });
    srv.time.advance(100_000);
    expect((await host.intent({ type: "UPDATE_SETTINGS", settings: { allowRebuys: false } })).type).not.toBe("REJECT");
  });

  it("a host approving a full table of nine and changing a few settings is never rate-limited", async () => {
    srv = await startServer(undefined, { deps: { limits: { joinPerMinute: 1000 } } });
    const t = await createTable(srv.base, { maxSeats: 9 });
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    open.push(host);
    await sit(host, 1, 100);
    // Eight guests request seats; the host approves each (ANSWER_SEAT_REQUEST is not a host-config intent).
    for (let seat = 2; seat <= 9; seat++) {
      const c = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, `P${seat}`));
      open.push(c);
      expect(await sit(c, seat, 100, host)).toMatchObject({ type: "ACK" });
    }
    // Plus a few real settings changes in the same burst — all within the burst of twenty, none refused.
    for (let i = 0; i < 6; i++) {
      expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { allowRebuys: i % 2 === 0 } })).not.toMatchObject({ code: "RATE_LIMITED" });
    }
  });

  it("seat changes (take/leave/sit-out/sit-in) are limited per seat, and never across seats", async () => {
    const { host, guest } = await hostGuest();
    await sit(guest, 2, 100, host); // the guest's seat request is its first seat change this minute
    // Six seat changes a minute pass (the request plus five sit-out/sit-in toggles); the next is refused.
    let allowed = 1;
    for (let i = 0; i < 10; i++) {
      const r = await guest.intent(i % 2 === 0 ? { type: "SIT_OUT" } : { type: "SIT_IN" });
      if (r.type === "REJECT" && r.code === "RATE_LIMITED") break;
      allowed += 1;
    }
    expect(allowed).toBe(6);
    expect(await guest.intent({ type: "SIT_OUT" })).toMatchObject({ type: "REJECT", code: "RATE_LIMITED" });
    // A different participant has its own budget: the host's seat-change limiter is untouched by the guest's flood
    // (this reaches the handler, which answers NOT_SEATED — not RATE_LIMITED).
    expect(await host.intent({ type: "SIT_OUT" })).not.toMatchObject({ code: "RATE_LIMITED" });
    srv.time.advance(60_000);
    expect(await guest.intent({ type: "SIT_IN" })).not.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("shuffle-verify requests are limited to six a minute per participant", async () => {
    const { t, token } = await hostGuest();
    const fairness = `/api/tables/${t.tableId}/fairness`;
    // No session has ended, so each allowed request is a 404; the seventh is refused for rate.
    for (let i = 0; i < 6; i++) expect((await post(srv.base, fairness, { guestToken: token })).status).toBe(404);
    expect((await post(srv.base, fairness, { guestToken: token })).status).toBe(429);
  });

  it("only the last lines of chat are replayed to a joining socket", async () => {
    const { t, host, token } = await hostGuest();
    for (let i = 0; i < CHAT_KEEP + 20; i++) {
      srv.time.advance(2_000); // chat is a burst then one every two seconds
      expect(await host.intent({ type: "CHAT", text: `m${i}` })).toMatchObject({ type: "ACK" });
    }
    const late = await TestClient.connect(srv.port, t.tableId, token);
    open.push(late);
    const chat = late.frames.find((f) => f.type === "CHAT");
    expect(chat && chat.type === "CHAT" && chat.messages.length).toBe(CHAT_KEEP);
  });

  it("new WebSocket opens per address are bounded", async () => {
    srv = await startServer(undefined, { deps: { limits: { wsOpensPerMinute: 3 } } });
    const opened: WebSocket[] = [];
    for (let i = 0; i < 3; i++) {
      const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
      await new Promise((r) => ws.once("open", r));
      opened.push(ws);
    }
    const code = await new Promise<number>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
      ws.once("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0));
      ws.once("open", () => resolve(101));
    });
    for (const ws of opened) ws.close();
    expect(code).toBe(429);
  });

  it("new WebSocket opens per participant are bounded", async () => {
    // A fresh seat token that has not opened a socket yet, so the count starts at zero for this test.
    srv = await startServer(undefined, { deps: { limits: { joinPerMinute: 1000, wsOpensPerParticipant: 2 } } });
    const t = await createTable(srv.base);
    const token = await joinTable(srv.base, t.inviteToken, "Mallory");
    for (let i = 0; i < 2; i++) {
      const c = await TestClient.connect(srv.port, t.tableId, token);
      await c.close();
    }
    const c = await TestClient.open(srv.port);
    open.push(c);
    c.sendRaw({ type: "HELLO", tableId: t.tableId, guestToken: token });
    await c.until(() => c.frames.some((f) => f.type === "ERROR"), "the open is refused");
    expect(c.frames.find((f) => f.type === "ERROR")).toMatchObject({ code: "RATE_LIMITED" });
  });

  it("all HTTP requests per address are bounded, before any sign-in check", async () => {
    srv = await startServer(undefined, { deps: { limits: { httpPerMinute: 3 } } });
    for (let i = 0; i < 3; i++) expect((await get(srv.base, "/api/nope")).status).toBe(404);
    expect((await get(srv.base, "/api/nope")).status).toBe(429);
  });

  it("a player dropping and reconnecting every three seconds for two minutes always gets back in", async () => {
    // The default per-participant open limit (30/min) leaves room for ~20 reopens a minute at the app's 3s retry.
    const { t, token } = await freshToken();
    for (let i = 0; i < 40; i++) {
      srv.time.advance(3_000);
      const c = await TestClient.connect(srv.port, t.tableId, token); // throws if the reconnect were refused
      await c.close();
    }
  });

  it("refused opens do not extend the window: the limit clears a minute after the first open, not after the last try", async () => {
    const { t, token } = await freshToken({ wsOpensPerParticipant: 2 });
    for (let i = 0; i < 2; i++) {
      const c = await TestClient.connect(srv.port, t.tableId, token);
      await c.close();
    }
    // More attempts in the same window are refused — and must not push the reset later.
    for (let i = 0; i < 3; i++) {
      const c = await TestClient.open(srv.port);
      open.push(c);
      c.sendRaw({ type: "HELLO", tableId: t.tableId, guestToken: token });
      await c.until(() => c.frames.some((f) => f.type === "ERROR"), "refused");
    }
    srv.time.advance(60_000); // a minute after the first open
    const back = await TestClient.connect(srv.port, t.tableId, token); // allowed again
    await back.close();
  });
});

describe("the per-address exemption cannot be claimed by a public client (owner, 2026-12-27)", () => {
  // Behind Render's edge every public request carries an edge-set client-IP header (cf-connecting-ip / true-client-ip /
  // x-forwarded-for); only Render's own internal checks, which bypass the public edge, arrive without one. isInternal is
  // `behindEdge && no edge header`, and behindEdge comes from server config, not the request. A client routed through the
  // edge cannot strip the header the edge adds, so it can never look internal; the per-address key uses the trusted
  // header, so a spoofed x-forwarded-for cannot split the budget either.
  const hit = (base: string, headers: Record<string, string>) => fetch(`${base}/api/nope`, { headers }).then((r) => r.status);

  it("behind the edge, a request that carries an edge header is rate-limited, not exempt; each address has its own budget", async () => {
    srv = await startServer(undefined, { deps: { clientIpHeader: "true-client-ip", limits: { httpPerMinute: 3 } } });
    for (let i = 0; i < 3; i++) expect(await hit(srv.base, { "true-client-ip": "1.2.3.4" })).toBe(404);
    expect(await hit(srv.base, { "true-client-ip": "1.2.3.4" })).toBe(429);
    expect(await hit(srv.base, { "true-client-ip": "5.6.7.8" })).toBe(404); // a different edge-set address, its own budget
  });

  it("a spoofed x-forwarded-for neither grants the exemption nor splits the per-address budget", async () => {
    srv = await startServer(undefined, { deps: { clientIpHeader: "true-client-ip", limits: { httpPerMinute: 3 } } });
    for (let i = 0; i < 3; i++) expect(await hit(srv.base, { "true-client-ip": "9.9.9.9", "x-forwarded-for": `${i}.${i}.${i}.${i}` })).toBe(404);
    expect(await hit(srv.base, { "true-client-ip": "9.9.9.9", "x-forwarded-for": "7.7.7.7" })).toBe(429); // still one bucket
  });

  it("when the server is not configured behind an edge, nothing is exempt", async () => {
    srv = await startServer(undefined, { deps: { limits: { httpPerMinute: 3 } } }); // no clientIpHeader/trustProxy
    for (let i = 0; i < 3; i++) expect((await get(srv.base, "/api/nope")).status).toBe(404);
    expect((await get(srv.base, "/api/nope")).status).toBe(429); // header-free requests are limited too
  });
});
