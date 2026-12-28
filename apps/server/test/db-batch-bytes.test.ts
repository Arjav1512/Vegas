// batchBytes must never count less than what actually goes to the database (owner, 2026-12-28). It is an estimate (it
// does not encrypt or build SQL), so this plays real hands with 2, 6 and 9 players, records every batch, and checks the
// estimate against the real size of each: the actual column values, each public payload as its JSON, and each PRIVATE
// payload at its true encrypted length. If a change made the estimate too low this fails.
import { afterEach, describe, expect, it } from "vitest";
import { batchBytes } from "../src/bandwidth";
import { encryptPayload } from "../src/persist/crypto";
import { MemoryStore, type Batch } from "../src/persist/store";
import { allUntil, createTable, joinTable, passive, sit, startServer, TestClient, type TestServer } from "./helpers";

const KEY = Buffer.alloc(32, 7); // any 32-byte key: the ciphertext LENGTH does not depend on the key

/** The real bytes of a batch's data on the wire: the column values plus each payload (public JSON, or private ciphertext). */
function realBytes(b: Batch, tableId: string): number {
  const json = (v: unknown): number => Buffer.byteLength(JSON.stringify(v ?? null));
  let n = 0;
  for (const e of b.events ?? []) {
    // The scalar columns actually stored for this row (stream id, table id, type, visibility, timestamp, numbers).
    n += Buffer.byteLength(e.streamId) + Buffer.byteLength(tableId) + Buffer.byteLength(e.type) + Buffer.byteLength(e.visibility) + Buffer.byteLength(e.occurredAt) + 16;
    n += e.visibility === "PUBLIC" ? json(e.payload) : encryptPayload(KEY, e.streamId, e.seq, e.payload).length;
  }
  if (b.snapshot) n += json(b.snapshot.state) + Buffer.byteLength(tableId) + 24;
  if (b.table) n += Buffer.byteLength(b.table.id) + Buffer.byteLength(b.table.name) + json(b.table.config) + json(b.table.settings) + 40;
  for (const i of b.invites ?? []) n += Buffer.byteLength(i.tokenHash) + Buffer.byteLength(tableId) + 48;
  for (const p of b.participants ?? []) n += Buffer.byteLength(p.alias) + Buffer.byteLength(p.guestTokenHash ?? "") + Buffer.byteLength(tableId) + 32;
  for (const _ of b.accounts ?? []) n += 64;
  for (const _ of b.results ?? []) n += 128;
  for (const _ of b.settlements ?? []) n += 96;
  for (const _ of b.payments ?? []) n += 96;
  return n;
}

class RecordingStore extends MemoryStore {
  readonly batches: { tableId: string; batch: Batch }[] = [];
  override async write(tableId: string, b: Batch): Promise<void> {
    this.batches.push({ tableId, batch: structuredClone(b) });
    await super.write(tableId, b);
  }
}

let srv: TestServer;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await srv.close();
});

async function playOneHand(players: number): Promise<RecordingStore> {
  const store = new RecordingStore();
  srv = await startServer(undefined, { store, deps: { limits: { joinPerMinute: 1000 } } });
  const t = await createTable(srv.base, { maxSeats: players });
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  open.push(host);
  const all = [host];
  await sit(host, 1, 1000);
  for (let seat = 2; seat <= players; seat++) {
    const c = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, `P${seat}`));
    open.push(c);
    await sit(c, seat, 1000, host);
    all.push(c);
  }
  expect(await host.intent({ type: "START" })).toMatchObject({ type: "ACK" });
  await allUntil(all, (v) => v.handNumber === 1 && v.turn !== null, "hand 1 dealt");
  // The hole cards (encrypted) are dealt before any betting, so a quick preflop fold-out is enough to exercise them.
  const betting = () => all[0]!.latest?.hand?.status === "BETTING";
  for (let guard = 0; guard < 40 && betting(); guard++) await passive(all, "checkfold");
  await allUntil(all, (v) => (v.hand ? v.hand.status !== "BETTING" : false), "past betting");
  return store;
}

describe("batchBytes never counts less than the real database write", () => {
  for (const players of [2, 6, 9]) {
    it(`holds for a ${players}-player hand, including the encrypted hole cards`, async () => {
      const store = await playOneHand(players);
      expect(store.batches.length).toBeGreaterThan(0);
      let sawPrivate = false;
      for (const { tableId, batch } of store.batches) {
        if ((batch.events ?? []).some((e) => e.visibility !== "PUBLIC")) sawPrivate = true;
        expect(batchBytes(batch)).toBeGreaterThanOrEqual(realBytes(batch, tableId));
      }
      expect(sawPrivate).toBe(true); // the hand really did write encrypted payloads
    });
  }
});
