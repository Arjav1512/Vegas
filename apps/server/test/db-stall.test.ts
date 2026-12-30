// When saving to the database has failed for 30 seconds, no new hand is dealt until it works again; the hand in
// progress still finishes (owner, 2026-12-29). Play never waits for the queue mid-hand (INV-13) — only the next deal
// is held back.
import { afterEach, describe, expect, it } from "vitest";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import { MemoryStore } from "../src/persist/store";
import { DB_RECHECK_MS } from "../src/table";
import type { ChatMessage } from "@vegas/protocol";
import { allUntil, createTable, joinTable, passive, sit, startServer, sync, TestClient, waitFor, type TestServer } from "./helpers";

const chatOf = (c: TestClient): ChatMessage[] => {
  let list: ChatMessage[] = [];
  for (const f of c.frames) if (f.type === "CHAT") list = f.replace ? [...f.messages] : [...list, ...f.messages];
  return list;
};
const sawDbStall = (c: TestClient) => chatOf(c).some((m) => m.text.includes("Saving to the server is failing"));

let srv: TestServer;
const open: TestClient[] = [];
let failing = false;
afterEach(async () => {
  failing = false; // let the outbox drain the stuck write, so close() does not hang
  await Promise.all(open.splice(0).map((c) => c.close()));
  await srv.close();
});

describe("a failing database stops new hands, and recovery resumes them", () => {
  it("deals no new hand once writes have been failing for 30s, then resumes once they work", async () => {
    failing = false;
    let failed = 0;
    let ok = 0;
    const store = new MemoryStore();
    const realWrite = store.write.bind(store);
    store.write = async (id, b) => {
      if (failing) {
        failed += 1;
        throw new Error("db unreachable");
      }
      ok += 1;
      return realWrite(id, b);
    };
    srv = await startServer(seededRng(7), { store });
    const t = await createTable(srv.base, {});
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const p2 = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "P2"));
    open.push(host, p2);
    await sit(host, 1, 200, host);
    await sit(p2, 2, 200, host);
    await host.intent({ type: "START" });
    await allUntil([host, p2], (v) => v.handNumber === 1 && v.hand !== null, "hand 1");
    await passive([host, p2], "fold");
    await allUntil([host, p2], (v) => v.hand === null || v.hand!.status === "POST_HAND", "hand 1 over");

    // The database goes down. Hands keep being dealt and played for a while — play must not stop the moment a write
    // fails — but each hand's writes fail, so the clock on the outage runs. Eventually a deal is held back.
    failing = true;
    for (let i = 0; i < 80 && !sawDbStall(host); i++) {
      const h = host.latest!.hand;
      if (h && h.status === "BETTING" && h.toAct !== null) {
        await waitFor(() => failed > 0, "a write has failed").catch(() => undefined);
        await passive([host, p2], "fold"); // play the dealt hand out — it is NOT interrupted by the DB being down
        await sync([host, p2]);
      } else {
        const until = srv.time.untilNext();
        if (!Number.isFinite(until)) break;
        srv.time.advance(until); // fire the next-hand timer (or, once blocked, the DB re-check)
        await sync([host, p2]);
      }
    }

    // Hands were dealt for a while, then a deal was held back once the outage passed 30s.
    expect(sawDbStall(host)).toBe(true);
    const blockedAt = host.latest!.handNumber;
    expect(blockedAt).toBeGreaterThanOrEqual(2);
    expect(host.latest!.hand).toBeNull();

    // While it stays down, the re-check keeps finding it down and still deals nothing.
    const okBefore = ok;
    srv.time.advance(DB_RECHECK_MS);
    await sync([host, p2]);
    expect(host.latest!.handNumber).toBe(blockedAt);
    expect(host.latest!.hand).toBeNull();

    // The database comes back: the stuck write drains, and the next re-check deals the held-back hand.
    failing = false;
    await waitFor(() => ok > okBefore, "a write succeeded again");
    srv.time.advance(srv.time.untilNext());
    await allUntil([host, p2], (v) => v.handNumber > blockedAt && v.hand !== null, "a new hand is dealt once the DB is back");
  });
});
