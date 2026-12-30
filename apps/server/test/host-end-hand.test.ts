// A host must not be able to end another player's hand (owner, 2026-12-28). Removing a player, or marking them away,
// takes effect after the current hand; until then the player stays connected, keeps their seat and their normal action
// timer, and may act and reconnect. Only when the hand closes are they actually removed / sat out.
import { afterEach, describe, expect, it } from "vitest";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import { MemoryStore } from "../src/persist/store";
import { actorReady, allUntil, createTable, joinTable, sit, startServer, sync, TestClient, waitFor, type TestServer } from "./helpers";

let srv: TestServer;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await srv.close();
});

/** A table with three seated guests in a hand, the host unseated (so the player whose turn it is is always a guest). */
async function threeInAHand() {
  srv = await startServer();
  const t = await createTable(srv.base, { maxSeats: 9 });
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  open.push(host);
  const guests: TestClient[] = [];
  const tokens: Record<number, string> = {};
  for (let seat = 1; seat <= 3; seat++) {
    const token = await joinTable(srv.base, t.inviteToken, `P${seat}`);
    tokens[seat] = token;
    const c = await TestClient.connect(srv.port, t.tableId, token);
    open.push(c);
    await sit(c, seat, 200, host);
    guests.push(c);
  }
  await host.intent({ type: "START" });
  await allUntil([host, ...guests], (v) => v.handNumber === 1 && v.turn !== null, "hand 1");
  return { t, host, guests, tokens };
}

/** Raise if the player can; otherwise check, otherwise call — any of these proves they are a full participant. */
async function actOn(c: TestClient) {
  await c.until(() => c.latest!.legal !== null, "legal actions");
  const legal = c.latest!.legal!;
  if (legal.raise) return c.act("RAISE", legal.raise.min);
  return c.act(legal.canCheck ? "CHECK" : "CALL");
}

describe("a host cannot end another player's hand", () => {
  it("a removed player stays connected, keeps their turn, can still act and reconnect; removal lands at hand end", async () => {
    const { t, host, guests, tokens } = await threeInAHand();
    const actor = await actorReady(guests);
    const actorSeat = actor.seat!;
    const alias = actor.latest!.you.alias;
    const others = guests.filter((g) => g !== actor);

    expect(await host.intent({ type: "REMOVE_PLAYER", alias })).toMatchObject({ type: "ACK" });
    await sync([host, ...others]);

    // The host did not end their hand: the seat is still in, not folded, it is still their turn, and their socket is
    // still open and still holding the seat.
    const seatView = others[0]!.latest!.hand!.seats.find((s) => s.seat === actorSeat)!;
    expect(seatView.folded).toBe(false);
    expect(others[0]!.latest!.hand!.toAct).toBe(actorSeat);
    expect(actor.closed).toBe(false);
    expect(actor.latest!.you.seat).toBe(actorSeat);
    // Still seated at the table (not yet removed).
    expect(host.latest!.seats.find((s) => s.seat === actorSeat)!.player).not.toBeNull();

    // They can reconnect mid-hand: a fresh socket for the same identity is accepted (not met with REMOVED).
    const rejoin = await TestClient.connect(srv.port, t.tableId, tokens[actorSeat]!);
    open.push(rejoin);
    expect(rejoin.closed).toBe(false);
    expect(rejoin.latest!.hand!.toAct).toBe(actorSeat);

    // They can still act — a raise is accepted and the turn moves on.
    const reply = await actOn(actor);
    expect(reply).toMatchObject({ type: "ACK" });
    await sync([host, ...others]);
    expect(others[0]!.latest!.hand!.toAct).not.toBe(actorSeat);

    // End the hand: the two opponents fold to the removed player, who is still in it.
    for (let i = 0; i < 6; i++) {
      await sync([host, ...others, actor]);
      const toAct = actor.latest!.hand?.toAct ?? null;
      if (toAct === null) break;
      const o = others.find((g) => g.seat === toAct);
      if (!o) break;
      await o.until(() => o.latest!.legal !== null, "legal actions");
      await o.act("FOLD");
    }

    // Now the removal lands: the server closes the removed player's sockets and frees the seat.
    srv.time.advance(60_000);
    await waitFor(() => actor.closed && rejoin.closed, "removed player's sockets closed at hand end");
    await sync([host]);
    expect(host.latest!.seats.find((s) => s.seat === actorSeat)!.player).toBeNull();
  });

  it("marking a player away does not fold them when action later reaches them facing a bet", async () => {
    const { host, guests } = await threeInAHand();
    const actor = await actorReady(guests);
    // Mark away a player whose turn it is NOT yet: the regression is the betting loop reaching an away
    // player's turn and auto-acting for them. Here that player will face a raise.
    const mark = guests.find((g) => g !== actor)!;
    const markSeat = mark.seat!;
    expect(await host.intent({ type: "MARK_AWAY", alias: mark.latest!.you.alias })).toMatchObject({ type: "ACK" });
    await sync(guests);

    // Drive the betting toward the marked player: the first mover raises, everyone else (but the marked player) calls.
    let reached = false;
    for (let i = 0; i < 8; i++) {
      await sync([host, ...guests]);
      const seat = guests[0]!.latest!.hand?.toAct ?? null;
      if (seat === markSeat) { reached = true; break; }
      if (seat === null) break; // hand ended before reaching them — they were folded for (the old bug)
      const c = guests.find((g) => g.seat === seat);
      if (!c) break;
      await c.until(() => c.latest!.legal !== null, "legal actions");
      const legal = c.latest!.legal!;
      if (legal.raise && i === 0) await c.act("RAISE", legal.raise.min);
      else await c.act(legal.canCheck ? "CHECK" : "CALL");
    }

    // The marked player got their turn with legal actions, facing the raise, not folded for them.
    expect(reached).toBe(true);
    const v = guests[0]!.latest!;
    expect(v.hand!.toAct).toBe(markSeat);
    expect(v.hand!.seats.find((s) => s.seat === markSeat)!.folded).toBe(false);
    await mark.until(() => mark.latest!.legal !== null, "marked player has their normal legal actions");
  });

  it("a removal pending at a server restart still happens, and the player is not dealt another hand", async () => {
    const store = new MemoryStore();
    srv = await startServer(seededRng(11), { store });
    const t = await createTable(srv.base, { maxSeats: 9 });
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    open.push(host);
    const tokens: Record<number, string> = {};
    const guests: TestClient[] = [];
    for (let seat = 1; seat <= 3; seat++) {
      const token = await joinTable(srv.base, t.inviteToken, `P${seat}`);
      tokens[seat] = token;
      const c = await TestClient.connect(srv.port, t.tableId, token);
      open.push(c);
      await sit(c, seat, 200, host);
      guests.push(c);
    }
    await host.intent({ type: "START" });
    await allUntil([host, ...guests], (v) => v.handNumber === 1 && v.turn !== null, "hand 1");
    const actor = await actorReady(guests);
    const actorSeat = actor.seat!;
    const alias = actor.latest!.you.alias;
    expect(await host.intent({ type: "REMOVE_PLAYER", alias })).toMatchObject({ type: "ACK" });
    // Make sure the snapshot that carries the pending removal is written before the "crash".
    await srv.app.registry.settled(t.tableId);

    // Restart: close everything, bring the table back from the store (the hand in progress is voided).
    await Promise.all(open.splice(0).map((c) => c.close()));
    await srv.close();
    srv = await startServer(seededRng(11), { store, restore: await store.loadOpen(Date.UTC(2026, 11, 2, 20, 0, 0)) });
    const host2 = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    open.push(host2);

    // The removal happened across the restart: the seat is empty and the player is gone from the table.
    expect(host2.latest!.seats.find((s) => s.seat === actorSeat)!.player).toBeNull();
    expect(host2.latest!.players.some((p) => p.alias === alias)).toBe(false);

    // They cannot reconnect (they were removed).
    const back = await TestClient.open(srv.port);
    open.push(back);
    back.sendRaw({ type: "HELLO", tableId: t.tableId, guestToken: tokens[actorSeat]! });
    await back.until(() => back.closed, "removed on reconnect");

    // Resume and deal the next hand: the other two play, the removed seat stays empty — they are not dealt in.
    const remaining: TestClient[] = [];
    for (const seat of [1, 2, 3]) if (seat !== actorSeat) { const c = await TestClient.connect(srv.port, t.tableId, tokens[seat]!); open.push(c); remaining.push(c); }
    await host2.intent({ type: "RESUME" });
    await host2.intent({ type: "START" }).catch(() => undefined);
    srv.time.advance(60_000);
    await allUntil([host2, ...remaining], (v) => v.handNumber >= 2 && v.hand !== null, "hand 2");
    expect(host2.latest!.hand!.seats.some((s) => s.seat === actorSeat)).toBe(false);
  });
});
