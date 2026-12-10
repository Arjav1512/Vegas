// Table service over WebSocket: auth, server authority, redaction, timers, next hand, reconnect.
import { OFFLINE_GRACE_MS } from "../src/table";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TIMEOUTS_BEFORE_SIT_OUT } from "../src/table";
import { actorReady, allUntil, createTable, joinTable, passive, sit, startServer, sync, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
let clients: TestClient[] = [];
beforeEach(async () => {
  srv = await startServer();
  clients = [];
});
afterEach(async () => {
  await Promise.all(clients.map((c) => c.close()));
  await srv.close();
});

async function threeSeated(): Promise<{ host: TestClient; b: TestClient; c: TestClient; tableId: string; tokens: Record<string, string> }> {
  const t = await createTable(srv.base);
  const bTok = await joinTable(srv.base, t.inviteToken, "Ben");
  const cTok = await joinTable(srv.base, t.inviteToken, "Cat");
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  const b = await TestClient.connect(srv.port, t.tableId, bTok);
  const c = await TestClient.connect(srv.port, t.tableId, cTok);
  clients.push(host, b, c);
  expect(await sit(host, 1, 200, host)).toMatchObject({ type: "ACK" });
  expect(await sit(b, 3, 200, host)).toMatchObject({ type: "ACK" });
  expect(await sit(c, 5, 200, host)).toMatchObject({ type: "ACK" });
  return { host, b, c, tableId: t.tableId, tokens: { host: t.hostToken, b: bTok, c: cTok } };
}

describe("WebSocket authentication", () => {
  it("rejects an unknown guest token and closes", async () => {
    const t = await createTable(srv.base);
    const c = await TestClient.open(srv.port);
    clients.push(c);
    c.sendRaw({ type: "HELLO", tableId: t.tableId, guestToken: "x".repeat(22) });
    await c.until(() => c.closed, "close");
    expect(c.frames).toContainEqual(expect.objectContaining({ type: "ERROR", code: "UNAUTHENTICATED" }));
  });

  it("rejects a valid token presented for another table", async () => {
    const a = await createTable(srv.base);
    const b = await createTable(srv.base);
    const c = await TestClient.open(srv.port);
    clients.push(c);
    c.sendRaw({ type: "HELLO", tableId: b.tableId, guestToken: a.hostToken });
    await c.until(() => c.closed, "close");
  });

  it("refuses intents before HELLO and invalid frames", async () => {
    const c = await TestClient.open(srv.port);
    clients.push(c);
    c.sendRaw({ type: "START", intentId: "x" });
    c.sendRaw("{bad json");
    c.sendRaw({ type: "START", intentId: "y", cheat: true });
    await c.until(() => c.frames.length >= 3, "errors");
    expect(c.frames.map((f) => f.type === "ERROR" && f.code)).toEqual(["UNAUTHENTICATED", "VALIDATION", "VALIDATION"]);
  });
});

describe("seating and starting", () => {
  it("enforces seats, buy-in range and host-only start", async () => {
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const b = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Ben"));
    clients.push(host, b);
    expect(await host.intent({ type: "START" })).toMatchObject({ type: "REJECT", code: "NOT_ENOUGH_PLAYERS" });
    expect(await sit(host, 2, 10, host)).toMatchObject({ type: "REJECT", code: "BUY_IN_TOO_SMALL" });
    expect(await sit(host, 7, 100, host)).toMatchObject({ type: "REJECT", code: "VALIDATION" });
    expect(await sit(host, 2, 100, host)).toMatchObject({ type: "ACK" }); // the host's own request is approved at once
    expect(host.latest!.you.seat).toBe(2);
    expect(await sit(host, 4, 100, host)).toMatchObject({ type: "REJECT", code: "ALREADY_SEATED" });
    expect(await sit(b, 2, 100, host)).toMatchObject({ type: "REJECT", code: "SEAT_TAKEN" });
    expect(await sit(b, 4, 100, host, { nickname: "host" })).toMatchObject({ type: "REJECT", code: "NICKNAME_TAKEN" });
    expect(await sit(b, 4, 100, host)).toMatchObject({ type: "ACK" });
    await host.until(() => host.latest!.canStart, "canStart");
    expect(b.latest!.canStart).toBe(false);
    expect(await b.intent({ type: "START" })).toMatchObject({ type: "REJECT", code: "NOT_HOST" });
    expect(await host.intent({ type: "START" })).toMatchObject({ type: "ACK" });
    await allUntil([host, b], (v) => v.handNumber === 1 && v.status === "RUNNING", "hand 1");
    expect(await host.intent({ type: "START" })).toMatchObject({ type: "REJECT", code: "HAND_IN_PROGRESS" });
  });
});

describe("server-authoritative play and redaction", () => {
  it("each player sees only their own hole cards; legal actions go only to the actor", async () => {
    const { host, b, c } = await threeSeated();
    await host.intent({ type: "START" });
    const all = [host, b, c];
    await allUntil(all, (v) => v.handNumber === 1, "hand 1");
    await sync(all); // START broadcasts more than once: check the latest state, not the first of hand 1
    for (const cl of all) {
      const v = cl.latest!;
      expect(cl.myCards()).toHaveLength(2);
      for (const s of v.hand!.seats.filter((x) => x.seat !== v.you.seat)) expect(s.cards).toBeNull();
      expect(JSON.stringify(v)).not.toMatch(/deck|burn|guestToken|tokenHash/i);
      const mine = v.turn?.seat === v.you.seat;
      expect(v.legal !== null).toBe(mine);
    }
    const others = all.flatMap((cl) => cl.myCards()!);
    expect(new Set(others).size).toBe(6);
    // One client's frames never contain another client's cards.
    const hostJson = JSON.stringify(host.frames);
    for (const card of [...b.myCards()!, ...c.myCards()!]) expect(hostJson).not.toContain(`"${card}"`);
  });

  it("rejects out-of-turn, illegal, stale and malformed actions; duplicate intents apply once", async () => {
    const { host, b, c } = await threeSeated();
    await host.intent({ type: "START" });
    const all = [host, b, c];
    await allUntil(all, (v) => v.handNumber === 1, "hand 1");
    const toAct = await actorReady(all);
    const waiting = all.find((x) => x !== toAct)!;
    expect(await waiting.act("CALL")).toMatchObject({ type: "REJECT", code: "NOT_YOUR_TURN" });
    expect(await toAct.act("CHECK")).toMatchObject({ type: "REJECT", code: "ILLEGAL_ACTION" });
    expect(await toAct.act("RAISE", 3)).toMatchObject({ type: "REJECT", code: "BAD_AMOUNT" });
    expect(await toAct.intent({ type: "ACTION", handNumber: 99, action: "CALL" })).toMatchObject({ type: "REJECT", code: "STALE_HAND" });

    const first = await toAct.intent({ type: "ACTION", handNumber: 1, action: "CALL" }, "dup-1");
    expect(first).toMatchObject({ type: "ACK" });
    const potAfterFirst = toAct.latest!.hand!.potTotal;
    const second = await toAct.intent({ type: "ACTION", handNumber: 1, action: "CALL" }, "dup-1");
    expect(second).toEqual(first);
    expect(toAct.latest!.hand!.potTotal).toBe(potAfterFirst);
  });

  it("plays a hand to the end and deals the next one automatically after 5 seconds", async () => {
    const { host, b, c } = await threeSeated();
    await host.intent({ type: "START" });
    const all = [host, b, c];
    await allUntil(all, (v) => v.handNumber === 1, "hand 1");
    const button1 = host.latest!.hand!.button;
    await passive(all, "fold");
    await passive(all, "fold");
    await allUntil(all, (v) => v.hand?.status === "POST_HAND" && v.nextHandAt !== null, "post hand");
    expect(host.latest!.hand!.result!.endedBy).toBe("FOLD");
    srv.time.advance(4999);
    expect(host.latest!.handNumber).toBe(1);
    srv.time.advance(1);
    await allUntil(all, (v) => v.handNumber === 2, "hand 2");
    expect(host.latest!.hand!.button).not.toBe(button1);
    const hand1 = srv.log.read(`${host.latest!.tableId}:hand:1`);
    expect(hand1.map((e) => e.seq)).toEqual(hand1.map((_, i) => i + 1));
    expect(hand1.filter((e) => e.type === "HOLE_CARDS_DEALT").every((e) => e.visibility === "SEAT_PRIVATE")).toBe(true);
    expect(hand1.at(-1)!.type).toBe("HAND_CLOSED");
  });
});

describe("action timer", () => {
  it("auto-folds facing a bet when the timer expires, and sits a player out after repeated timeouts", async () => {
    const { host, b, c } = await threeSeated();
    await host.intent({ type: "START" });
    const all = [host, b, c];
    await allUntil(all, (v) => v.handNumber === 1 && v.turn !== null, "hand 1");
    const slow = await actorReady(all);
    const v = slow.latest!;
    expect(v.turn!.deadline - (srv.time.now())).toBe(30_000);
    expect(v.you.timeBankSec).toBe(60);
    srv.time.advance(30_000);
    // The normal timer ran out: the 60 s time bank kicks in before anything is auto-played (SEAT-003/004).
    await slow.until(() => slow.latest!.turn?.timeBank === true, "time bank activated");
    expect(slow.latest!.turn!.deadline - srv.time.now()).toBe(60_000);
    srv.time.advance(60_000);
    await slow.until(() => slow.latest!.hand!.seats.find((s) => s.seat === slow.seat)!.folded, "auto fold");
    expect(slow.latest!.you.timeBankSec).toBe(0);
    expect(slow.latest!.hand!.seats.find((s) => s.seat === slow.seat)!.lastAction).toBe("FOLD");

    // Time out the same player again in later hands until they are sat out.
    for (let n = 1, guard = 0; n < TIMEOUTS_BEFORE_SIT_OUT && guard < 200; guard++) {
      await sync(all);
      const t = slow.latest!;
      if (t.hand?.status === "BETTING" && t.turn?.seat === slow.seat) {
        srv.time.advance(30_000);
        n++;
        await sync(all);
      } else if (t.hand?.status === "BETTING") {
        await passive(all);
      } else {
        srv.time.advance(5000);
        await sync(all);
      }
    }
    // Finish the current hand; the sit-out applies when it closes.
    await sync(all);
    for (let guard = 0; guard < 50 && slow.latest!.hand?.status === "BETTING"; guard++) await passive(all);
    srv.time.advance(5000);
    await slow.until(() => slow.latest!.seats.find((s) => s.seat === slow.seat)!.player!.status === "SITTING_OUT", "sitting out");
    // E4: the console says why ("You timed out twice in a row").
    expect(slow.latest!.you.sitOutReason).toBe("timeouts");
    expect(await slow.intent({ type: "SIT_IN" })).toMatchObject({ type: "ACK" });
    await slow.until(() => slow.latest!.seats.find((s) => s.seat === slow.seat)!.player!.status === "ACTIVE", "active");
    expect(slow.latest!.you.sitOutReason).toBeNull();
  });
});

describe("reconnect", () => {
  it("keeps the seat while disconnected and restores the same view after a refresh", async () => {
    const { host, b, c, tableId, tokens } = await threeSeated();
    await host.intent({ type: "START" });
    await allUntil([host, b, c], (v) => v.handNumber === 1, "hand 1");
    const cardsBefore = b.myCards();
    const seatBefore = b.seat;
    const seqB = host.latestSeq;
    await b.close();
    await host.until(() => host.latestSeq > seqB, "the server noticed");
    srv.time.advance(OFFLINE_GRACE_MS); // "disconnected" shows after a short grace (QA-03)
    await host.until(() => host.latest!.seats.find((s) => s.seat === seatBefore)!.player!.connected === false, "b offline");
    expect(host.latest!.seats.find((s) => s.seat === seatBefore)!.player!.inHand).toBe(true);

    const b2 = await TestClient.connect(srv.port, tableId, tokens.b!);
    clients.push(b2);
    expect(b2.frames[0]).toMatchObject({ type: "WELCOME", you: { nickname: "Ben" } });
    expect(b2.seat).toBe(seatBefore);
    expect(b2.myCards()).toEqual(cardsBefore);
    await host.until(() => host.latest!.seats.find((s) => s.seat === seatBefore)!.player!.connected, "b online");
  });

  it("two tabs with the same token share one seat", async () => {
    const { host, tableId, tokens } = await threeSeated();
    const again = await TestClient.connect(srv.port, tableId, tokens.host!);
    clients.push(again);
    expect(again.seat).toBe(host.seat);
  });
});

describe("leaving and buying in again", () => {
  it("leaving during your turn folds now and frees the seat when the hand closes", async () => {
    const { host, b, c } = await threeSeated();
    await host.intent({ type: "START" });
    const all = [host, b, c];
    await allUntil(all, (v) => v.handNumber === 1 && v.turn !== null, "hand 1");
    const leaver = await actorReady(all);
    const seat = leaver.seat!;
    expect(await leaver.intent({ type: "LEAVE_SEAT" })).toMatchObject({ type: "ACK" });
    await leaver.until(() => leaver.latest!.hand!.seats.find((s) => s.seat === seat)!.folded, "folded");
    await sync(all);
    for (let guard = 0; guard < 50 && host.latest!.hand?.status === "BETTING"; guard++) await passive(all);
    srv.time.advance(5000);
    await host.until(() => host.latest!.seats.find((s) => s.seat === seat)!.player === null, "seat freed");
    expect(leaver.latest!.you.seat).toBeNull();
  });

  it("rebuys during a hand are queued, can repeat, and are added when the hand ends (RQ-44)", async () => {
    const { host, b, c } = await threeSeated();
    await host.intent({ type: "START" });
    const all = [host, b, c];
    await allUntil(all, (v) => v.handNumber === 1 && v.turn !== null, "hand 1");
    expect(await host.intent({ type: "REBUY", amount: 39 })).toMatchObject({ type: "REJECT", code: "BUY_IN_TOO_SMALL" });
    expect(await host.intent({ type: "REBUY", amount: 100 })).toMatchObject({ type: "ACK" });
    expect(await host.intent({ type: "REBUY", amount: 50 })).toMatchObject({ type: "ACK" });
    await host.until(() => host.latest!.you.pendingChips === 150, "pending 150");
    for (let guard = 0; guard < 20 && host.latest!.hand?.status === "BETTING"; guard++) await passive(all, "fold");
    await allUntil(all, (v) => v.hand?.status === "POST_HAND", "hand over");
    const before = host.latest!.hand!.seats.find((s) => s.seat === 1)!.stack;
    srv.time.advance(5000);
    await allUntil(all, (v) => v.handNumber === 2, "hand 2");
    const v = host.latest!;
    const committed = v.hand!.seats.find((s) => s.seat === 1)!.streetContribution;
    expect(v.you.pendingChips).toBe(0);
    expect(v.seats[0]!.player!.stack + committed).toBe(before + 150);
  });

  it("a busted player can buy in again for any amount at or above the minimum, with no cap", async () => {
    const { host, b, c } = await threeSeated();
    await host.intent({ type: "START" });
    const all = [host, b, c];
    await allUntil(all, (v) => v.handNumber === 1 && v.turn !== null, "hand 1");
    for (let guard = 0; guard < 20 && host.latest!.hand?.status === "BETTING"; guard++) await passive(all, "shove");
    srv.time.advance(15_000); // break plus runout animation time
    await host.until(() => host.latest!.seats.some((s) => s.player?.status === "BUSTED"), "someone busted");
    const bustedSeat = host.latest!.seats.find((s) => s.player?.status === "BUSTED")!.seat;
    const busted = all.find((x) => x.seat === bustedSeat)!;
    expect(await busted.intent({ type: "REBUY", amount: 5 })).toMatchObject({ type: "REJECT", code: "BUY_IN_TOO_SMALL" });
    expect(await busted.intent({ type: "REBUY", amount: 25_000 })).toMatchObject({ type: "ACK" });
    await busted.until(() => {
      const seat = busted.latest!.seats.find((s) => s.seat === bustedSeat)!.player!;
      return seat.stack === 25_000 || seat.inHand;
    }, "rebought");
  });
});

describe("cues and reactions", () => {
  it("attaches cues to the snapshot that follows an action, and not to later presence updates", async () => {
    const { host, b, c } = await threeSeated();
    await host.intent({ type: "START" });
    const all = [host, b, c];
    await allUntil(all, (v) => v.handNumber === 1 && v.turn !== null, "hand 1");
    const first = host.frames.find((f) => f.type === "SNAPSHOT" && f.table.handNumber === 1);
    expect(first && first.type === "SNAPSHOT" && first.table.cues.map((x) => x.kind)).toEqual(["HAND_STARTED", "BLIND", "BLIND"]);
    const a = await actorReady(all);
    await a.act("FOLD");
    await sync(all);
    expect(host.latest!.cues).toEqual([expect.objectContaining({ kind: "ACTION", seat: a.seat, action: "FOLD" })]);
    const seqC = host.latestSeq;
    await b.close();
    await host.until(() => host.latestSeq > seqC, "the server noticed");
    srv.time.advance(OFFLINE_GRACE_MS);
    await host.until(() => host.latest!.seats[2]!.player!.connected === false, "presence");
    expect(host.latest!.cues).toEqual([]);
  });

  it("broadcasts reactions to everyone, from seated players only, at most one per 2 s", async () => {
    const { host, b, c } = await threeSeated();
    host.sendRaw({ type: "REACT", emoji: "🔥" });
    await Promise.all([host, b, c].map((x) => x.until(() => x.frames.some((f) => f.type === "REACTION"), "reaction")));
    expect(c.frames.find((f) => f.type === "REACTION")).toMatchObject({ type: "REACTION", seat: 1, emoji: "🔥" });
    host.sendRaw({ type: "REACT", emoji: "😂" });
    await host.until(() => host.frames.some((f) => f.type === "ERROR" && f.code === "RATE_LIMITED"), "rate limited");
    srv.time.advance(2000);
    host.sendRaw({ type: "REACT", emoji: "👏" });
    await b.until(() => b.frames.filter((f) => f.type === "REACTION").length === 2, "second reaction");
    host.sendRaw({ type: "REACT", emoji: "🍆" });
    await host.until(() => host.frames.some((f) => f.type === "ERROR" && f.code === "VALIDATION"), "invalid emoji");
  });
});

