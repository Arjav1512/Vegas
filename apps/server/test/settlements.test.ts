// Settle up after the session (P4; docs/design-system/proposals/P4-ledger.md §2-§3; LEDG-003, LEDG-005, LEDG-007):
// the final list is fixed with ids when the session ends, payments can be partial, a mistake is reversed by a new
// entry (never edited), who may record, the 30-day results window, and the lifetime ledger API for accounts.
import { randomUUID } from "node:crypto";
import type { AccountLedger, LedgerView, SettlementTransfer } from "@vegas/protocol";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import { supabaseVerifier } from "../src/auth";
import { ledgerView, rebuildLedger } from "../src/ledger";
import { ENDED_KEEP_MS, MemoryStore, paymentProblem, withinResultsWindow } from "../src/persist/store";
import { fakeSupabase, type FakeSupabase } from "./auth-support";
import { allUntil, joinTable, passive, sit, startServer, TABLE, TestClient, type TestServer } from "./helpers";

let supa: FakeSupabase;
beforeAll(async () => {
  supa = await fakeSupabase();
});
afterAll(() => supa.close());

const servers: TestServer[] = [];
const clients: TestClient[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
  for (const s of servers.splice(0)) await s.close().catch(() => {});
});

async function boot(store = new MemoryStore()): Promise<TestServer & { store: MemoryStore }> {
  const srv = await startServer(seededRng(11), { store, deps: { verifier: supabaseVerifier(supa.url) } });
  servers.push(srv);
  return Object.assign(srv, { store });
}

const auth = (token: string) => ({ authorization: `Bearer ${token}`, "content-type": "application/json" });

/**
 * Host (an account), Ben (an account) and Cat (a guest) sit with 100 each; host and Ben go all in, Cat folds, and
 * the host ends the session. Returns the final ledger as everyone sees it.
 */
async function endedSession(srv: TestServer) {
  const hostAccount = randomUUID();
  const benAccount = randomUUID();
  const hostToken = await supa.token(hostAccount);
  const benToken = await supa.token(benAccount);
  const created = await fetch(`${srv.base}/api/tables`, { method: "POST", headers: auth(hostToken), body: JSON.stringify(TABLE) });
  const t = (await created.json()) as { tableId: string; guestToken: string; invitePath: string };
  const invite = t.invitePath.split("/").pop()!;
  const benJoin = await fetch(`${srv.base}/api/invites/${invite}/join`, { method: "POST", headers: auth(benToken), body: "{}" });
  const benSeat = ((await benJoin.json()) as { guestToken: string }).guestToken;
  const host = await TestClient.connect(srv.port, t.tableId, t.guestToken);
  const ben = await TestClient.connect(srv.port, t.tableId, benSeat);
  const cat = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, invite, "Cat"));
  clients.push(host, ben, cat);
  const all = [host, ben, cat];
  await sit(host, 1, 100, host, { nickname: "Host" });
  await sit(ben, 2, 100, host, { nickname: "Ben" });
  await sit(cat, 3, 100, host, { nickname: "Cat" });
  expect(await host.intent({ type: "START" })).toMatchObject({ type: "ACK" });
  await allUntil(all, (v) => v.hand?.status === "BETTING", "hand running");
  while (host.latest!.hand?.status === "BETTING") {
    const toAct = host.latest!.hand.toAct;
    await passive(all, toAct === cat.seat ? "fold" : "shove");
  }
  // The all-in runs out the board street by street: let the table's clock run until the hand closes.
  for (let i = 0; i < 40 && host.ledger!.hands === 0; i++) {
    await srv.time.advance(1_000);
    await new Promise((r) => setTimeout(r, 5));
  }
  await host.until(() => host.ledger!.hands === 1, "the hand closed");
  expect(await host.intent({ type: "END_SESSION" })).toMatchObject({ type: "ACK" });
  await allUntil(all, () => true, "sync");
  // The next hand may already be dealt: it is played out (folded) before the session ends.
  await allUntil(all, () => true, "sync");
  for (let i = 0; i < 40 && !host.ledger!.final; i++) {
    if ((host.latest!.hand?.status as string | undefined) === "BETTING") await passive(all, "fold");
    else {
      await srv.time.advance(1_000);
      await new Promise((r) => setTimeout(r, 5));
    }
  }
  await host.until(() => host.ledger!.final && (host.ledger!.settlement?.length ?? 0) > 0, "the final settle-up");
  return { tableId: t.tableId, host, ben, cat, all, hostAccount, benAccount, hostToken, benToken };
}

const list = (c: TestClient): readonly SettlementTransfer[] => c.ledger!.settlement!;
const find = (c: TestClient, id: string) => list(c).find((x) => x.id === id)!;
const rebuilt = (srv: TestServer, tableId: string): LedgerView => ledgerView(rebuildLedger(srv.log, tableId));

describe("the final settle-up list (P4)", () => {
  it("is fixed with ids when the session ends, written with each player's result, and rebuilt from the log alone", async () => {
    const srv = await boot();
    const s = await endedSession(srv);
    const l = s.host.ledger!;
    expect(l.preview).toBeNull();
    for (const t of l.settlement!) expect(t).toMatchObject({ id: expect.stringMatching(/^stl_/), paid: false, paidAmount: 0, payments: [] });
    await srv.app.registry.settled(s.tableId);
    const stored = srv.store.tables.get(s.tableId)!;
    expect([...stored.settlements.values()].map((r) => [r.id, r.fromAlias, r.toAlias, r.amount])).toEqual(l.settlement!.map((t) => [t.id, t.from, t.to, t.amount]));
    expect([...stored.results.values()].map((r) => [r.nickname, r.net]).sort()).toEqual(l.rows.map((r) => [r.nickname, r.net]).sort());
    for (const r of stored.results.values()) expect(r.net).toBe(r.cashOut - (r.buyIn + r.rebuys + r.adjustments));
    expect([...stored.events.values()].some((e) => e.type === "SETTLEMENT_PLANNED")).toBe(true);
    expect(rebuilt(srv, s.tableId)).toEqual(l);
  });
});

describe("recording payments (L3) and reversing them (L5)", () => {
  it("partial payments add up, the payer, payee and host may record, others may not, and amounts are checked", async () => {
    const srv = await boot();
    const s = await endedSession(srv);
    const t = list(s.host).find((x) => x.amount >= 4)!;
    const by = (alias: string) => s.all.find((c) => c.latest!.you.alias === alias)!;
    const payer = by(t.from);
    const payee = by(t.to);
    const outsider = s.all.find((c) => c !== payer && c !== payee && !c.latest!.you.canManage);
    if (outsider) expect(await outsider.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: 1 })).toMatchObject({ type: "REJECT", code: "NOT_HOST" });
    expect(await payer.intent({ type: "RECORD_PAYMENT", settlementId: "stl_notinthissession", amount: 1 })).toMatchObject({ type: "REJECT", code: "NO_REQUEST" });
    expect(await payer.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: t.amount + 1 })).toMatchObject({ type: "REJECT", code: "BAD_AMOUNT", message: `That's more than the ${t.amount} left.` });
    const half = Math.floor(t.amount / 2);
    expect(await payer.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: half })).toMatchObject({ type: "ACK" });
    for (const c of s.all) await c.until(() => find(c, t.id!).paidAmount === half, "everyone sees the partial payment");
    expect(find(s.cat, t.id!)).toMatchObject({ paid: false, paidAmount: half });
    expect(find(s.cat, t.id!).payments).toEqual([{ id: expect.stringMatching(/^pay_/), amount: half, at: expect.any(String), by: t.from, byNickname: t.fromNickname, reverses: null, reversed: false }]);
    // The host settles the rest for them (within the results window).
    const rest = t.amount - half;
    expect(await s.host.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: rest + 1 })).toMatchObject({ type: "REJECT", code: "BAD_AMOUNT", message: `That's more than the ${rest} left.` });
    expect(await s.host.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: rest })).toMatchObject({ type: "ACK" });
    await payee.until(() => find(payee, t.id!).paid, "completed");
    expect(await payee.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: 1 })).toMatchObject({ type: "REJECT", code: "NO_CHANGE", message: "This is already paid in full." });
    await srv.app.registry.settled(s.tableId);
    const rows = [...srv.store.tables.get(s.tableId)!.payments.values()];
    expect(rows.map((r) => [r.settlementId, r.amount, r.reverses])).toEqual([
      [t.id, half, null],
      [t.id, rest, null],
    ]);
    expect(rebuilt(srv, s.tableId)).toEqual(s.host.ledger);
  });

  it("two payments sent at the same moment that together would overpay: exactly one is recorded", async () => {
    const srv = await boot();
    const s = await endedSession(srv);
    const t = list(s.host).find((x) => x.amount >= 2)!;
    const payer = s.all.find((c) => c.latest!.you.alias === t.from)!;
    const payee = s.all.find((c) => c.latest!.you.alias === t.to)!;
    // Both send the whole amount without waiting for each other: the table takes one, refuses the other.
    const replies = await Promise.all([payer.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: t.amount }), payee.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: t.amount })]);
    expect(replies.map((r) => r.type).sort()).toEqual(["ACK", "REJECT"]);
    expect(replies.find((r) => r.type === "REJECT")).toMatchObject({ code: "NO_CHANGE", message: "This is already paid in full." });
    await srv.app.registry.settled(s.tableId);
    expect([...srv.store.tables.get(s.tableId)!.payments.values()].map((r) => r.amount)).toEqual([t.amount]);
  });

  it("a reversal is a new entry that cancels one payment; both stay, it happens once, and a reversal can't be reversed", async () => {
    const srv = await boot();
    const s = await endedSession(srv);
    const t = list(s.host).find((x) => x.amount >= 2)!;
    const payee = s.all.find((c) => c.latest!.you.alias === t.to)!;
    const payer = s.all.find((c) => c.latest!.you.alias === t.from)!;
    expect(await payer.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: 2 })).toMatchObject({ type: "ACK" });
    await payee.until(() => find(payee, t.id!).paidAmount === 2, "the payment");
    const paymentId = find(payee, t.id!).payments![0]!.id;
    // Anyone who may record may reverse, including someone else's entry.
    expect(await payee.intent({ type: "REVERSE_PAYMENT", paymentId })).toMatchObject({ type: "ACK" });
    await payer.until(() => find(payer, t.id!).paidAmount === 0, "reversed");
    const history = find(payer, t.id!).payments!;
    expect(history.map((p) => [p.amount, p.reverses, p.reversed, p.by])).toEqual([
      [2, null, true, t.from],
      [-2, paymentId, false, t.to],
    ]);
    expect(await payer.intent({ type: "REVERSE_PAYMENT", paymentId })).toMatchObject({ type: "REJECT", code: "NO_CHANGE", message: "That payment was already reversed." });
    expect(await payer.intent({ type: "REVERSE_PAYMENT", paymentId: history[1]!.id })).toMatchObject({ type: "REJECT", code: "VALIDATION" });
    expect(await payer.intent({ type: "REVERSE_PAYMENT", paymentId: "pay_notinthissession" })).toMatchObject({ type: "REJECT", code: "NO_REQUEST" });
    await srv.app.registry.settled(s.tableId);
    expect([...srv.store.tables.get(s.tableId)!.payments.values()].map((r) => [r.amount, r.reverses])).toEqual([
      [2, null],
      [-2, paymentId],
    ]);
    expect(rebuilt(srv, s.tableId)).toEqual(payer.ledger);
  });

  it("limits payment actions to 30 a minute per player", async () => {
    const srv = await boot();
    const s = await endedSession(srv);
    const t = list(s.host).find((x) => x.amount >= 2)!;
    const payer = s.all.find((c) => c.latest!.you.alias === t.from)!;
    expect(await payer.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: 1 })).toMatchObject({ type: "ACK" });
    await payer.until(() => find(payer, t.id!).payments!.length === 1, "paid");
    let id = find(payer, t.id!).payments![0]!.id;
    // Reversing and paying again, 29 more times, stays within the limit; the 31st action is refused.
    // 1.5 s apart (the socket allows 20 messages a second), all within one minute.
    for (let i = 0; i < 29; i++) {
      await srv.time.advance(1_500);
      const r = await payer.intent(i % 2 === 0 ? { type: "REVERSE_PAYMENT", paymentId: id } : { type: "RECORD_PAYMENT", settlementId: t.id!, amount: 1 });
      expect(r, `action ${i}: ${JSON.stringify(r)}`).toMatchObject({ type: "ACK" });
      await payer.until(() => find(payer, t.id!).payments!.length === i + 2, "the entry");
      id = find(payer, t.id!).payments!.at(-1)!.id;
    }
    await srv.time.advance(1_500);
    expect(await payer.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: 1 })).toMatchObject({ type: "REJECT", code: "RATE_LIMITED" });
    await srv.time.advance(60_000);
    expect(await payer.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: 1 })).toMatchObject({ type: "ACK" });
  });
});

describe("the 30-day results window (OQ-3)", () => {
  it("is open until exactly 30 days after the end, then closed (the boundary)", () => {
    const end = "2026-11-07T20:00:00.000Z";
    const at = Date.parse(end);
    expect(withinResultsWindow(end, at)).toBe(true);
    expect(withinResultsWindow(end, at + ENDED_KEEP_MS - 1)).toBe(true);
    expect(withinResultsWindow(end, at + ENDED_KEEP_MS)).toBe(false);
    // The P4 mockup's date: a session on Nov 8 is still open on Dec 7 (29 days), one from Nov 7 at the same time is not.
    expect(withinResultsWindow("2026-11-08T20:00:00.000Z", Date.parse("2026-12-07T20:00:00.000Z"))).toBe(true);
    expect(withinResultsWindow("2026-11-07T20:00:00.000Z", Date.parse("2026-12-07T20:00:00.000Z"))).toBe(false);
  });

  it("the host records for others until 30 days have passed; after that only the payer and payee", async () => {
    const srv = await boot();
    const s = await endedSession(srv);
    const t = list(s.host).find((x) => x.amount >= 2 && x.from !== s.host.latest!.you.alias && x.to !== s.host.latest!.you.alias);
    if (!t) return; // the host is in every transfer of this deal: nothing to check here
    const payer = s.all.find((c) => c.latest!.you.alias === t.from)!;
    const endedAt = Date.parse(s.host.ledger!.endedAt!);
    await srv.time.advance(endedAt + ENDED_KEEP_MS - 1 - srv.time.now());
    expect(await s.host.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: 1 })).toMatchObject({ type: "ACK" });
    await srv.time.advance(1);
    expect(await s.host.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: 1 })).toMatchObject({ type: "REJECT", code: "NOT_HOST", message: "The results window has closed: only the two players can record this now." });
    expect(await payer.intent({ type: "RECORD_PAYMENT", settlementId: t.id!, amount: 1 })).toMatchObject({ type: "ACK" });
  });

  it("the lifetime ledger links a session's results only within the window", async () => {
    const srv = await boot();
    const s = await endedSession(srv);
    await srv.app.registry.settled(s.tableId);
    const endedAt = Date.parse(s.host.ledger!.endedAt!);
    const open = async () => ((await (await fetch(`${srv.base}/api/v1/me/ledger`, { headers: auth(s.benToken) })).json()) as AccountLedger).sessions[0]!.open;
    await srv.time.advance(endedAt + ENDED_KEEP_MS - 1 - srv.time.now());
    expect(await open()).toBe(true);
    await srv.time.advance(1);
    expect(await open()).toBe(false);
  });
});

describe("the lifetime ledger API (L1, L2; accounts only)", () => {
  it("needs a signed-in account and shows only that account's sessions and settlements, with totals", async () => {
    const srv = await boot();
    const s = await endedSession(srv);
    await srv.app.registry.settled(s.tableId);
    expect((await fetch(`${srv.base}/api/v1/me/ledger`)).status).toBe(401);
    const stranger = (await (await fetch(`${srv.base}/api/v1/me/ledger`, { headers: auth(await supa.token(randomUUID())) })).json()) as AccountLedger;
    expect(stranger).toEqual({ sessions: [], settlements: [], totals: { sessions: 0, net: 0, owedToYou: 0, youOwe: 0 } });
    const ben = (await (await fetch(`${srv.base}/api/v1/me/ledger`, { headers: auth(s.benToken) })).json()) as AccountLedger;
    const benRow = s.host.ledger!.rows.find((r) => r.nickname === "Ben")!;
    expect(ben.sessions).toEqual([{ tableId: s.tableId, name: TABLE.tableName, game: "NLH 1/2", endedAt: s.host.ledger!.endedAt, buyIn: 100, cashOut: benRow.cashOut, net: benRow.net, open: true }]);
    expect(ben.totals.sessions).toBe(1);
    expect(ben.totals.net).toBe(benRow.net);
    const benAlias = s.ben.latest!.you.alias;
    const mine = s.host.ledger!.settlement!.filter((t) => t.from === benAlias || t.to === benAlias);
    expect(ben.settlements.map((x) => x.id).sort()).toEqual(mine.map((t) => t.id).sort());
    for (const x of ben.settlements) {
      expect(x.from.you || x.to.you).toBe(true);
      expect(x).toMatchObject({ tableName: TABLE.tableName, paid: 0, payments: [], you: benAlias });
      const other = x.from.you ? x.to : x.from;
      // Cat is a guest: shown as such; the host has an account.
      expect(other.guest).toBe(other.nickname === "Cat");
    }
    expect(ben.totals.owedToYou).toBe(mine.filter((t) => t.to === benAlias).reduce((a, t) => a + t.amount, 0));
    expect(ben.totals.youOwe).toBe(mine.filter((t) => t.from === benAlias).reduce((a, t) => a + t.amount, 0));
  });

  it("records and reverses from the ledger (payer or payee only), and the table's results page sees it live", async () => {
    const srv = await boot();
    const s = await endedSession(srv);
    await srv.app.registry.settled(s.tableId);
    const benAlias = s.ben.latest!.you.alias;
    const t = s.host.ledger!.settlement!.find((x) => (x.from === benAlias || x.to === benAlias) && x.amount >= 2);
    if (!t) return;
    const post = (path: string, token: string, body: unknown) => fetch(`${srv.base}${path}`, { method: "POST", headers: auth(token), body: JSON.stringify(body) });
    // The host (not a party) may not record from the lifetime ledger, even within the window.
    const hostIsParty = t.from === s.host.latest!.you.alias || t.to === s.host.latest!.you.alias;
    if (!hostIsParty) expect((await post(`/api/v1/settlements/${t.id}/payments`, s.hostToken, { amount: 1 })).status).toBe(403);
    expect((await post(`/api/v1/settlements/${t.id}/payments`, s.benToken, { amount: 1, note: "₹100" })).status).toBe(400);
    const over = await post(`/api/v1/settlements/${t.id}/payments`, s.benToken, { amount: t.amount + 1 });
    expect(over.status).toBe(409);
    const ok = await post(`/api/v1/settlements/${t.id}/payments`, s.benToken, { amount: 1 });
    expect(ok.status).toBe(200);
    const after = (await ok.json()) as AccountLedger;
    const mine = after.settlements.find((x) => x.id === t.id)!;
    expect(mine.paid).toBe(1);
    await s.cat.until(() => find(s.cat, t.id!).paidAmount === 1, "the results page sees it");
    const rev = await post(`/api/v1/payments/${mine.payments[0]!.id}/reverse`, s.benToken, {});
    expect(rev.status).toBe(200);
    expect(((await rev.json()) as AccountLedger).settlements.find((x) => x.id === t.id)!.paid).toBe(0);
    expect((await post(`/api/v1/payments/${mine.payments[0]!.id}/reverse`, s.benToken, {})).status).toBe(409);
  });

  it("a session no longer loaded (after a restart, past 30 days) is recorded straight to the store, on the same stream", async () => {
    const store = new MemoryStore();
    const first = await boot(store);
    const s = await endedSession(first);
    await first.app.registry.settled(s.tableId);
    const benAlias = s.ben.latest!.you.alias;
    const t = s.host.ledger!.settlement!.find((x) => (x.from === benAlias || x.to === benAlias) && x.amount >= 2);
    if (!t) return;
    // A new server that loaded nothing: the session ended long ago.
    const second = await boot(store);
    expect(second.app.registry.table(s.tableId)).toBeUndefined();
    const res = await fetch(`${second.base}/api/v1/settlements/${t.id}/payments`, { method: "POST", headers: auth(s.benToken), body: JSON.stringify({ amount: 2 }) });
    expect(res.status).toBe(200);
    const stored = store.tables.get(s.tableId)!;
    const events = [...stored.events.values()].filter((e) => e.streamId === `${s.tableId}:session`).sort((a, b) => a.seq - b.seq);
    expect(events.at(-1)).toMatchObject({ type: "SETTLEMENT_PAYMENT_RECORDED", payload: { settlementId: t.id, amount: 2, by: benAlias, byNickname: "Ben" } });
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
    // A rebuild of the stored log agrees with the stored rows.
    const log = new (await import("../src/eventlog")).InMemoryEventLog();
    log.load([...stored.events.values()]);
    expect(ledgerView(rebuildLedger(log, s.tableId)).settlement!.find((x) => x.id === t.id)!.paidAmount).toBe(2);
    // The host is not a party: refused here too.
    if (t.from !== s.host.latest!.you.alias && t.to !== s.host.latest!.you.alias) {
      const host = await fetch(`${second.base}/api/v1/settlements/${t.id}/payments`, { method: "POST", headers: auth(s.hostToken), body: JSON.stringify({ amount: 1 }) });
      expect(host.status).toBe(403);
    }
  });
});

describe("the payment rule (the database trigger's twin)", () => {
  const p = (id: string, amount: number, reverses: string | null = null) => ({ id, settlementId: "stl_x", amount, reverses, recordedBy: "sp_a", recordedAt: "2026-12-07T20:00:00Z" });
  it("keeps the total within 0 to the amount and makes a reversal cancel exactly one payment", () => {
    expect(paymentProblem(10, [], { amount: 10, reverses: null })).toBeNull();
    expect(paymentProblem(10, [p("pay_1", 6)], { amount: 5, reverses: null })).toBe("more than what is left");
    expect(paymentProblem(10, [], { amount: -1, reverses: null })).toBe("a negative entry must reverse a payment");
    expect(paymentProblem(10, [p("pay_1", 6)], { amount: -6, reverses: "pay_1" })).toBeNull();
    expect(paymentProblem(10, [p("pay_1", 6)], { amount: -5, reverses: "pay_1" })).toBe("a reversal cancels the whole payment");
    expect(paymentProblem(10, [p("pay_1", 6), p("pay_2", -6, "pay_1")], { amount: -6, reverses: "pay_1" })).toBe("that payment was already reversed");
    expect(paymentProblem(10, [p("pay_1", 6), p("pay_2", -6, "pay_1")], { amount: 6, reverses: "pay_2" })).toBe("a reversal must name a payment of this settlement");
  });
});
