// A bomb pot must never freeze the table, and a scheduled one must not be skipped (owner, 2026-12-28). Players waiting
// to post the big blind sit out a bomb pot (§15.2). When that leaves fewer than two players the table used to deal no
// hand at all and sit there frozen, the bomb still pending, even though enough players were seated for a normal hand —
// and a scheduled bomb (every N hands) would then be skipped. Now the bomb is held over, a normal hand is dealt so the
// waiters post their blind, and the bomb lands the next hand.
import { afterEach, describe, expect, it } from "vitest";
import { actorReady, allUntil, createTable, joinTable, sit, startServer, sync, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await srv.close();
});

/** Marks the player in `seat` as waiting to post the big blind, as a player who sat down after the game began is. */
function setWaitingForBigBlind(tableId: string, seat: number) {
  const table = srv.app.registry.table(tableId)!;
  [...table.participants.values()].find((p) => p.seat === seat)!.needsBigBlind = true;
}

describe("a bomb pot never freezes the table", () => {
  it("a called bomb holds over (not freeze) when only one player isn't waiting for the big blind", async () => {
    srv = await startServer();
    const t = await createTable(srv.base, {});
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const p2 = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "P2"));
    open.push(host, p2);
    await sit(host, 1, 200, host);
    await sit(p2, 2, 200, host);
    setWaitingForBigBlind(t.tableId, 2);

    await host.intent({ type: "TRIGGER_BOMB_POT", on: true });
    await host.intent({ type: "START" });

    // Two players are seated, so a hand must be dealt — the table must not freeze with no hand.
    await allUntil([host, p2], (v) => v.hand !== null, "a hand is dealt");
    await sync([host, p2]);
    // Only one player was not waiting for the big blind, so the bomb could not run: this hand is a normal one and the
    // bomb is held over for the next.
    expect(host.latest!.hand!.bombPot).toBe(false);
    expect(host.latest!.bombPotNext).toBe(true);

    // Play that normal hand out; P2 posts the big blind, so next hand the bomb finally lands.
    await (await actorReady([host, p2])).act("FOLD");
    await allUntil([host, p2], (v) => v.hand === null || v.hand!.status === "POST_HAND", "hand 1 over");
    srv.time.advance(60_000);
    await allUntil([host, p2], (v) => v.handNumber === 2 && v.hand !== null, "hand 2 (the bomb)");
    expect(host.latest!.hand!.bombPot).toBe(true);
    expect(host.latest!.bombPotNext).toBe(false);
  });

  it("a scheduled bomb (every N hands) is held over, not skipped, when too few can play it that hand", async () => {
    srv = await startServer();
    const t = await createTable(srv.base, { settings: { bombPotEvery: 2 } });
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const p2 = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "P2"));
    open.push(host, p2);
    await sit(host, 1, 200, host);
    await sit(p2, 2, 200, host);

    // Hand 1 is a normal hand (the schedule makes hand 2 the bomb). Play it out.
    await host.intent({ type: "START" });
    await allUntil([host, p2], (v) => v.handNumber === 1 && v.hand !== null, "hand 1");
    expect(host.latest!.hand!.bombPot).toBe(false);
    await (await actorReady([host, p2])).act("FOLD");
    await allUntil([host, p2], (v) => v.hand === null || v.hand!.status === "POST_HAND", "hand 1 over");

    // Before the scheduled bomb (hand 2), P2 becomes a big-blind waiter, so only one player could play the bomb.
    setWaitingForBigBlind(t.tableId, 2);
    srv.time.advance(60_000);

    // Hand 2 was the scheduled bomb but could not run: a normal hand is dealt and the bomb is held over — NOT skipped.
    await allUntil([host, p2], (v) => v.handNumber === 2 && v.hand !== null, "hand 2 dealt (not frozen)");
    expect(host.latest!.hand!.bombPot).toBe(false);
    expect(host.latest!.bombPotNext).toBe(true);

    // Hand 3: both play, so the held-over bomb finally lands.
    await (await actorReady([host, p2])).act("FOLD");
    await allUntil([host, p2], (v) => v.hand === null || v.hand!.status === "POST_HAND", "hand 2 over");
    srv.time.advance(60_000);
    await allUntil([host, p2], (v) => v.handNumber === 3 && v.hand !== null, "hand 3 (the held-over bomb)");
    expect(host.latest!.hand!.bombPot).toBe(true);
    expect(host.latest!.bombPotNext).toBe(false);
  });
});
