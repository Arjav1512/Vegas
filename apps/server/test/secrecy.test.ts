// Card secrecy across seat changes (SEC-01, security audit 2026-12-09): private cards go to the participant who was
// dealt them, never to whoever holds that seat number later.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { actorReady, createTable, joinTable, sit, startServer, sync, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
const open: TestClient[] = [];
beforeEach(async () => (srv = await startServer()));
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open.length = 0;
  await srv.close();
});

/** Three seated (host 1, Bob 2, Cara 3), START, the host pauses, everyone folds; Bob leaves seat 2 of the closed hand. */
async function pausedAfterBobLeaves() {
  const t = await createTable(srv.base);
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  const bob = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Bob"));
  const cara = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Cara"));
  open.push(host, bob, cara);
  await sit(host, 1, 100, host);
  await sit(bob, 2, 100, host);
  await sit(cara, 3, 100, host);
  await host.intent({ type: "START" });
  const all = [host, bob, cara];
  await sync(all);
  const bobCards = bob.myCards();
  expect(bobCards).toHaveLength(2);
  expect(await host.intent({ type: "PAUSE" })).toMatchObject({ type: "ACK" });
  for (;;) {
    await sync(all);
    if (host.latest!.hand!.status !== "BETTING") break;
    await (await actorReady(all)).act("FOLD");
  }
  expect(await bob.intent({ type: "LEAVE_SEAT" })).toMatchObject({ type: "ACK" });
  for (let i = 0; i < 80; i++) {
    srv.time.advance(250);
    await sync(all);
  }
  expect(host.latest!.hand!.status).toBe("CLOSED");
  expect(host.latest!.paused).toBe(true);
  expect(bob.latest!.you.seat).toBeNull();
  return { t, host, bob, cara, all, bobCards: bobCards! };
}

describe("private cards follow the dealt-in player, not the seat number (SEC-01)", () => {
  it("a newcomer who takes a vacated seat while paused gets none of the previous occupant's cards", async () => {
    const { t, host, all } = await pausedAfterBobLeaves();
    const dan = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Dan"));
    open.push(dan);
    expect(await sit(dan, 2, 100, host)).toMatchObject({ type: "ACK" });
    await sync([...all, dan]);
    expect(dan.latest!.you.seat).toBe(2);
    const seat2 = dan.latest!.hand!.seats.find((s) => s.seat === 2)!;
    expect(seat2.cards).toBeNull();
    for (const s of dan.latest!.hand!.seats) expect(s.cards).toBeNull(); // Dan was dealt nothing
    expect(dan.latest!.seats[1]!.player).toMatchObject({ nickname: "Dan", inHand: false });
    expect(dan.latest!.you).toMatchObject({ canShow: false, canRabbit: false, discardPending: false, ritPending: false });
  });

  it("a seated player who moves into the vacated seat sees only their own cards, not the old occupant's", async () => {
    const { host, cara, all, bobCards } = await pausedAfterBobLeaves();
    const caraCards = cara.myCards()!;
    expect(await cara.intent({ type: "LEAVE_SEAT" })).toMatchObject({ type: "ACK" });
    await sync(all);
    expect(await sit(cara, 2, 100, host)).toMatchObject({ type: "ACK" });
    await sync(all);
    expect(cara.latest!.you.seat).toBe(2);
    const seen = cara.latest!.hand!.seats.find((s) => s.seat === 2)!.cards;
    expect(seen).not.toEqual(bobCards);
    expect(seen).toBeNull();
    // Cara's own cards from seat 3 are hers to see; nobody else's are visible.
    expect(cara.latest!.hand!.seats.find((s) => s.seat === 3)!.cards).toEqual(caraCards);
    expect(cara.latest!.hand!.seats.find((s) => s.seat === 1)!.cards).toBeNull();
  });

  it("the player who left still sees only their own cards of the closed hand", async () => {
    const { bob, bobCards } = await pausedAfterBobLeaves();
    await sync([bob]);
    expect(bob.latest!.hand!.seats.find((s) => s.seat === 2)!.cards).toEqual(bobCards);
    expect(bob.latest!.hand!.seats.filter((s) => s.seat !== 2).every((s) => s.cards === null)).toBe(true);
  });
});

describe("seats can't change hands before a hand closes (show cards, rabbit hunt, run it twice, all-in reveals)", () => {
  it("a seat freed during a hand stays taken until the hand closes", async () => {
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const bob = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Bob"));
    const cara = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Cara"));
    const dan = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Dan"));
    open.push(host, bob, cara, dan);
    await sit(host, 1, 100, host);
    await sit(bob, 2, 100, host);
    await sit(cara, 3, 100, host);
    await host.intent({ type: "START" });
    const all = [host, bob, cara, dan];
    await sync(all);
    expect(await bob.intent({ type: "LEAVE_SEAT" })).toMatchObject({ type: "ACK" });
    await sync(all);
    expect(host.latest!.hand!.status).not.toBe("CLOSED");
    expect(await dan.intent({ type: "REQUEST_SEAT", seat: 2, nickname: "Dan", stack: 100, away: false })).toMatchObject({ type: "REJECT", code: "SEAT_TAKEN" });
    for (const s of dan.latest!.hand!.seats) expect(s.cards).toBeNull();
  });
});
