// Chip maximums (owner, 2026-12-09; SEC-04, security audit 2026-12-09): no total can outgrow the database columns.
import { LIMITS } from "@vegas/protocol";
import { parseClientMessage, parseCreateTable } from "@vegas/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { createTable, joinTable, sit, startServer, TABLE, TestClient, type TestServer } from "./helpers";

let srv: TestServer | undefined;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open.length = 0;
  await srv?.close();
  srv = undefined;
});

describe("chip maximums (SEC-04)", () => {
  it("the protocol refuses blinds over 100,000, a buy-in or rebuy over 10,000,000 and a stack edit over 100,000,000", () => {
    expect(LIMITS.blind.max).toBe(100_000);
    expect(LIMITS.buyIn.max).toBe(10_000_000);
    expect(LIMITS.stack.max).toBe(100_000_000);
    expect(LIMITS.sessionChips.max).toBe(1_000_000_000);
    expect(parseCreateTable({ ...TABLE, smallBlind: 100_001, bigBlind: 100_002 }).ok).toBe(false);
    expect(parseClientMessage(JSON.stringify({ type: "REBUY", intentId: "a", amount: 10_000_001 })).ok).toBe(false);
    expect(parseClientMessage(JSON.stringify({ type: "REBUY", intentId: "a", amount: 10_000_000 })).ok).toBe(true);
    expect(parseClientMessage(JSON.stringify({ type: "ADJUST_STACK", intentId: "a", alias: "sp_x", stack: 100_000_001, reason: "too many" })).ok).toBe(false);
  });

  it("the audit's overflow (three rebuys of 1e9) can't happen: a stack stops at 100,000,000", async () => {
    const s = (srv = await startServer());
    const t = await createTable(s.base);
    const host = await TestClient.connect(s.port, t.tableId, t.hostToken);
    const mallory = await TestClient.connect(s.port, t.tableId, await joinTable(s.base, t.inviteToken, "Mallory"));
    open.push(host, mallory);
    await sit(mallory, 2, 10_000_000, host);
    for (let i = 0; i < 9; i++) {
      if (i % 2 === 0) s.time.advance(60_000); // rebuys are limited to two a minute; a fresh window every two
      expect(await mallory.intent({ type: "REBUY", amount: 10_000_000 })).toMatchObject({ type: "ACK" });
    }
    s.time.advance(60_000);
    expect(await mallory.intent({ type: "REBUY", amount: 10_000_000 })).toMatchObject({ type: "REJECT", code: "CHIP_LIMIT" });
    await mallory.until(() => mallory.latest!.seats[1]!.player!.stack === 100_000_000, "stack at the cap");
  });

  it("a player's buy-ins in one session stop at 1,000,000,000, also across seat changes", async () => {
    // This checks the chip cap, not the rate limits: raise the rebuy and seat limits so ninety top-ups and ten seat
    // changes aren't throttled (reaching the cap the real way would take hours).
    const s = (srv = await startServer(undefined, { deps: { caps: { rebuysPerMinute: 10_000, rebuysPerHour: 10_000, seatInPerMinute: 10_000, seatInPerHour: 10_000 } } }));
    const t = await createTable(s.base);
    const host = await TestClient.connect(s.port, t.tableId, t.hostToken);
    const mallory = await TestClient.connect(s.port, t.tableId, await joinTable(s.base, t.inviteToken, "Mallory"));
    open.push(host, mallory);
    // Sit with 10,000,000, top up to 100,000,000, leave and come back: ten rounds bring 1,000,000,000.
    for (let round = 0; round < 10; round++) {
      s.time.advance(1000); // a new second for the per-connection message limit
      expect(await sit(mallory, 2, 10_000_000, host)).toMatchObject({ type: "ACK" });
      for (let i = 0; i < 9; i++) {
        if (i % 2 === 0) s.time.advance(60_000); // rebuys are limited to two a minute; a fresh window every two
        expect(await mallory.intent({ type: "REBUY", amount: 10_000_000 })).toMatchObject({ type: "ACK" });
      }
      expect(await mallory.intent({ type: "LEAVE_SEAT" })).toMatchObject({ type: "ACK" });
      await mallory.until(() => mallory.latest!.you.seat === null, "left");
    }
    expect(await mallory.intent({ type: "REQUEST_SEAT", seat: 2, nickname: "Mallory", stack: 10_000_000, away: false })).toMatchObject({ type: "REJECT", code: "CHIP_LIMIT" });
  });
});
