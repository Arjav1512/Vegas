// Step 3: every table setting changes the game (game-rules.md §3, §3.1, §15, §16; PRD HOME-001…005, HOST-004, HOST-010).
import { RUNOUT_PAUSE_MS } from "@vegas/protocol";
import type { ChatMessage, TableView } from "@vegas/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { rngForDecks, stackedDeck } from "../../../packages/engine/test-support/decks";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import type { Rng } from "@vegas/engine";
import { actorReady, allUntil, createTable, joinTable, passive, sit, startServer, sync, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open.length = 0;
  await srv.close();
});

/** Host + named players, all seated with `stack` (host in seat 1, then 2, 3, …). */
async function seated(names: string[], stack = 200, rng?: Rng) {
  srv = await startServer(rng);
  const t = await createTable(srv.base);
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  const others: TestClient[] = [];
  for (const n of names) others.push(await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, n)));
  open.push(host, ...others);
  await sit(host, 1, stack, host);
  for (let i = 0; i < others.length; i++) await sit(others[i]!, i + 2, stack, host);
  return { t, host, others, all: [host, ...others] };
}

const posts = (t: string, hand: number) =>
  srv.log
    .read(`${t}:hand:${hand}`)
    .filter((e) => e.type === "FORCED_BET_POSTED")
    .map((e) => [e.payload.kind, e.payload.amount]);
const started = (t: string, hand: number) => srv.log.read(`${t}:hand:${hand}`).find((e) => e.type === "HAND_STARTED")!.payload as Record<string, unknown> & { modifiers: Record<string, unknown> };
const betting = (c: TestClient) => c.latest!.hand?.status === "BETTING";
function chatOf(c: TestClient): ChatMessage[] {
  let list: ChatMessage[] = [];
  for (const f of c.frames) if (f.type === "CHAT") list = f.replace ? [...f.messages] : [...list, ...f.messages];
  return list;
}

/** Checks or calls until the hand leaves BETTING. */
async function callDown(all: TestClient[]) {
  while (betting(all[0]!)) {
    const a = await actorReady(all);
    await a.act(a.latest!.legal!.canCheck ? "CHECK" : "CALL");
    await sync(all);
  }
}

async function nextHand(all: TestClient[], n: number) {
  srv.time.advance(15_000);
  await allUntil(all, (v) => v.handNumber === n, `hand ${n}`);
  await sync(all);
}

describe("settings window: who, when, and validation", () => {
  it("game settings saved during a hand apply from the next hand; management settings at once; nonsense is refused", async () => {
    const { t, host, others, all } = await seated(["Ben"]);
    const [ben] = others as [TestClient];
    expect(await ben.intent({ type: "UPDATE_SETTINGS", settings: { bigBlind: 4 } })).toMatchObject({ type: "REJECT", code: "NOT_HOST" });
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { smallBlind: 5 } })).toMatchObject({ type: "REJECT", code: "VALIDATION" }); // above the big blind
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { bigBlind: 100 } })).toMatchObject({ type: "REJECT", code: "VALIDATION" }); // above the min buy-in
    await host.intent({ type: "START" });
    await allUntil(all, (v) => v.hand?.status === "BETTING", "hand 1");
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { smallBlind: 2, bigBlind: 4, liveLog: true } })).toMatchObject({ type: "ACK" });
    await ben.until(() => ben.latest!.pendingSettings !== null && ben.latest!.config.liveLog, "pending + immediate");
    expect(ben.latest!.pendingSettings).toEqual({ smallBlind: 2, bigBlind: 4 });
    expect(ben.latest!.config.bigBlind).toBe(2);
    expect(chatOf(ben).map((m) => m.text)).toContain("Host changed the game settings. They apply from the next hand.");
    while (betting(host)) await passive(all, "fold");
    await nextHand(all, 2);
    expect(posts(t.tableId, 2)).toEqual([
      ["SB", 2],
      ["BB", 4],
    ]);
    expect(host.latest!.pendingSettings).toBeNull();
    expect(host.latest!.config).toMatchObject({ smallBlind: 2, bigBlind: 4 });
    expect(host.latest!.blinds).toMatchObject({ level: 1, smallBlind: 2, bigBlind: 4 });
  });

  it("between hands game settings apply straight away", async () => {
    const { host } = await seated(["Ben"]);
    await host.intent({ type: "UPDATE_SETTINGS", settings: { actionTimeoutSec: 15, timeBankSec: 20 } });
    await host.until(() => host.latest!.config.actionTimeoutSec === 15, "applied");
    expect(host.latest!.pendingSettings).toBeNull();
    expect(host.latest!.you.timeBankSec).toBe(20); // a new time bank length gives everyone the new length
    await host.intent({ type: "START" });
    const a = await actorReady(open);
    expect(a.latest!.turn!.deadline - srv.time.now()).toBe(15_000); // decision time
  });
});

describe("rising blind levels", () => {
  it("blinds rise with play time, announced; paused time does not count", async () => {
    const { t, host, others, all } = await seated(["Ben"]);
    const [ben] = others as [TestClient];
    await host.intent({ type: "UPDATE_SETTINGS", settings: { blindLevels: true, blindLevelMinutes: 5 } });
    await host.intent({ type: "START" });
    await allUntil(all, (v) => v.hand !== null, "hand 1");
    expect(host.latest!.blinds.nextLevelAt).toBe(srv.time.now() + 5 * 60_000);
    while (betting(host)) await passive(all, "fold");
    await host.intent({ type: "PAUSE" }); // during the hand: applies when it closes
    srv.time.advance(15_000);
    await allUntil(all, (v) => v.paused, "paused");
    srv.time.advance(20 * 60_000); // paused: does not count
    await host.intent({ type: "RESUME" });
    await nextHand(all, 2);
    expect(posts(t.tableId, 2)).toEqual([
      ["SB", 1],
      ["BB", 2],
    ]);
    // Ben steps away: no hands are dealt, but the play clock runs.
    await ben.intent({ type: "SIT_OUT" });
    while (betting(host)) await passive(all, "fold");
    srv.time.advance(5 * 60_000);
    await ben.intent({ type: "SIT_IN" });
    await nextHand(all, 3);
    expect(posts(t.tableId, 3).map((x) => x[1])).toEqual([2, 4]);
    expect(host.latest!.blinds).toMatchObject({ level: 2, smallBlind: 2, bigBlind: 4 });
    expect(chatOf(host).some((m) => m.text === "Blinds are up: 2/4 (level 2).")).toBe(true);
  });
});

describe("run it twice (live votes, 10 s, asked every time)", () => {
  async function allIn(settings: Record<string, unknown>) {
    const ctx = await seated(["Ben"]);
    await ctx.host.intent({ type: "UPDATE_SETTINGS", settings });
    await ctx.host.intent({ type: "START" });
    const a = await actorReady(ctx.all);
    await a.act("ALL_IN");
    const b = await actorReady(ctx.all);
    await b.act("CALL");
    await sync(ctx.all);
    return ctx;
  }

  it("asks both players; each vote shows live; unanimous yes runs twice", async () => {
    const { host, others, all } = await allIn({ runItTwice: true });
    const [ben] = others as [TestClient];
    expect(host.latest!.hand!.status).toBe("RIT_DECISION");
    expect(host.latest!.rit!.deadline - srv.time.now()).toBe(10_000);
    expect(host.latest!.you.ritPending && ben.latest!.you.ritPending).toBe(true);
    const h = host.latest!.handNumber;
    await host.intent({ type: "RIT_VOTE", handNumber: h, vote: true });
    await ben.until(() => ben.latest!.rit!.votes.some((v) => v.seat === 1 && v.vote === true), "vote shows live");
    await ben.intent({ type: "RIT_VOTE", handNumber: h, vote: true });
    // The runout waits for the decision, then deals run 1 and run 2 one street per pause.
    await allUntil(all, (v) => v.hand!.status === "RUNOUT", "runout after the vote");
    for (let street = 0; street < 6; street++) srv.time.advance(RUNOUT_PAUSE_MS);
    await allUntil(all, (v) => v.hand!.status === "POST_HAND", "ran out");
    expect(host.latest!.hand!.secondRun).not.toBeNull();
    expect(host.latest!.hand!.result!.runs).toBe(2);
    expect(host.latest!.rit).toBeNull();
  });

  it("no answer in 10 s counts as no: one run", async () => {
    const { host, all } = await allIn({ runItTwice: true });
    await host.intent({ type: "RIT_VOTE", handNumber: host.latest!.handNumber, vote: true });
    srv.time.advance(10_000);
    await allUntil(all, (v) => v.hand!.status === "RUNOUT", "one run");
    for (let street = 0; street < 3; street++) srv.time.advance(RUNOUT_PAUSE_MS);
    await allUntil(all, (v) => v.hand!.status === "POST_HAND", "timed out");
    expect(host.latest!.hand!.result!.runs).toBe(1);
  });

  it("reveal at all-in: both hands are face up for everyone while the vote runs", async () => {
    const { host, others } = await allIn({ runItTwice: true, revealAllIn: true });
    const [ben] = others as [TestClient];
    const hostSeat = ben.latest!.hand!.seats.find((s) => s.seat === 1)!;
    expect(ben.latest!.hand!.status).toBe("RIT_DECISION");
    expect(hostSeat.cards).toEqual(host.myCards());
  });
});

describe("after the hand: show cards and rabbit hunt", () => {
  it("a player shows one card; the rabbit shows the rest of the board to everyone", async () => {
    const { host, others, all } = await seated(["Ben"]);
    const [ben] = others as [TestClient];
    await host.intent({ type: "UPDATE_SETTINGS", settings: { rabbitHunt: true } });
    await host.intent({ type: "START" });
    const a = await actorReady(all);
    await a.act("FOLD");
    await allUntil(all, (v) => v.hand!.status === "POST_HAND", "folded");
    const h = host.latest!.handNumber;
    const folder = a;
    const card = folder.myCards()![0]!;
    expect(folder.latest!.you.canShow).toBe(true);
    expect(await folder.intent({ type: "SHOW_CARDS", handNumber: h, cards: [card] })).toMatchObject({ type: "ACK" });
    const other = folder === host ? ben : host;
    await other.until(() => other.latest!.hand!.seats.find((s) => s.seat === folder.seat)!.shownCards.includes(card), "shown to others");
    expect(other.latest!.you.canRabbit).toBe(true);
    expect(await other.intent({ type: "RABBIT_HUNT", handNumber: h })).toMatchObject({ type: "ACK" });
    await folder.until(() => folder.latest!.hand!.rabbit?.[0]?.length === 5, "rabbit for everyone");
    expect(folder.latest!.you.canRabbit).toBe(false);
  });

  it("show cards off: refused", async () => {
    const { host, all } = await seated(["Ben"]);
    await host.intent({ type: "UPDATE_SETTINGS", settings: { showCards: false } });
    await host.intent({ type: "START" });
    const a = await actorReady(all);
    await a.act("FOLD");
    await allUntil(all, (v) => v.hand!.status === "POST_HAND", "folded");
    expect(a.latest!.you.canShow).toBe(false);
    expect(await a.intent({ type: "SHOW_CARDS", handNumber: a.latest!.handNumber, cards: [a.myCards()![0]!] })).toMatchObject({ type: "REJECT" });
  });
});

describe("bomb pots", () => {
  it("called for the next hand by the host: everyone posts, preflop is skipped; also automatic every N hands, with a double board", async () => {
    const { t, host, others, all } = await seated(["Ben", "Cat"]);
    const [ben] = others as [TestClient];
    expect(await ben.intent({ type: "TRIGGER_BOMB_POT", on: true })).toMatchObject({ type: "REJECT", code: "NOT_HOST" });
    await host.intent({ type: "UPDATE_SETTINGS", settings: { bombPotBB: 3 } });
    expect(await host.intent({ type: "TRIGGER_BOMB_POT", on: true })).toMatchObject({ type: "ACK" });
    await ben.until(() => ben.latest!.bombPotNext, "everyone sees it");
    await host.intent({ type: "START" });
    await allUntil(all, (v) => v.hand !== null, "bomb hand");
    expect(posts(t.tableId, 1)).toEqual([
      ["BOMB", 6],
      ["BOMB", 6],
      ["BOMB", 6],
    ]);
    expect(host.latest!.hand).toMatchObject({ bombPot: true, street: "FLOP" });
    expect(host.latest!.bombPotNext).toBe(false);
    await callDown(all);
    await host.intent({ type: "UPDATE_SETTINGS", settings: { bombPotEvery: 2, bombPotDoubleBoard: true } });
    await nextHand(all, 2);
    expect(host.latest!.hand!.bombPot).toBe(true); // hand 2 of every 2
    expect(host.latest!.hand!.boards).toHaveLength(2);
    expect(started(t.tableId, 2).modifiers).toMatchObject({ bombPot: 6, boards: 2 });
  });
});

describe("deal to away players, rebuys, home-rule modifiers", () => {
  it("away players are dealt in, post their blind and fold or check at once", async () => {
    const { t, host, others, all } = await seated(["Ben", "Cat"]);
    const [ben] = others as [TestClient];
    await host.intent({ type: "UPDATE_SETTINGS", settings: { dealToAway: true } });
    await ben.intent({ type: "SIT_OUT" });
    await host.intent({ type: "START" });
    await allUntil(all, (v) => v.hand !== null, "hand");
    const dealt = (started(t.tableId, 1).seats as { seat: number }[]).map((s) => s.seat);
    expect(dealt).toEqual([1, 2, 3]);
    await sync(all);
    // Ben (seat 2, small blind) never holds up the hand: whenever it reaches him he has already acted.
    expect(host.latest!.hand!.toAct).not.toBe(2);
  });

  it("rebuys can be turned off", async () => {
    const { host, others } = await seated(["Ben"]);
    const [ben] = others as [TestClient];
    await host.intent({ type: "UPDATE_SETTINGS", settings: { allowRebuys: false } });
    expect(await ben.intent({ type: "REBUY", amount: 100 })).toMatchObject({ type: "REJECT", code: "REBUYS_OFF" });
  });

  it("run it twice, rabbit, show cards, all-in reveal and the 7-2 bounty reach the engine as hand modifiers", async () => {
    const { t, host } = await seated(["Ben"]);
    await host.intent({ type: "UPDATE_SETTINGS", settings: { runItTwice: true, rabbitHunt: true, showCards: false, revealAllIn: true, bounty72: 15 } });
    await host.intent({ type: "START" });
    await host.until(() => host.latest!.hand !== null, "hand");
    expect(started(t.tableId, 1).modifiers).toMatchObject({ ritAllowed: true, rabbitHunt: true, showCards: false, revealAllIn: true, bounty72: 15 });
  });
});

describe("7-2 bounty and the session bad beat jackpot (stacked decks)", () => {
  it("a shown 7-2 that wins the pot collects the bounty from the other player", async () => {
    const deck = stackedDeck({ seats: [1, 2], button: 1, holes: { 2: ["7h", "2c"], 1: ["Ks", "Qd"] }, boards: [["7s", "7d", "2s", "4c", "9h"]] });
    const { host, others, all } = await seated(["Ben"], 200, rngForDecks([deck], seededRng(3)));
    await host.intent({ type: "UPDATE_SETTINGS", settings: { bounty72: 25 } });
    await host.intent({ type: "START" });
    await callDown(all);
    await allUntil(all, (v) => v.hand!.status === "POST_HAND", "showdown");
    expect(host.latest!.hand!.bounty).toEqual({ winner: 2, total: 25 });
    expect(others[0]!.latest!.hand!.seats.find((s) => s.seat === 2)!.stack).toBe(200 + 2 + 25);
  });

  it("drops build the jackpot; a qualifying bad beat pays loser 50%, winner 25%, the rest 25%; the ledger stays zero", async () => {
    const deck = stackedDeck({
      seats: [1, 2, 3, 4],
      button: 1,
      holes: { 2: ["8d", "8c"], 3: ["Qc", "Kc"], 4: ["2d", "3h"], 1: ["4s", "5d"] },
      boards: [["8s", "8h", "9c", "Tc", "Jc"]],
    });
    const { host, all } = await seated(["Ben", "Cat", "Dee"], 200, rngForDecks([deck], seededRng(5)));
    await host.intent({ type: "UPDATE_SETTINGS", settings: { jackpot: true, jackpotDropBB: 5 } });
    expect(host.latest!.jackpot).toEqual({ balance: 0 });
    await host.intent({ type: "START" });
    const opener = await actorReady(all);
    await opener.act("RAISE", 20);
    await callDown(all);
    await allUntil(all, (v) => v.hand!.status === "POST_HAND", "showdown");
    expect(host.latest!.jackpot).toEqual({ balance: 10 }); // 5 BB from a main pot of 80
    await host.until(() => chatOf(host).some((m) => m.text.startsWith("Bad beat jackpot! Ben lost with four of a kind")), "announced");
    // H9: everyone sees who gets what until the next hand starts.
    const hit = { handNumber: 1, total: 10, loser: { seat: 2, amount: 6 }, winner: { seat: 3, amount: 2 }, table: { seats: [1, 4], each: 1, amount: 2 } };
    for (const c of all) expect(c.latest!.jackpotHit).toEqual(hit);
    await nextHand(all, 2);
    for (const c of all) expect(c.latest!.jackpotHit).toBeNull();
    await host.until(() => host.ledger!.jackpot?.paid === 10, "paid out");
    const l = host.ledger!;
    expect(l.timeline.filter((e) => e.kind === "JACKPOT_PAID").map((e) => [e.nickname, e.amount])).toEqual([
      ["Ben", 6],
      ["Cat", 2],
      ["Host", 1],
      ["Dee", 1],
    ]);
    expect(l.jackpot!.balance).toBe(0);
    expect(l.totals.net).toBe(0);
  });

  it("pays when the winning hand shows first: the beaten quads are shown, not mucked (QA-01)", async () => {
    // Seat 2 (first left of the button, no river bet) shows the straight flush first; seat 3's quads must still count.
    const deck = stackedDeck({
      seats: [1, 2, 3, 4],
      button: 1,
      holes: { 2: ["Qc", "Kc"], 3: ["8d", "8c"], 4: ["2d", "3h"], 1: ["4s", "5d"] },
      boards: [["8s", "8h", "9c", "Tc", "Jc"]],
    });
    const { host, all } = await seated(["Ben", "Cat", "Dee"], 200, rngForDecks([deck], seededRng(5)));
    await host.intent({ type: "UPDATE_SETTINGS", settings: { jackpot: true, jackpotDropBB: 5 } });
    await host.intent({ type: "START" });
    const opener = await actorReady(all);
    await opener.act("RAISE", 20);
    await callDown(all);
    await allUntil(all, (v) => v.hand!.status === "POST_HAND", "showdown");
    for (const c of all) expect(c.latest!.hand!.seats.find((x) => x.seat === 3)!.cards).toEqual(["8d", "8c"]);
    await host.until(() => chatOf(host).some((m) => m.text.startsWith("Bad beat jackpot! Cat lost with four of a kind")), "announced");
    expect(host.latest!.jackpotHit).toMatchObject({ total: 10, loser: { seat: 3, amount: 6 }, winner: { seat: 2, amount: 2 } });
    expect(started(host.latest!.tableId, 1).modifiers).toMatchObject({ badBeatMinValue: expect.any(Number), badBeatMinDealtIn: 4 });
  });

  it("at session end the jackpot goes back pro rata; the ledger shows it and stays zero", async () => {
    const { host, all } = await seated(["Ben"]);
    await host.intent({ type: "UPDATE_SETTINGS", settings: { jackpot: true } });
    await host.intent({ type: "START" });
    await callDown(all);
    await allUntil(all, (v) => v.hand!.status === "POST_HAND", "showdown");
    expect(host.latest!.jackpot!.balance).toBe(2);
    await host.intent({ type: "END_SESSION" });
    srv.time.advance(15_000);
    await host.until(() => host.ledger!.final, "final");
    const l = host.ledger!;
    expect(l.jackpot).toEqual({ dropped: 2, paid: 0, returned: 2, balance: 0 });
    expect(l.timeline.filter((e) => e.kind === "JACKPOT_RETURNED").reduce((a, e) => a + e.amount, 0)).toBe(2);
    expect(l.totals.net).toBe(0);
    expect(l.settlement).not.toBeNull();
  });
});

describe("high hand", () => {
  it("the best shown hand of the session is announced and shown to everyone", async () => {
    const deck = stackedDeck({ seats: [1, 2], button: 1, holes: { 2: ["9d", "9c"], 1: ["Ks", "Qd"] }, boards: [["9s", "9h", "4c", "7d", "Jh"]] });
    const { host, others, all } = await seated(["Ben"], 200, rngForDecks([deck], seededRng(9)));
    await host.intent({ type: "UPDATE_SETTINGS", settings: { highHand: true } });
    await host.intent({ type: "START" });
    await callDown(all);
    await others[0]!.until(() => others[0]!.latest!.highHand !== null, "high hand");
    const hh = others[0]!.latest!.highHand as NonNullable<TableView["highHand"]>;
    expect(hh).toMatchObject({ nickname: "Ben", handName: "Four of a kind, nines", handNumber: 1 });
  });

  it("a hand under a full house is recorded but not announced (owner, 2026-12-09; QA-08)", async () => {
    // Ben wins with a pair of nines: the session's best so far, recorded in the log, but nothing on screen.
    const deck = stackedDeck({ seats: [1, 2], button: 1, holes: { 2: ["9d", "8c"], 1: ["Ks", "2d"] }, boards: [["9s", "5h", "4c", "7d", "Jh"]] });
    const { t, host, others, all } = await seated(["Ben"], 200, rngForDecks([deck], seededRng(9)));
    await host.intent({ type: "UPDATE_SETTINGS", settings: { highHand: true } });
    await host.intent({ type: "START" });
    await callDown(all);
    await allUntil(all, (v) => v.hand!.status === "POST_HAND", "showdown");
    await sync(all);
    expect(srv.log.read(`${t.tableId}:session`).filter((e) => e.type === "HIGH_HAND_SET").map((e) => e.payload.handName)).toEqual(["Pair of nines"]);
    expect(others[0]!.latest!.highHand).toBeNull();
    expect(chatOf(host).some((m) => m.text.startsWith("New high hand"))).toBe(false);
  });
});
