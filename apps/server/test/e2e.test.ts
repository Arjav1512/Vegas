/**
 * End-to-end session over real HTTP + WebSocket (checkpoint e): create a table, two guests join, three players
 * sit with different stacks, hand 1 goes to showdown, hand 2 is a three-way all-in with a side pot, and one
 * player refreshes mid-hand. Decks are stacked through the engine's real shuffle (test-only RNG).
 */
import { RUNOUT_PAUSE_MS } from "@vegas/protocol";
import { OFFLINE_GRACE_MS } from "../src/table";
import { afterEach, describe, expect, it } from "vitest";
import { rngForDecks, stackedDeck } from "../../../packages/engine/test-support/decks";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import { actorReady, allUntil, closeHandled, createTable, joinTable, sit, startServer, sync, TestClient, type TestServer } from "./helpers";

let srv: TestServer | null = null;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open.length = 0;
  await srv?.close();
});

// Hand 1: button seat 1 → SB 3 (Ben), BB 5 (Cat), Ana first. Cat's kings win at showdown.
const hand1 = stackedDeck({
  seats: [1, 3, 5],
  button: 1,
  holes: { 3: ["2c", "7d"], 5: ["Kh", "Kd"], 1: ["3c", "8s"] },
  boards: [["Qs", "Jh", "4d", "9c", "5s"]],
});
// Hand 2: button seat 3 → SB 5 (Cat), BB 1 (Ana), Ben first. Ben's aces win the main pot, Cat's queens the side pot.
const hand2 = stackedDeck({
  seats: [1, 3, 5],
  button: 3,
  holes: { 3: ["Ah", "Ad"], 5: ["Qc", "Qd"], 1: ["9h", "8h"] },
  boards: [["2s", "7c", "Kd", "3h", "4c"]],
});

describe("full session end to end", () => {
  it("plays to showdown, settles a three-way all-in with a side pot, and survives a refresh", async () => {
    srv = await startServer(rngForDecks([hand1, hand2], seededRng(99)));
    const t = await createTable(srv.base, { minBuyIn: 40 });
    const benTok = await joinTable(srv.base, t.inviteToken, "Ben");
    const catTok = await joinTable(srv.base, t.inviteToken, "Cat");
    const ana = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const ben = await TestClient.connect(srv.port, t.tableId, benTok);
    const cat = await TestClient.connect(srv.port, t.tableId, catTok);
    open.push(ana, ben, cat);
    let all = [ana, ben, cat];

    await sit(ana, 1, 200, ana);
    await sit(ben, 3, 60, ana);
    await sit(cat, 5, 120, ana);
    expect(await ana.intent({ type: "START" })).toMatchObject({ type: "ACK" });
    await allUntil(all, (v) => v.handNumber === 1 && v.turn !== null, "hand 1");

    // Each player sees exactly their own stacked cards.
    expect(ana.myCards()).toEqual(["3c", "8s"]);
    expect(ben.myCards()).toEqual(["2c", "7d"]);
    expect(cat.myCards()).toEqual(["Kh", "Kd"]);

    // Hand 1: Ana calls, Ben completes, Cat checks, then check it down.
    expect((await actorReady(all)).seat).toBe(1);
    await ana.act("CALL");
    await sync(all);
    await ben.act("CALL");
    await sync(all);
    await cat.act("CHECK");
    await sync(all);
    for (let street = 0; street < 3; street++) {
      for (const who of [ben, cat, ana]) {
        const a = await actorReady(all);
        expect(a).toBe(who);
        await a.act("CHECK");
        await sync(all);
      }
    }
    await allUntil(all, (v) => v.hand?.status === "POST_HAND", "hand 1 settled");
    const r1 = ana.latest!.hand!.result!;
    expect(r1.endedBy).toBe("SHOWDOWN");
    expect(r1.pots[0]!.portions[0]).toMatchObject({ amount: 6, winners: [5], handName: "Pair of kings" });
    expect(ana.latest!.hand!.boards).toEqual([["Qs", "Jh", "4d", "9c", "5s"]]);
    // Show order: no river bet → first left of the button (Ben) shows; Cat beats him and shows; Ana cannot win and mucks.
    expect(r1.reveals.map((x) => x.seat)).toEqual([3, 5]);
    expect(r1.mucks).toEqual([1]);
    expect(ben.latest!.hand!.seats.find((s) => s.seat === 1)!.cards).toBeNull();
    expect(JSON.stringify(ben.frames)).not.toContain('"8s"'); // Ana's mucked card never reached Ben

    // Hand 2 after the 5 s break.
    srv.time.advance(15_000); // 5 s break plus time for runout and showdown animations
    await allUntil(all, (v) => v.handNumber === 2 && v.turn !== null, "hand 2");
    // After hand 1 the stacks are Ana 198, Ben 58, Cat 124; shown here after blinds (Ana BB 2, Cat SB 1).
    expect(ana.latest!.seats.map((s) => s.player?.stack ?? null)).toEqual([196, null, 58, null, 123, null]);
    expect(ana.latest!.hand!.button).toBe(3);

    const hand2From = new Map<TestClient, number>(all.map((c) => [c, c.frames.length]));
    // Ben shoves 58, Cat shoves 124.
    await ben.act("ALL_IN");
    await sync(all);
    await cat.act("ALL_IN");
    await sync(all);

    // Ana refreshes before acting: her seat, cards and turn survive.
    const anaCards = ana.myCards();
    const anaAlias = ana.latest!.you.alias;
    await ana.close();
    await closeHandled(srv, t.tableId, anaAlias);
    srv.time.advance(OFFLINE_GRACE_MS); // "disconnected" shows after a short grace (QA-03)
    await ben.until(() => ben.latest!.seats[0]!.player!.connected === false, "Ana offline");
    const ana2 = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    open.push(ana2);
    all = [ana2, ben, cat];
    await sync(all);
    expect(ana2.seat).toBe(1);
    expect(ana2.myCards()).toEqual(anaCards);
    const legal = (await actorReady(all)).latest!.legal!;
    expect(legal.callAmount).toBe(122); // 124 minus her 2 big blind
    await ana2.act("CALL");

    // Paced runout: betting is closed, nothing is dealt yet; the flop, turn and river come one every RUNOUT_PAUSE_MS,
    // the same moment for everyone, and no frame to any client ever holds a board card before its street.
    const board = ["2s", "7c", "Kd", "3h", "4c"];
    // Frames since hand 2 began (hand 1's hole cards included a king of diamonds); Ana's new connection started then.
    const leaked = (from: number) =>
      all.some((c) => c.frames.slice(hand2From.get(c) ?? 0).some((f) => board.slice(from).some((card) => JSON.stringify(f).includes(`"${card}"`))));
    await allUntil(all, (v) => v.hand?.status === "RUNOUT", "runout");
    for (const c of all) expect(c.latest!.hand!.boards[0]).toEqual([]);
    expect(leaked(0)).toBe(false);
    for (const n of [3, 4, 5]) {
      srv.time.advance(RUNOUT_PAUSE_MS - 1);
      await sync(all);
      for (const c of all) expect(c.latest!.hand!.boards[0]).toHaveLength(n === 3 ? 0 : n - 1);
      srv.time.advance(1);
      await allUntil(all, (v) => (v.hand?.boards[0]?.length ?? 0) === n, `board ${n}`);
      for (const c of all) expect(c.latest!.hand!.boards[0]).toEqual(board.slice(0, n));
      if (n < 5) expect(leaked(n)).toBe(false);
    }

    await allUntil(all, (v) => v.hand?.status === "POST_HAND", "hand 2 settled");
    const r2 = ana2.latest!.hand!.result!;
    expect(r2.pots.map((p) => [p.amount, p.portions[0]!.winners])).toEqual([
      [174, [3]],
      [132, [5]],
    ]);
    expect(r2.reveals.map((x) => x.seat).sort()).toEqual([1, 3, 5]); // all-in runout reveals everyone
    expect(ana2.latest!.hand!.seats.map((s) => [s.seat, s.stack])).toEqual([
      [1, 74],
      [3, 174],
      [5, 132],
    ]);
    const total = ana2.latest!.hand!.seats.reduce((a, s) => a + s.stack, 0);
    expect(total).toBe(380);

    // The session continues: hand 3 is dealt with everyone still holding chips.
    srv.time.advance(15_000); // 5 s break plus time for runout and showdown animations
    await allUntil(all, (v) => v.handNumber === 3, "hand 3");
    expect(ana2.latest!.seats.filter((s) => s.player).map((s) => s.player!.stack + (ana2.latest!.hand!.seats.find((h) => h.seat === s.seat)?.streetContribution ?? 0))).toEqual([74, 174, 132]);
  });
});
