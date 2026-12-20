// Pacing (game-rules.md §10.4, owner 2026-12-20): what every player receives, and when. The two pilot defects: the
// winner named before the last cards were shown, and a player's clock running while the board was still being dealt.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cuesMs, PACE_TIMES, type TableView } from "@vegas/protocol";
import { actorReady, allUntil, createTable, joinTable, sit, startServer, sync, TestClient, type TestServer } from "./helpers";

const T = PACE_TIMES.NORMAL;
let srv: TestServer;
let open: TestClient[] = [];

beforeEach(async () => {
  srv = await startServer(undefined, { deps: { pacing: true } });
});
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open = [];
  await srv.close();
});

/** A table with the given players seated (and one person watching). */
async function table(stacks: readonly number[], settings: Record<string, unknown> = {}) {
  const t = await createTable(srv.base);
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  open.push(host);
  await sit(host, 1, stacks[0]!);
  const all = [host];
  for (const [i, stack] of stacks.slice(1).entries()) {
    const c = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, `P${i + 2}`));
    open.push(c);
    await sit(c, i + 2, stack, host);
    all.push(c);
  }
  const watcher = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Watcher"));
  open.push(watcher);
  if (Object.keys(settings).length) await host.intent({ type: "UPDATE_SETTINGS", settings });
  await host.intent({ type: "START" });
  await allUntil(open, (v) => v.hand !== null, "dealt");
  await sync(open);
  return { t, host, all };
}

/** Lets the time of one held moment pass, up to the next change everyone sees. Returns how long it took, in ms. */
async function rest(): Promise<number> {
  const from = srv.time.now();
  const seq = open[0]!.latestSeq;
  for (let i = 0; i < 50; i++) {
    srv.time.advance(srv.time.untilNext());
    await sync(open);
    if (open[0]!.latestSeq !== seq) return srv.time.now() - from;
  }
  throw new Error("nothing happened");
}

const view = () => open[0]!.latest!;
const bets = (v: TableView) => v.hand!.seats.filter((s) => s.streetContribution > 0).length;

describe("after an action the table rests on it", () => {
  it("the bet is out, the actor stays marked, nobody is to act; then the turn passes with the full decision time", async () => {
    const { all } = await table([100, 100, 100]);
    const a = await actorReady(all);
    const seat = a.seat!;
    await a.act("RAISE", 6);
    await sync(open);
    for (const c of open) {
      expect(c.latest!.hand).toMatchObject({ acted: seat, toAct: null });
      expect(c.latest!.turn).toBeNull();
      expect(c.latest!.legal).toBeNull();
      expect(c.latest!.hand!.seats.find((s) => s.seat === seat)).toMatchObject({ streetContribution: 6, lastAction: "RAISE" });
    }
    // Nobody can act while it rests, not even by hand.
    for (const c of all) expect(await c.act("CALL")).toMatchObject({ type: "REJECT", code: "NOT_YOUR_TURN" });
    expect(await rest()).toBe(T.raise);
    expect(view().hand!.acted).toBeNull();
    expect(view().turn!.deadline - srv.time.now()).toBe(30_000);
  });

  it.each([
    ["FOLD", T.fold],
    ["CALL", T.call],
    ["ALL_IN", T.raise],
  ] as const)("%s rests %i ms", async (action, ms) => {
    const { all } = await table([100, 100, 100]);
    await (await actorReady(all)).act(action);
    await sync(open);
    expect(await rest()).toBe(ms);
  });

  it("the action that ends a street is seen before its bets leave: the call stays out, then the flop comes", async () => {
    const { all } = await table([100, 100]);
    await (await actorReady(all)).act("CALL");
    await sync(open);
    await rest();
    await (await actorReady(all)).act("CHECK");
    await sync(open);
    for (const c of open) {
      expect(c.latest!.hand!.boards[0]).toEqual([]);
      expect(bets(c.latest!)).toBe(2);
      expect(c.latest!.cues.map((q) => q.kind)).toEqual(["ACTION"]);
    }
    expect(await rest()).toBe(T.check);
    expect(view().hand!.boards[0]).toHaveLength(3);
    expect(bets(view())).toBe(0);
  });

  it("players who are away are passed one by one, each with its own rest", async () => {
    const { all } = await table([100, 100, 100], { dealToAway: true });
    const a = await actorReady(all);
    const away = all.find((c) => c !== a && c.seat === (a.seat! % 3) + 1)!;
    await away.intent({ type: "SIT_OUT" });
    await a.act("RAISE", 6);
    await sync(open);
    await rest();
    expect(view().hand).toMatchObject({ acted: away.seat, toAct: null });
    expect(await rest()).toBe(T.fold);
    expect(view().turn).not.toBeNull();
  });
});

describe("a player's clock starts only once the cards are dealt", () => {
  it("at the deal and on the flop, turn and river: the animation's time comes on top of the decision time", async () => {
    const { all } = await table([100, 100, 100]);
    const check = (betsBefore: number, what: string) => {
      const playing = cuesMs(view().cues, betsBefore);
      expect(playing, what).toBeGreaterThan(500);
      expect(view().turn!.deadline - srv.time.now(), what).toBe(playing + 30_000);
    };
    check(0, "the deal");
    let board = 0;
    const seen: number[] = [];
    while (view().hand!.status === "BETTING") {
      const a = await actorReady(all);
      await a.act(a.latest!.legal!.canCheck ? "CHECK" : "CALL");
      await sync(open);
      const before = bets(view());
      await rest();
      const n = view().hand!.boards[0]!.length;
      if (n !== board && view().turn) {
        board = n;
        seen.push(n);
        check(before, `${n} board cards`);
      }
    }
    expect(seen).toEqual([3, 4, 5]);
  });

  it("the time bank is untouched by the pauses: it starts after the full decision time and only then is spent", async () => {
    const { all } = await table([100, 100]);
    const a = await actorReady(all);
    const playing = cuesMs(view().cues, 0);
    srv.time.advance(playing + 30_000 - 50);
    await sync(open);
    expect(view().turn).toMatchObject({ seat: a.seat, timeBank: false });
    srv.time.advance(60);
    await sync(open);
    expect(view().turn).toMatchObject({ seat: a.seat, timeBank: true });
    expect(a.latest!.you.timeBankSec).toBe(60);
  });
});

describe("the winner is never named before every card is shown", () => {
  /** Every view every client ever held of this hand: no result, winnings or new stacks before all cards were up. */
  const given = (handNumber: number, runs: number) => {
    for (const c of open) {
      const views = new Map(c.views.map((x) => [x.seq, x.table]));
      let cardsUp = false;
      let results = 0;
      for (const f of c.frames) {
        // Any other message (the live log, chat, the ledger) names no winner either.
        if (f.type !== "SNAPSHOT" && f.type !== "SNAPSHOT_DIFF") {
          if (/ wins \d/.test(JSON.stringify(f))) expect(cardsUp, `${c.name}: the log named the winner before the cards`).toBe(true);
          continue;
        }
        const v = views.get(f.seq)!;
        const h = v.hand;
        if (!h || v.handNumber !== handNumber) continue;
        if (h.result) {
          results += 1;
          expect(cardsUp, `${c.name}: a result came before the cards`).toBe(true);
        } else if (h.status === "RUNOUT" || h.status === "SHOWDOWN") {
          // The chips give nothing away: no stack holds winnings yet.
          expect(h.potTotal + h.seats.reduce((a, s) => a + s.stack, 0)).toBe(200);
        }
        const complete = h.boards.every((b) => b.length === 5) && (runs < 2 || (h.secondRun ?? [[]]).every((b) => b.length === 5));
        cardsUp ||= !h.result && complete && h.seats.filter((s) => !s.folded).every((s) => s.shown || s.mucked);
      }
      expect(results).toBeGreaterThan(0);
    }
  };

  async function allIn(settings: Record<string, unknown>) {
    const ctx = await table([100, 100], { liveLog: true, ...settings });
    for (const action of ["ALL_IN", "CALL"] as const) {
      await (await actorReady(ctx.all)).act(action);
      await sync(open);
      await rest();
    }
    return ctx;
  }

  it("an all-in: each street rests, the river rests, the hands turn up, and only then the result", async () => {
    await allIn({ revealAllIn: false });
    expect(view().hand!.status).toBe("RUNOUT");
    const at: number[] = [];
    for (const n of [3, 4, 5]) {
      at.push(await rest());
      expect(view().hand!.boards[0]).toHaveLength(n);
    }
    expect(at[0]).toBeGreaterThanOrEqual(T.firstStreet);
    expect(at[1]).toBe(T.street);
    expect(at[2]).toBe(T.street);
    // The river: dealt and turned (560 ms), then looked at.
    expect(view().hand!.seats.some((s) => s.shown)).toBe(false);
    expect(await rest()).toBe(560 + T.lastCard);
    expect(view().hand).toMatchObject({ status: "SHOWDOWN", result: null });
    expect(view().hand!.seats.every((s) => s.shown)).toBe(true);
    // Two hands turn up one after the other, then a moment, then the winner.
    expect(await rest()).toBe(300 + T.betweenHands + 300 + T.result);
    expect(view().hand!.result).not.toBeNull();
    given(1, 1);
  });

  it("with the hands shown at the all-in, the result follows the river's rest", async () => {
    await allIn({ revealAllIn: true });
    expect(view().hand!.seats.every((s) => s.shown)).toBe(true);
    for (let i = 0; i < 3; i++) await rest();
    expect(view().hand).toMatchObject({ status: "RUNOUT", result: null });
    expect(await rest()).toBe(560 + T.lastCard);
    expect(view().hand!.result).not.toBeNull();
    // Hands already face up are not turned up a second time.
    expect(view().cues.some((c) => c.kind === "REVEAL")).toBe(false);
    given(1, 1);
  });

  it("run it twice: both boards are complete first", async () => {
    const { all } = await allIn({ runItTwice: true, revealAllIn: false });
    expect(view().hand!.status).toBe("RIT_DECISION");
    for (const c of all) await c.intent({ type: "RIT_VOTE", handNumber: 1, vote: true });
    await sync(open);
    while (!view().hand!.result) await rest();
    expect(view().hand!.result!.runs).toBe(2);
    given(1, 2);
  });

  it("a hand checked down to the river", async () => {
    const { all } = await table([100, 100], { liveLog: true });
    while (view().hand!.status === "BETTING") {
      const a = await actorReady(all);
      await a.act(a.latest!.legal!.canCheck ? "CHECK" : "CALL");
      await sync(open);
      await rest();
    }
    expect(view().hand).toMatchObject({ status: "SHOWDOWN", result: null });
    while (!view().hand!.result) await rest();
    given(1, 1);
  });
});

describe("the host's pace", () => {
  it.each(["RELAXED", "NORMAL", "FAST"] as const)("%s: its own times, from the next hand, the same for everyone", async (pace) => {
    const { host, all } = await table([100, 100]);
    expect(host.latest!.config.pace).toBe("NORMAL");
    if (pace !== "NORMAL") expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { pace } })).toMatchObject({ type: "ACK" });
    // This hand keeps the pace it began with.
    await (await actorReady(all)).act("FOLD");
    await sync(open);
    expect(await rest()).toBe(PACE_TIMES.NORMAL.fold);
    while (view().handNumber === 1) await rest();
    expect(view().config.pace).toBe(pace);
    await (await actorReady(all)).act("FOLD");
    await sync(open);
    expect(await rest()).toBe(PACE_TIMES[pace].fold);
    expect(view().nextHandAt! - srv.time.now()).toBe(PACE_TIMES[pace].nextFold);
    if (pace !== "NORMAL") expect(JSON.stringify(host.frames)).toContain(`set the pace to ${pace.charAt(0)}${pace.slice(1).toLowerCase()}`);
  });

  it("only the host changes it, and only to a pace that exists", async () => {
    const { host, all } = await table([100, 100]);
    expect(await all[1]!.intent({ type: "UPDATE_SETTINGS", settings: { pace: "FAST" } })).toMatchObject({ type: "REJECT", code: "NOT_HOST" });
    const before = host.frames.length;
    host.sendRaw({ type: "UPDATE_SETTINGS", intentId: "bad-pace", settings: { pace: "INSTANT" } });
    await host.until(() => host.frames.slice(before).some((f) => f.type === "ERROR" || f.type === "REJECT"), "refused");
    expect(host.latest!.pendingSettings).toBeNull();
    expect(host.latest!.config.pace).toBe("NORMAL");
  });

  it("new tables turn up every live hand at an all-in unless the host turns it off (owner, 2026-12-20)", async () => {
    const { host, all } = await table([100, 100]);
    expect(host.latest!.config.revealAllIn).toBe(true);
    for (const action of ["ALL_IN", "CALL"] as const) {
      await (await actorReady(all)).act(action);
      await sync(open);
      await rest();
    }
    expect(view().hand!.status).toBe("RUNOUT");
    for (const c of open) expect(c.latest!.hand!.seats.every((s) => s.cards !== null)).toBe(true);
  });
});

describe("between hands", () => {
  it("5 s after the winner is named, 4 s when everyone folded", async () => {
    const { all } = await table([100, 100]);
    await (await actorReady(all)).act("FOLD");
    await sync(open);
    await rest();
    expect(view().hand!.result!.endedBy).toBe("FOLD");
    expect(view().nextHandAt! - srv.time.now()).toBe(T.nextFold);
    srv.time.advance(T.nextFold);
    await allUntil(open, (v) => v.handNumber === 2, "hand 2");
    while (!view().hand!.result) {
      if (view().turn) {
        const a = await actorReady(all);
        await a.act(a.latest!.legal!.canCheck ? "CHECK" : "CALL");
        await sync(open);
      }
      await rest();
    }
    expect(view().nextHandAt! - srv.time.now()).toBe(T.next);
  });

  it("a player who leaves while the table rests is folded when their turn comes, and the game goes on", async () => {
    const { all } = await table([100, 100, 100]);
    const a = await actorReady(all);
    await a.act("CALL");
    await sync(open);
    await a.intent({ type: "LEAVE_SEAT" });
    for (let i = 0; i < 40 && view().handNumber === 1; i++) {
      if (view().turn) {
        const b = await actorReady(all.filter((c) => c !== a));
        await b.act(b.latest!.legal!.canCheck ? "CHECK" : "FOLD");
        await sync(open);
      }
      await rest();
    }
    expect(view().handNumber).toBe(2);
    expect(view().seats[a === all[0] ? 0 : all.indexOf(a)]!.player).toBeNull();
  });
});
