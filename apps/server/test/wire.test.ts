// Compression inside our own messages (D7, security.md §3.4): each message on its own, never one with cards, only
// when big enough and smaller; used only where WebSocket compression wasn't negotiated and the client asked.
import { inflateRawSync } from "node:zlib";
import type { TableView } from "@vegas/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { carriesCards, COMPRESS_MIN, encodeForWire } from "../src/wire";
import { allUntil, createTable, joinTable, sit, startServer, TestClient, type TestServer } from "./helpers";

describe("encodeForWire", () => {
  const big = { type: "CHAT", messages: Array.from({ length: 20 }, (_, i) => ({ id: i, text: "nice hand, well played" })) };

  it("compresses a big message without cards, alone (inflates with no shared dictionary)", () => {
    const out = encodeForWire(big, true);
    expect(Buffer.isBuffer(out)).toBe(true);
    expect(JSON.parse(inflateRawSync(out as Buffer).toString())).toEqual(big);
    expect((out as Buffer).length).toBeLessThan(JSON.stringify(big).length);
  });

  it("never compresses a message that mentions a card, hole cards or not", () => {
    for (const card of ["Ah", "Td", "2c", "9s"]) {
      const msg = { ...big, table: { hand: { seats: [{ seat: 1, cards: [card, "Kd"] }] } } };
      expect(carriesCards(JSON.stringify(msg))).toBe(true);
      expect(typeof encodeForWire(msg, true)).toBe("string");
    }
    // Inside other text, too: a log line naming cards.
    expect(carriesCards(JSON.stringify({ log: ["You were dealt Ah Kd"] }))).toBe(true);
    expect(carriesCards(JSON.stringify({ nickname: "Thad", id: "tbl_9xQz" }))).toBe(false);
    // A diff that deals your cards: the path names "cards", the value is the cards.
    expect(typeof encodeForWire({ type: "SNAPSHOT_DIFF", ops: [[["hand", "seats", 2, "cards"], ["Qh", "Qs"]]], pad: "x".repeat(400) }, true)).toBe("string");
  });

  it("small messages, and connections that didn't ask, stay text", () => {
    expect(typeof encodeForWire({ type: "PONG", t: 1, serverNow: 2 }, true)).toBe("string");
    expect(JSON.stringify(big).length).toBeGreaterThan(COMPRESS_MIN);
    expect(typeof encodeForWire(big, false)).toBe("string");
  });
});

describe("D7 on a live connection, as behind Render's edge (no WebSocket compression)", () => {
  let srv: TestServer;
  const open: TestClient[] = [];
  afterEach(async () => {
    for (const c of open.splice(0)) c.close();
    await srv?.close();
  });

  it("card-free big messages come compressed; a player's own cards only ever as text; nothing without asking", async () => {
    srv = await startServer(undefined, { deps: { wsDeflate: false } });
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    // Ben unpacks compressed frames, like the browser behind Render's edge; the host doesn't ask.
    const ben = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Ben"), { compress: true });
    open.push(host, ben);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    await host.intent({ type: "START" });
    await allUntil([host, ben], (v: TableView) => v.hand !== null && (v.hand.seats.find((s) => s.seat === v.you.seat)?.cards?.length ?? 0) > 0, "cards dealt");
    expect(ben.binaryFrames).toBeGreaterThan(0);
    expect(ben.binaryFramesWithCards).toBe(0); // his hole cards came, but never in a compressed frame
    expect(ben.latest!.hand!.seats.find((s) => s.seat === 2)!.cards).toHaveLength(2);
    expect(host.binaryFrames).toBe(0);
  });
});
