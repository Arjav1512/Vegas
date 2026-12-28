// Session ledger (PRD LEDG-001…007): live for everyone, derived from the event log, zero-sum, settlement at the end.
import type { LedgerView } from "@vegas/protocol";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ledgerView, rebuildLedger } from "../src/ledger";
import { actorReady, allUntil, createTable, joinTable, passive, sit, startServer, sync, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
const open: TestClient[] = [];
beforeEach(async () => (srv = await startServer()));
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open.length = 0;
  await srv.close();
});

async function table(names: string[]) {
  const t = await createTable(srv.base);
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  const others: TestClient[] = [];
  for (const n of names) others.push(await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, n)));
  open.push(host, ...others);
  return { t, host, others };
}

function zeroSum(l: LedgerView) {
  expect(l.totals.net).toBe(0);
  expect(l.rows.reduce((a, r) => a + r.net, 0) + (l.jackpot?.balance ?? 0)).toBe(0);
  for (const r of l.rows) expect(r.net).toBe(r.cashOut + r.stack - (r.buyIn + r.rebuys.amount + r.adjustments));
}

function rebuilt(tableId: string): LedgerView {
  return ledgerView(rebuildLedger(srv.log, tableId));
}

const betting = (c: TestClient) => c.latest!.hand?.status === "BETTING";
const row = (l: LedgerView, nickname: string) => l.rows.find((r) => r.nickname === nickname)!;

describe("session ledger", () => {
  it("everyone gets a ledger at once, with a row per player who sat and a zero total", async () => {
    const { t, host, others } = await table(["Ben", "Cat"]);
    const [ben, cat] = others as [TestClient, TestClient];
    expect(cat.ledger).toMatchObject({ rows: [], totals: { buyIn: 0, rebuys: 0, adjustments: 0, cashOut: 0, stack: 0, net: 0 }, jackpot: null, final: false, settlement: null, preview: [], hands: 0, endedAt: null });
    expect(cat.ledger!.timeline.map((e) => [e.kind, e.detail])).toEqual([["SESSION_STARTED", "NLH 1/2"]]);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 150, host);
    await cat.until(() => cat.ledger!.rows.length === 2, "ledger update reaches a non-seated player");
    const l = cat.ledger!;
    expect(l.rows.map((r) => [r.nickname, r.seat, r.buyIn, r.stack, r.net])).toEqual([
      ["Host", 1, 100, 100, 0],
      ["Ben", 2, 150, 150, 0],
    ]);
    expect(l.timeline.filter((e) => e.kind !== "SESSION_STARTED" && e.kind !== "SEAT_REQUESTED").map((e) => [e.kind, e.nickname, e.amount])).toEqual([
      ["BUY_IN", "Host", 100],
      ["BUY_IN", "Ben", 150],
    ]);
    zeroSum(l);
    expect(rebuilt(t.tableId)).toEqual(l);
  });

  it("reflects every money event: hands, rebuys (now and queued), host adjustments (now and queued), leaving, ending", async () => {
    const { t, host, others } = await table(["Ben", "Cat"]);
    const [ben, cat] = others as [TestClient, TestClient];
    const all = [host, ben, cat];
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    await sit(cat, 3, 100, host);

    // Between hands: a rebuy and a host adjustment apply at once.
    expect(await ben.intent({ type: "REBUY", amount: 50 })).toMatchObject({ type: "ACK" });
    const catAlias = cat.latest!.you.alias;
    expect(await host.intent({ type: "ADJUST_STACK", alias: catAlias, stack: 120, reason: "Paid in cash" })).toMatchObject({ type: "ACK" });
    expect(await ben.intent({ type: "ADJUST_STACK", alias: catAlias, stack: 500, reason: "Nope" })).toMatchObject({ type: "REJECT", code: "NOT_HOST" });
    expect(await host.intent({ type: "ADJUST_STACK", alias: catAlias, stack: 120, reason: "Same" })).toMatchObject({ type: "REJECT", code: "NO_CHANGE" });
    await cat.until(() => cat.frames.some((f) => f.type === "NOTICE" && f.text.includes("from 100 to 120")), "everyone is told about the adjustment");
    await host.until(() => row(host.ledger!, "Cat").adjustments === 20, "adjustment in ledger");
    expect(row(host.ledger!, "Ben").rebuys).toEqual({ count: 1, amount: 50 });
    expect(row(host.ledger!, "Ben").stack).toBe(150);

    // A hand: Host folds, Ben and Cat play it out. During it, a queued rebuy and a queued adjustment.
    expect(await host.intent({ type: "START" })).toMatchObject({ type: "ACK" });
    await allUntil(all, (v) => v.hand?.status === "BETTING", "hand running");
    expect(await cat.intent({ type: "REBUY", amount: 40 })).toMatchObject({ type: "ACK" });
    // A second rebuy in the same hand counts as a second rebuy, not one merged with the first (QA-10).
    expect(await cat.intent({ type: "REBUY", amount: 50 })).toMatchObject({ type: "ACK" });
    const benAlias = ben.latest!.you.alias;
    const benLive = ben.latest!.hand!.seats.find((s) => s.seat === 2)!.stack;
    expect(await host.intent({ type: "ADJUST_STACK", alias: benAlias, stack: benLive + 10, reason: "Missed chips" })).toMatchObject({ type: "ACK" });
    const midHand = host.ledger!;
    expect(row(midHand, "Cat").rebuys.count).toBe(0); // the queued rebuy is not counted until the hand ends
    expect(row(midHand, "Ben").adjustments).toBe(0);
    while (betting(host)) await passive(all);
    await srv.time.advance(10_000);
    await allUntil(all, (v) => v.handNumber === 2, "second hand");
    await sync(all);
    const after = host.ledger!;
    expect(row(after, "Cat").rebuys).toEqual({ count: 2, amount: 90 });
    expect(row(after, "Ben").adjustments).toBe(10);
    zeroSum(after);
    // Between hands the ledger stacks match the stacks at the table (stacks as of the end of the last hand).
    const closed = host.latest!;
    const hand2Start = new Map(closed.hand!.seats.map((s) => [s.seat, s.stack + s.streetContribution]));
    for (const r of after.rows) expect(r.stack).toBe(hand2Start.get(r.seat!));

    // Ben leaves after this hand: cashed out with his stack.
    await ben.intent({ type: "LEAVE_SEAT" });
    while (betting(host)) await passive(all, "fold");
    await host.intent({ type: "END_SESSION" });
    await srv.time.advance(10_000);
    await allUntil(all, (v) => v.ended, "ended");
    await host.until(() => host.ledger!.final, "final ledger");
    const fin = host.ledger!;
    // E7: when it ended, for "Session ended · 22:47" and the duration.
    expect(Date.parse(fin.endedAt!)).toBeGreaterThanOrEqual(Date.parse(fin.timeline[0]!.at));
    expect(row(fin, "Ben").seat).toBeNull();
    for (const r of fin.rows) expect(r.stack).toBe(0);
    expect(fin.rows.every((r) => r.cashOut > 0)).toBe(true);
    zeroSum(fin);
    expect(fin.timeline.map((e) => e.kind)).toEqual(expect.arrayContaining(["BUY_IN", "REBUY", "ADJUSTMENT", "CASH_OUT"]));
    expect(fin.timeline.filter((e) => e.kind === "CASH_OUT")).toHaveLength(3);
    const adj = fin.timeline.find((e) => e.kind === "ADJUSTMENT")!;
    expect(adj).toMatchObject({ nickname: "Cat", amount: 20, by: "Host", reason: "Paid in cash" });

    // Settlement: everyone squared with the fewest transfers.
    const left = new Map(fin.rows.map((r) => [r.alias, r.net]));
    for (const x of fin.settlement!) {
      left.set(x.from, left.get(x.from)! + x.amount);
      left.set(x.to, left.get(x.to)! - x.amount);
    }
    expect([...left.values()].every((v) => v === 0)).toBe(true);
    expect(fin.settlement!.length).toBeLessThanOrEqual(fin.rows.filter((r) => r.net !== 0).length - 1);

    // Derived from the log: a rebuild gives the same ledger; rebuys and adjustments after the end are refused.
    expect(rebuilt(t.tableId)).toEqual(fin);
    expect(await cat.intent({ type: "REBUY", amount: 40 })).toMatchObject({ type: "REJECT", code: "SESSION_ENDED" });
    await cat.intent({ type: "LEAVE_SEAT" });
    await sync(all);
    expect(host.ledger!.rows.find((r) => r.nickname === "Cat")!.cashOut).toBe(row(fin, "Cat").cashOut); // no double cash-out
  });

  it("approve added chips (owner decision): players wait for the host or a co-host; the host does not; the ledger records approved chips", async () => {
    const { t, host, others } = await table(["Ben"]);
    const [ben] = others as [TestClient];
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { approveAddedChips: true } })).toMatchObject({ type: "ACK" });
    // Ben asks: nothing is added yet; the host sees the request, Ben sees his own.
    expect(await ben.intent({ type: "REBUY", amount: 60 })).toMatchObject({ type: "ACK" });
    await host.until(() => host.latest!.chipRequests.length === 1, "host sees the request");
    const benAlias = ben.latest!.you.alias;
    expect(host.latest!.chipRequests).toEqual([{ alias: benAlias, nickname: "Ben", seat: 2, amount: 60 }]);
    await ben.until(() => ben.latest!.you.chipRequest === 60, "Ben sees his request");
    expect(ben.latest!.chipRequests).toEqual([]); // only for the host and co-hosts
    expect(row(host.ledger!, "Ben").rebuys.count).toBe(0);
    // Only a manager answers; approving adds the chips (a normal rebuy in the ledger).
    expect(await ben.intent({ type: "ANSWER_CHIPS_REQUEST", alias: benAlias, accept: true })).toMatchObject({ type: "REJECT", code: "NOT_HOST" });
    expect(await host.intent({ type: "ANSWER_CHIPS_REQUEST", alias: benAlias, accept: true })).toMatchObject({ type: "ACK" });
    await host.until(() => row(host.ledger!, "Ben").rebuys.amount === 60, "approved chips in the ledger");
    expect(host.ledger!.timeline.find((e) => e.kind === "REBUY" && e.nickname === "Ben")!.by).toBe("Host"); // "approved by"
    expect(row(host.ledger!, "Ben").stack).toBe(160);
    expect(host.latest!.chipRequests).toEqual([]);
    // A denied request adds nothing; the host's own chips need no approval.
    await ben.intent({ type: "REBUY", amount: 40 });
    await host.until(() => host.latest!.chipRequests.length === 1, "second request");
    expect(await host.intent({ type: "ANSWER_CHIPS_REQUEST", alias: benAlias, accept: false })).toMatchObject({ type: "ACK" });
    await ben.until(() => ben.latest!.you.chipRequest === null, "denied");
    expect(await host.intent({ type: "ANSWER_CHIPS_REQUEST", alias: benAlias, accept: true })).toMatchObject({ type: "REJECT", code: "NO_REQUEST" });
    expect(await host.intent({ type: "REBUY", amount: 50 })).toMatchObject({ type: "ACK" });
    await host.until(() => row(host.ledger!, "Host").rebuys.amount === 50, "host's chips at once");
    expect(row(host.ledger!, "Ben").rebuys).toEqual({ count: 1, amount: 60 });
    zeroSum(host.ledger!);
    expect(rebuilt(t.tableId)).toEqual(host.ledger);
  });

  it("timeline context (P8), and the live settle-up preview, read-only while the session runs (P9, P4); a rebuild agrees", async () => {
    const { t, host, others } = await table(["Ben", "Cat"]);
    const [ben, cat] = others as [TestClient, TestClient];
    const all = [host, ben, cat];
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    await sit(cat, 3, 100, host);
    expect(await host.intent({ type: "START" })).toMatchObject({ type: "ACK" });
    await allUntil(all, (v) => v.hand?.status === "BETTING", "hand running");
    while (betting(host)) await passive(all);
    await srv.time.advance(10_000);
    await host.until(() => host.ledger!.hands === 1, "one hand closed");
    const l = host.ledger!;
    const won = l.timeline.filter((e) => e.kind === "HAND_WON");
    expect(won.length).toBeGreaterThan(0);
    expect(won[0]!.handNumber).toBe(1);
    expect(l.timeline.map((e) => e.kind)).toEqual(expect.arrayContaining(["SESSION_STARTED", "SEAT_REQUESTED", "BUY_IN", "HAND_WON"]));
    // The preview squares everyone up from the stacks so far.
    const pv = l.preview!;
    expect(pv.length).toBeGreaterThan(0);
    const tr = pv[0]!;
    expect(tr.paid).toBe(false);
    expect(tr.id).toBeUndefined();
    // P4: no payments until the session ends; the preview changes with every hand.
    expect(await host.intent({ type: "RECORD_PAYMENT", settlementId: "stl_notyetplanned", amount: tr.amount })).toMatchObject({ type: "REJECT", code: "VALIDATION", message: "Payments are recorded after the session ends." });
    expect(rebuilt(t.tableId)).toEqual(host.ledger);
  });

  it("a player who leaves and sits again keeps one row with both buy-ins", async () => {
    const { t, host, others } = await table(["Ben"]);
    const [ben] = others as [TestClient];
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    await ben.intent({ type: "LEAVE_SEAT" });
    await sit(ben, 4, 80, host);
    await host.until(() => row(host.ledger!, "Ben").buyIn === 180, "second buy-in");
    expect(row(host.ledger!, "Ben")).toMatchObject({ seat: 4, buyIn: 180, cashOut: 100, stack: 80, net: 0 });
    expect(host.ledger!.rows).toHaveLength(2);
    expect(rebuilt(t.tableId)).toEqual(host.ledger);
  });

  it("seat shuffles keep hand results on the right players", async () => {
    const { t, host, others } = await table(["Ben"]);
    const [ben] = others as [TestClient];
    await sit(host, 1, 100, host);
    await sit(ben, 2, 300, host);
    await host.intent({ type: "SHUFFLE_SEATS" });
    await host.intent({ type: "START" });
    const a = await actorReady([host, ben]);
    await a.act("FOLD");
    await sync([host, ben]);
    await srv.time.advance(10_000);
    await sync([host, ben]);
    const l = host.ledger!;
    zeroSum(l);
    const seated = new Map(host.latest!.seats.filter((s) => s.player).map((s) => [s.player!.nickname, s.player!.stack]));
    // One blind changed hands; stacks at the table (between hands, before the next blinds) match the ledger.
    expect(Math.abs(row(l, "Ben").net)).toBeGreaterThan(0);
    expect(row(l, "Host").stack + row(l, "Ben").stack).toBe(400);
    expect(seated.size).toBe(2);
    expect(rebuilt(t.tableId)).toEqual(l);
  });

  it("sends the ledger in full once, then only the new timeline entries as deltas (traffic only)", async () => {
    const { t, host, others } = await table(["Ben", "Cat"]);
    const [ben, cat] = others as [TestClient, TestClient];
    await sit(host, 1, 500);
    await sit(ben, 2, 500, host);
    await sit(cat, 3, 500, host);
    for (let i = 0; i < 2; i++) {
      srv.time.advance(60_000); // the rebuy limiter is 2 a minute per seat
      expect(await host.intent({ type: "REBUY", amount: 100 })).toMatchObject({ type: "ACK" });
    }
    await sync([host, ben, cat]);
    // The host was sent one full ledger (on connect) and then only deltas as the timeline grew.
    expect(host.frames.filter((f) => f.type === "LEDGER")).toHaveLength(1);
    expect(host.frames.filter((f) => f.type === "LEDGER_DELTA").length).toBeGreaterThan(0);
    // The delta-applied ledger the client holds matches the full ledger rebuilt from the log (behaviour-preserving).
    expect(host.ledger!.timeline).toEqual(rebuilt(t.tableId).timeline);
    expect(host.ledger).toEqual(rebuilt(t.tableId));
    // A connection that joins late gets one full ledger covering the whole timeline, never a delta it can't attach.
    const late = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Dee"));
    open.push(late);
    await late.until(() => late.ledger !== null, "late ledger");
    expect(late.frames.filter((f) => f.type === "LEDGER")).toHaveLength(1);
    expect(late.frames.filter((f) => f.type === "LEDGER_DELTA")).toHaveLength(0);
    expect(late.ledger!.timeline.length).toBe(rebuilt(t.tableId).timeline.length);
  });

  it("a client that doesn't ask for deltas gets the whole ledger every time, never a delta", async () => {
    const { t, host, others } = await table(["Ben"]);
    const [ben] = others as [TestClient];
    // A spectator that opts out of deltas (an older client).
    const plain = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Plain"), { ledgerDeltas: false });
    open.push(plain);
    await sit(host, 1, 500);
    await sit(ben, 2, 500, host);
    for (let i = 0; i < 2; i++) {
      srv.time.advance(60_000);
      expect(await host.intent({ type: "REBUY", amount: 100 })).toMatchObject({ type: "ACK" });
    }
    await sync([host, ben, plain]);
    expect(plain.frames.filter((f) => f.type === "LEDGER_DELTA")).toHaveLength(0); // never a delta
    expect(plain.frames.filter((f) => f.type === "LEDGER").length).toBeGreaterThan(1); // the whole ledger on each change
    expect(plain.ledger!.timeline).toEqual(rebuilt(t.tableId).timeline); // and it stays correct
  });

  it("on a lost ledger delta, the client drops the old ledger, asks for the whole one, and recovers", async () => {
    const { t, host, others } = await table(["Ben"]);
    const [ben] = others as [TestClient];
    await sit(host, 1, 500);
    await sit(ben, 2, 500, host);
    srv.time.advance(60_000);
    expect(await host.intent({ type: "REBUY", amount: 100 })).toMatchObject({ type: "ACK" });
    await sync([host, ben]);
    // Pretend a delta was lost: the client now holds one fewer entry than the server thinks it sent.
    host.simulateLostLedgerEntry();
    const fullLedgersBefore = host.frames.filter((f) => f.type === "LEDGER").length;
    // The next change sends a delta the client can't attach: it must ask for the whole ledger, not keep the stale one.
    srv.time.advance(60_000);
    expect(await host.intent({ type: "REBUY", amount: 100 })).toMatchObject({ type: "ACK" });
    await host.until(() => host.ledger !== null && host.ledger.timeline.length === rebuilt(t.tableId).timeline.length, "recovered the full ledger");
    expect(host.ledger).toEqual(rebuilt(t.tableId));
    // It recovered by getting a fresh WHOLE ledger (the RESYNC response), not by keeping or patching the stale one.
    expect(host.frames.filter((f) => f.type === "LEDGER").length).toBeGreaterThan(fullLedgersBefore);
  });
});
