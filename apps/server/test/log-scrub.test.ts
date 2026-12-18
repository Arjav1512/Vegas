// The log check docs/security.md §8.2 promises: nothing the server logs, or writes to the console, carries a card, a
// seed or a token. A whole session runs with the verifiable shuffle on: hands to a fold and to an all-in showdown,
// rejected frames, an exception whose message holds cards and a seed, the end of the session and the reveal. Every
// line is then checked for card-shaped words, long hex strings and each secret the session used.
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Table } from "../src/table";
import { allUntil, createTable, joinTable, passive, post, sit, startServer, TestClient, type TestServer } from "./helpers";

const open: TestClient[] = [];
let srv: TestServer;
afterEach(async () => {
  vi.restoreAllMocks();
  for (const c of open.splice(0)) c.close();
  await srv?.close();
});

/** Moves the server's clock a second at a time, letting it act in between, until `done` (or 5 minutes pass). */
async function runClock(done: () => boolean): Promise<void> {
  for (let i = 0; i < 300 && !done(); i++) {
    srv.time.advance(1_000);
    await new Promise((r) => setTimeout(r, 2));
  }
}

const betting = (c: TestClient) => c.latest?.hand?.status === "BETTING";
const seedHex = (n: number) => createHash("sha256").update(`seed ${n}`).digest("hex");

/** A card such as `Ah` or `Td` standing alone (ids like `tbl_…` are removed first: their random letters can look like one). */
const CARD = /(?<![A-Za-z0-9])[2-9TJQKA][cdhs](?![A-Za-z0-9])/;
const ID = /\b(?:tbl|gst|usr|ses|hand|stl|pay|evt|sp)_[A-Za-z0-9_-]+/g;
const LONG_HEX = /[0-9a-f]{32,}/i;

describe("nothing private reaches the logs (security.md §8.2)", () => {
  it("no card, seed or token in any log or console line, through a whole session with the shuffle on", async () => {
    const lines: string[] = [];
    for (const m of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, m).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(" "));
      });
    }
    let n = 0;
    srv = await startServer(undefined, {
      deps: { logger: (l) => lines.push(l), fairness: { seed: () => createHash("sha256").update(`seed ${++n}`).digest() } },
    });
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    open.push(host, ben);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    expect(await host.intent({ type: "START" })).toMatchObject({ type: "ACK" });

    // Every card either player was dealt, as their own frames showed them.
    const seen = new Set<string>();
    const collect = () => {
      for (const c of [host, ben, ...open]) for (const s of c.latest?.hand?.seats ?? []) for (const card of s.cards ?? []) if (card) seen.add(String(card));
    };

    // Hand 1 ends with a fold.
    await allUntil([host, ben], (v) => v.hand !== null && v.handNumber === 1, "hand 1");
    collect();
    while (betting(host)) await passive([host, ben], "fold");

    // Rejected and malformed frames, and an exception whose message holds cards and a seed.
    host.sendRaw({ type: "ACTION", intentId: "bad-1", handNumber: 99, action: "RAISE", amount: -1 });
    host.sendRaw("not json");
    const original = Table.prototype.handle;
    Table.prototype.handle = () => {
      throw new Error(`boom Ah Kd ${seedHex(1)} ${benToken}`);
    };
    try {
      ben.sendRaw({ type: "PAUSE", intentId: "x1" });
      await ben.until(() => ben.closed, "closed");
    } finally {
      Table.prototype.handle = original;
    }
    const ben2 = await TestClient.connect(srv.port, t.tableId, benToken);
    open.push(ben2);

    // Hand 2 goes all in to a showdown.
    await runClock(() => host.latest?.handNumber === 2 && host.latest.hand !== null);
    await allUntil([host, ben2], (v) => v.hand !== null && v.handNumber === 2, "hand 2");
    collect();
    while (betting(host)) await passive([host, ben2], "shove");
    await runClock(() => host.latest!.hand?.seats.every((s) => s.cards?.some(Boolean)) === true);
    collect();

    // The end of the session and the reveal.
    await host.intent({ type: "END_SESSION" });
    await runClock(() => host.latest?.ended === true && ben2.latest?.ended === true);
    await allUntil([host, ben2], (v) => v.ended, "ended");
    expect((await post(srv.base, `/api/tables/${t.tableId}/fairness`, { guestToken: benToken })).status).toBe(200);

    expect(seen.size).toBeGreaterThanOrEqual(4);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.some((l) => l.includes("error handling a WebSocket message"))).toBe(true);
    const secrets = [t.hostToken, benToken, t.inviteToken, seedHex(1), seedHex(2), seedHex(3)];
    for (const line of lines) {
      for (const secret of secrets) expect(line).not.toContain(secret);
      expect(line).not.toMatch(LONG_HEX);
      expect(line.replace(ID, "ID")).not.toMatch(CARD);
    }
  });
});
