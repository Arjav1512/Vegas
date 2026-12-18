// A retired server does nothing more (audit BUG-1, 2026-12-17). During a deploy the old server hands its tables to
// the new one and retires. If it still held a timer, it could deal a hand, end an idle session or hand over the host
// after the new server had taken the tables. The case found: the deal waiting for a player's seed.
import { createHash } from "node:crypto";
import type { TableView } from "@vegas/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { clientCommit } from "../src/fairness";
import { allUntil, closeHandled, createTable, joinTable, sit, startServer, sync, TestClient, type TestServer } from "./helpers";

const open: TestClient[] = [];
let srv: TestServer;
afterEach(async () => {
  for (const c of open.splice(0)) c.close();
  await srv?.close();
});

const seedFor = (who: string, hand: number) => createHash("sha256").update(`${who} ${hand}`).digest();
const streamsOf = (tableId: string) => [`${tableId}:session`, `${tableId}:hand:1`];
const eventCount = (tableId: string) => streamsOf(tableId).reduce((n, s) => n + srv.log.read(s).length, 0);

describe("a retired server does nothing more (BUG-1)", () => {
  it("retiring while the deal waits for a player's seed: no hand is dealt and nothing more is written", async () => {
    let n = 0;
    srv = await startServer(undefined, { deps: { fairness: { seed: () => createHash("sha256").update(`seed ${++n}`).digest() } } });
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    open.push(host, ben);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);

    // Both commit to a seed; only the host reveals, so the deal waits for Ben's (up to 2 s).
    // A commit gets no reply: a PING after it on the same socket proves the server has it before START.
    for (const c of [host, ben]) {
      c.sendRaw({ type: "SEED_COMMIT", hand: 1, commit: clientCommit(t.tableId, 1, c.latest!.you.alias, seedFor(c.name, 1)).toString("hex") });
      c.sendRaw({ type: "PING", t: 1 });
      await c.until(() => c.frames.some((f) => f.type === "PONG"), "commit received");
    }
    await host.intent({ type: "START" });
    await allUntil([host, ben], (v: TableView) => v.fairnessNext?.reveal === true, "commits closed");
    host.sendRaw({ type: "SEED_REVEAL", hand: 1, seed: seedFor(host.name, 1).toString("hex") });
    await sync([host, ben]);
    expect(host.latest!.hand).toBeNull();

    // A newer server takes over: this one retires, and its sockets close.
    await srv.app.retire();
    await host.until(() => host.closed, "host closed");
    await ben.until(() => ben.closed, "ben closed");
    await closeHandled(srv, t.tableId, host.latest!.you.alias);
    await closeHandled(srv, t.tableId, ben.latest!.you.alias);
    const written = eventCount(t.tableId);

    // Past the seed window, the 5-minute host hand-over and the 2-hour idle end. Before the fix, hand 1 was dealt
    // here (and the timers dealt two more), and the idle end would have closed the session.
    srv.time.advance(3 * 60 * 60 * 1000);
    await new Promise((r) => setTimeout(r, 20));
    expect(srv.log.read(`${t.tableId}:hand:1`)).toEqual([]);
    expect(eventCount(t.tableId)).toBe(written);
  });
});
