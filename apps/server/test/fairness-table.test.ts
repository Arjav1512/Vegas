// Verifiable shuffle at a live table (FAIRNESS on; docs/verifiable-shuffle.md): each hand's commitments reach the
// players before the deal, the seed never leaves the server during the session, and after the session the reveal
// (to players dealt in only) lets the standalone verifier recompute every deck and match every card a player saw.
import { createHash } from "node:crypto";
import { dealLayout } from "@vegas/engine";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error: a plain .mjs script without types (deliberately independent of the app's code)
import { checkHand } from "../../../scripts/verify-shuffle.mjs";
import { allUntil, createTable, joinTable, passive, post, sit, startServer, TestClient, type TestServer } from "./helpers";

const open: TestClient[] = [];
let srv: TestServer;
afterEach(async () => {
  for (const c of open.splice(0)) c.close();
  await srv?.close();
});

/** A deterministic seed source: hand n gets sha256("seed n"). */
function seeds() {
  let n = 0;
  return { seed: () => createHash("sha256").update(`seed ${++n}`).digest() };
}

describe("verifiable shuffle at the table", () => {
  it("commitments before the deal, no seed during play, a reveal that verifies, only for players dealt in", async () => {
    srv = await startServer(undefined, { deps: { fairness: seeds() } });
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    const watcherToken = await joinTable(srv.base, t.inviteToken, "Wes");
    const watcher = await TestClient.connect(srv.port, t.tableId, watcherToken);
    open.push(host, ben, watcher);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    expect(await host.intent({ type: "START" })).toMatchObject({ type: "ACK" });
    await allUntil([host, ben], (v) => v.hand !== null && v.handNumber === 1, "hand 1");

    // Ben's device keeps the commitments and his own cards as he saw them during the hand.
    const commit = ben.latest!.fairness!;
    expect(commit).toMatchObject({ fairnessVersion: 1, hand: 1 });
    expect(commit.serverCommit).toMatch(/^[0-9a-f]{64}$/);
    const mine = ben.latest!.hand!.seats.find((s) => s.seat === 2)!.cards!.map(String);
    expect(mine).toHaveLength(2);

    // Before the session ends there's nothing to reveal.
    expect((await post(srv.base, `/api/tables/${t.tableId}/fairness`, { guestToken: benToken })).status).toBe(404);
    while (host.latest!.hand?.status === "BETTING") await passive([host, ben], "fold");
    await host.intent({ type: "END_SESSION" });
    await srv.time.advance(10_000);
    await allUntil([host, ben], (v) => v.ended, "ended");

    // The seed never went to any client during the session.
    const seed1 = createHash("sha256").update("seed 1").digest("hex");
    for (const c of [host, ben, watcher]) expect(JSON.stringify(c.frames)).not.toContain(seed1);

    // Wes watched but was never dealt in: no reveal for him (security.md §5.7).
    expect((await post(srv.base, `/api/tables/${t.tableId}/fairness`, { guestToken: watcherToken })).status).toBe(404);
    expect((await post(srv.base, `/api/tables/${t.tableId}/fairness`, { guestToken: "not-a-token-of-this-table-0000" })).status).toBe(401);

    const r = await post(srv.base, `/api/tables/${t.tableId}/fairness`, { guestToken: benToken });
    expect(r.status).toBe(200);
    const bundle = r.body as { fairnessVersion: number; tableId: string; hands: { hand: number; serverSeed: string; serverCommit: string; deckCommit: string; clientSeeds: unknown[] }[] };
    expect(bundle.fairnessVersion).toBe(1);
    expect(bundle.hands[0]!.serverSeed).toBe(seed1);

    // The standalone verifier, against what Ben's device saw: the commitment, and his two cards at their positions.
    // Heads-up the button (seat 1, the host) deals to the other seat first: Ben is first in deal order.
    const layout = dealLayout(2, 2, 1);
    const seen = layout.holes[0]!.map((position, k) => ({ position, card: mine[k]! }));
    const res = checkHand(bundle.tableId, bundle.hands[0]!, { hand: 1, serverCommit: commit.serverCommit, seen });
    expect(res.result).toBe("deck matches (server seed only)");

    // The same reveal over the table's connection (the results page: a guest's seat token is forgotten by then).
    expect(await ben.intent({ type: "FAIRNESS_REVEAL" })).toMatchObject({ type: "ACK" });
    const msg = ben.frames.find((f) => f.type === "FAIRNESS_REVEAL") as { reveal: typeof bundle } | undefined;
    expect(msg?.reveal).toEqual(bundle);
    expect(await watcher.intent({ type: "FAIRNESS_REVEAL" })).toMatchObject({ type: "REJECT", code: "NOT_FOUND" });
    expect(ben.latest!.shuffleVerifiable).toBe(true);
  });

  it("off by default: no commitments, no fairness events, no reveal", async () => {
    srv = await startServer();
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    open.push(host, ben);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    await host.intent({ type: "START" });
    await allUntil([host, ben], (v) => v.hand !== null, "hand 1");
    expect(ben.latest!.fairness).toBeUndefined();
    expect(srv.log.read(`${t.tableId}:hand:1`).some((e) => e.type.startsWith("FAIRNESS"))).toBe(false);
  });
});
