// WebSocket compression (owner, 2026-12-09; docs/security.md §3.4): permessage-deflate without context takeover in
// either direction, messages over 1 KiB only; clients that don't offer it still play uncompressed.
import type { Socket } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { createTable, startServer, type TestServer } from "./helpers";

let srv: TestServer;
beforeEach(async () => (srv = await startServer()));
afterEach(async () => srv.close());

/** Connects, says HELLO, and resolves with the first SNAPSHOT's size and the bytes that carried it. */
async function firstSnapshot(perMessageDeflate: boolean) {
  const t = await createTable(srv.base);
  const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`, { perMessageDeflate });
  let extensions = "";
  ws.once("upgrade", (res) => (extensions = String(res.headers["sec-websocket-extensions"] ?? "")));
  await new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });
  let wire = 0;
  (ws as unknown as { _socket: Socket })._socket.on("data", (b: Buffer) => (wire += b.length));
  const payload = await new Promise<number>((resolve) => {
    ws.on("message", (d: Buffer) => {
      if ((JSON.parse(d.toString()) as { type: string }).type === "SNAPSHOT") resolve(d.length);
    });
    ws.send(JSON.stringify({ type: "HELLO", tableId: t.tableId, guestToken: t.hostToken }));
  });
  ws.close();
  return { payload, wire, extensions };
}

describe("WebSocket compression", () => {
  it("negotiates permessage-deflate without context takeover, both ways, and compresses snapshots", async () => {
    const r = await firstSnapshot(true);
    expect(r.extensions).toContain("permessage-deflate");
    expect(r.extensions).toContain("server_no_context_takeover");
    expect(r.extensions).toContain("client_no_context_takeover");
    expect(r.payload).toBeGreaterThan(1024);
    // Every frame up to the snapshot, compressed, takes fewer bytes than the snapshot alone uncompressed.
    expect(r.wire).toBeLessThan(r.payload * 0.8);
  });

  it("a client that doesn't offer compression still gets the snapshot, uncompressed", async () => {
    const r = await firstSnapshot(false);
    expect(r.extensions).toBe("");
    expect(r.wire).toBeGreaterThanOrEqual(r.payload);
  });
});

describe("the server logs once whether compression was offered and taken (SEC-03)", () => {
  it("one line per start, no addresses or headers' values", async () => {
    const lines: string[] = [];
    const s = await startServer(undefined, { deps: { logger: (l) => lines.push(l) } });
    try {
      for (const perMessageDeflate of [true, false]) {
        const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { perMessageDeflate });
        await new Promise((r) => ws.once("open", r));
        ws.close();
      }
      expect(lines.filter((l) => l.startsWith("[vegas] WebSocket compression:"))).toEqual(["[vegas] WebSocket compression: offered by the client; negotiated"]);
    } finally {
      await s.close();
    }
  });
});
