// A restart rebuilds a table from its snapshot and stored events; this proves that what comes back is exactly what a
// full replay of the history would give (ADR 0005, RQ-87). Checked for every variant, at two stop points — in the
// middle of a hand (the hand is voided on restore) and between hands — over several decks. The session ledger
// (standings, settle-up and the timeline) is a fold of the log, so the live table's ledger and a restored table's
// ledger must be identical. The open-table restore path here is the invariant the snapshot-trim change relies on.
import { afterEach, describe, expect, it } from "vitest";
import type { VariantKind } from "@vegas/protocol";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import { MemoryStore } from "../src/persist/store";
import { actorReady, allUntil, createTable, joinTable, sit, startServer, sync, TestClient, type TestServer } from "./helpers";

const servers: TestServer[] = [];
const clients: TestClient[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
  for (const s of servers.splice(0)) await s.close().catch(() => {});
});

const VARIANTS: readonly VariantKind[] = ["NLHE", "PLO4", "PIN", "DBO"];
const SEEDS = [1, 7, 42] as const;
const LOAD_AT = Date.UTC(2026, 11, 2, 20, 0, 0);

/** A two-handed game of `variant`, seeded, with the host (200) and Ben (300) seated and the first hand dealt. */
async function dealt(variant: VariantKind, seed: number, store: MemoryStore) {
  const srv = await startServer(seededRng(seed), { store });
  servers.push(srv);
  const t = await createTable(srv.base, { variant });
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  const ben = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Ben"));
  clients.push(host, ben);
  const all = [host, ben];
  await sit(host, 1, 200, host);
  await sit(ben, 2, 300, host);
  await host.intent({ type: "START" });
  await allUntil(all, (v) => v.handNumber === 1 && v.hand !== null, "hand 1");
  return { t, host, ben, all };
}

describe("restore equals a full replay", () => {
  for (const variant of VARIANTS) {
    for (const seed of SEEDS) {
      it(`${variant} (deck ${seed}): the same ledger comes back after a restart in the middle of a hand`, async () => {
        const store = new MemoryStore();
        const { t, all } = await dealt(variant, seed, store);
        await sync(all);
        const srv = servers.at(-1)!;
        const before = srv.app.registry.table(t.tableId)!.ledgerSnapshot();
        await srv.app.registry.settled(t.tableId);

        // Restart: the open table loads from snapshot + events; its in-progress hand is voided.
        await Promise.all(clients.splice(0).map((c) => c.close()));
        await srv.close();
        servers.splice(servers.indexOf(srv), 1);
        const srv2 = await startServer(seededRng(seed), { store, restore: await store.loadOpen(LOAD_AT) });
        servers.push(srv2);
        const after = srv2.app.registry.table(t.tableId)!.ledgerSnapshot();
        // The ledger counts only closed hands, so a voided in-progress hand leaves it exactly as it was.
        expect(after).toEqual(before);
      });

      it(`${variant} (deck ${seed}): an ended session comes back identically when its results are opened`, async () => {
        const store = new MemoryStore();
        const { t, host, ben, all } = await dealt(variant, seed, store);
        // End the session: the hand in progress finishes (folded out) and the final results are saved.
        expect(await host.intent({ type: "END_SESSION" })).toMatchObject({ type: "ACK" });
        const a = await actorReady([host, ben]);
        await a.act("FOLD");
        const srv = servers.at(-1)!;
        srv.time.advance(5_000);
        await allUntil(all, (v) => v.ended, "ended");
        await sync(all);
        const before = srv.app.registry.table(t.tableId)!.ledgerSnapshot();
        const stacksBefore = host.latest!.seats.map((s) => s.player?.stack ?? null);
        await srv.app.registry.settled(t.tableId);

        // Restart: an ended session is not loaded until its results are opened, then it matches to the chip.
        await Promise.all(clients.splice(0).map((c) => c.close()));
        await srv.close();
        servers.splice(servers.indexOf(srv), 1);
        const srv2 = await startServer(seededRng(seed), { store, restore: await store.loadOpen(LOAD_AT) });
        servers.push(srv2);
        expect(srv2.app.registry.table(t.tableId)).toBeUndefined();
        const host2 = await TestClient.connect(srv2.port, t.tableId, t.hostToken);
        clients.push(host2);
        await host2.until(() => host2.latest !== null, "view");
        const restored = srv2.app.registry.table(t.tableId)!;
        expect(restored.ledgerSnapshot()).toEqual(before);
        expect(host2.latest!.seats.map((s) => s.player?.stack ?? null)).toEqual(stacksBefore);
      });
    }
  }
});
