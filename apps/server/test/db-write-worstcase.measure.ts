// Measurement (owner's cost brief): worst-case bytes a single table writes to the database in an hour, with the live
// rate limits in place and a hostile host plus a full 40 participants. Not a pass/fail guard — it prints a breakdown so
// the owner can see the number and decide whether to tighten the write-triggering limits. Run:
//   npx vitest run apps/server/test/db-write-worstcase.measure.ts
import { describe, expect, it } from "vitest";
import { createTable, joinTable, sit, startServer, TestClient, type TestServer } from "./helpers";
import { MemoryStore, type Batch } from "../src/persist/store";

/** Delegates to MemoryStore but measures the bytes of each batch, split into the snapshot row and everything else. */
class CountingStore extends MemoryStore {
  total = 0;
  snapshotBytes = 0;
  otherBytes = 0;
  batches = 0;
  snapshotRows = 0;
  lastSnapshotStateBytes = 0;
  override async write(tableId: string, b: Batch): Promise<void> {
    const snap = b.snapshot ? Buffer.byteLength(JSON.stringify(b.snapshot)) : 0;
    const rest = Buffer.byteLength(JSON.stringify({ ...b, snapshot: undefined }));
    this.total += snap + rest;
    this.snapshotBytes += snap;
    this.otherBytes += rest;
    this.batches += 1;
    if (b.snapshot) {
      this.snapshotRows += 1;
      this.lastSnapshotStateBytes = Buffer.byteLength(JSON.stringify(b.snapshot.state));
    }
    await super.write(tableId, b);
  }
  reset() {
    this.total = this.snapshotBytes = this.otherBytes = this.batches = this.snapshotRows = 0;
  }
}

const PARTICIPANTS = 40; // socketsPerIp cap; a full hostile table (owner's worst case)
const SEATS = 9;

describe("worst-case DB write volume for one table (measurement, not a guard)", () => {
  it("prints bytes per hour with the live limits, a hostile host and 40 participants", async () => {
    const store = new CountingStore();
    // The limit overrides below are only to BUILD the 40-participant table quickly; they do not affect the per-action
    // DB byte sizes we measure (those come from the real event and snapshot shapes).
    const srv: TestServer = await startServer(undefined, {
      store,
      deps: { limits: { joinPerMinute: 10_000, wsOpensPerMinute: 10_000, wsOpensPerParticipant: 10_000, socketsPerIp: 10_000 } },
    });
    const clients: TestClient[] = [];
    try {
      const t = await createTable(srv.base, { maxSeats: SEATS });
      const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
      clients.push(host);
      await sit(host, 1, 1_000_000);
      // Seat the rest of the nine; then fill to forty with connected spectators (each a participant in the snapshot).
      const seated: TestClient[] = [host];
      for (let seat = 2; seat <= SEATS; seat++) {
        const c = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, `S${seat}`));
        clients.push(c);
        await sit(c, seat, 1_000_000, host);
        seated.push(c);
      }
      for (let i = SEATS + 1; i <= PARTICIPANTS; i++) {
        const c = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, `P${i}`));
        clients.push(c);
        await c.until(() => c.latest !== null, "spectator snapshot");
      }

      // Let the setup's writes settle, then measure single actions.
      await new Promise((r) => setTimeout(r, 20));
      const measure = async (label: string, fn: () => Promise<unknown>) => {
        store.reset();
        await fn();
        await new Promise((r) => setTimeout(r, 20)); // the end-of-tick persist microtask + any chip-write hold
        return { label, total: store.total, snapshot: store.snapshotBytes, other: store.otherBytes, batches: store.batches, rows: store.snapshotRows };
      };

      // Establish a known value first (allowRebuys defaults on), then measure the flip that really changes it.
      await host.intent({ type: "UPDATE_SETTINGS", settings: { allowRebuys: false } });
      await new Promise((r) => setTimeout(r, 20));
      const settings = await measure("host SETTINGS_CHANGED", () => host.intent({ type: "UPDATE_SETTINGS", settings: { allowRebuys: true } }));
      const rebuy = await measure("seated REBUY", () => seated[1]!.intent({ type: "REBUY", amount: 50 }));
      const seatChange = await measure("seated SIT_OUT", () => seated[2]!.intent({ type: "SIT_OUT" }));

      const snapStateBytes = store.lastSnapshotStateBytes;

      // Live write-triggering limits after the 2026-12-28 rework (apps/server/src/table.ts). The HOUR caps, not the
      // minute caps, set the worst case now:
      //   host/config: token bucket 20, +1 per 5 s   -> sustained 720/hr
      //   rebuys (+ chip requests): 30/hour per seat -> 30 * 9 = 270/hr
      //   seat writes: SIT_IN and REQUEST_SEAT share 30/hour per participant; sitting out and leaving are never refused
      //     but each can only follow a limited sit-in or seat request, so a seat's writes are at most ~2 * 30 = 60/hr;
      //     only the 9 seated churn                   -> 60 * 9 = 540/hr
      const HOST_PER_HOUR = 3600 / 5; // one token every 5 s
      const REBUYS_PER_HOUR = 30 * SEATS;
      const SEAT_WRITES_PER_HOUR = 60 * SEATS;
      const hostPerHour = HOST_PER_HOUR * settings.total;
      const rebuyPerHour = REBUYS_PER_HOUR * rebuy.total;
      const seatPerHour = SEAT_WRITES_PER_HOUR * seatChange.total;
      const totalPerHour = hostPerHour + rebuyPerHour + seatPerHour;

      const kb = (n: number) => `${(n / 1024).toFixed(1)} KiB`;
      const mb = (n: number) => `${(n / 1_000_000).toFixed(1)} MB`;
      console.log(
        `\n=== Worst-case DB writes, one table, ${PARTICIPANTS} participants, ${SEATS} seated (hour caps) ===\n` +
          `snapshot state (40 participants): ${kb(snapStateBytes)}\n` +
          `per host SETTINGS_CHANGED: ${kb(settings.total)} (snapshot ${kb(settings.snapshot)})\n` +
          `per seated REBUY:          ${kb(rebuy.total)} (snapshot ${kb(rebuy.snapshot)})\n` +
          `per seated SIT_OUT:        ${kb(seatChange.total)} (snapshot ${kb(seatChange.snapshot)})\n` +
          `host config @ 1 per 5 s:      ${HOST_PER_HOUR}/hr -> ${mb(hostPerHour)}/hr\n` +
          `rebuys @ 30/hr/seat (9):      ${REBUYS_PER_HOUR}/hr -> ${mb(rebuyPerHour)}/hr\n` +
          `seat writes @ ~60/hr/seat (9): ${SEAT_WRITES_PER_HOUR}/hr -> ${mb(seatPerHour)}/hr\n` +
          `TOTAL (all participant-driven write paths): ${mb(totalPerHour)}/hr   [threshold 50 MB/hr]\n`,
      );

      expect(settings.total).toBeGreaterThan(0);
      expect(rebuy.total).toBeGreaterThan(0);
      expect(seatChange.total).toBeGreaterThan(0);
      expect(snapStateBytes).toBeGreaterThan(0);
    } finally {
      await Promise.all(clients.map((c) => c.close()));
      await srv.close();
    }
  });
});
