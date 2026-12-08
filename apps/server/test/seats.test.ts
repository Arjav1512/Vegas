// Seat requests with host approval, shuffle seats, pause/resume, end session, own-hand label.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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

describe("seat requests (host approval)", () => {
  it("a request waits for the host, who sees it with the requested stack; the player can cancel", async () => {
    const { host, others } = await table(["Ben"]);
    const [ben] = others as [TestClient];
    expect(ben.latest!.you.nickname).toBe(""); // no nickname until a seat is requested
    expect(await sit(ben, 3, 150, host, { approve: false })).toMatchObject({ type: "ACK" });
    await ben.until(() => ben.latest!.you.request?.seat === 3, "pending");
    expect(ben.latest!.you.seat).toBeNull();
    await host.until(() => host.latest!.requests.length === 1, "host sees request");
    expect(host.latest!.requests[0]).toMatchObject({ nickname: "Ben", seat: 3, stack: 150, away: false });
    expect(ben.latest!.requests).toEqual([]); // only the host gets requests
    expect(await ben.intent({ type: "REQUEST_SEAT", seat: 4, nickname: "Ben", stack: 150, away: false })).toMatchObject({ type: "REJECT", code: "REQUEST_PENDING" });
    expect(await ben.intent({ type: "CANCEL_SEAT_REQUEST" })).toMatchObject({ type: "ACK" });
    await host.until(() => host.latest!.requests.length === 0, "request gone");
  });

  it("the host can change the stack, or reject (the player is told)", async () => {
    const { host, others } = await table(["Ben", "Cat"]);
    const [ben, cat] = others as [TestClient, TestClient];
    await sit(ben, 3, 150, host, { approve: false });
    await sit(cat, 5, 150, host, { approve: false });
    await host.until(() => host.latest!.requests.length === 2, "two requests");
    const benAlias = host.latest!.requests.find((r) => r.nickname === "Ben")!.alias;
    const catAlias = host.latest!.requests.find((r) => r.nickname === "Cat")!.alias;
    expect(await host.intent({ type: "ANSWER_SEAT_REQUEST", alias: benAlias, accept: true, stack: 39 })).toMatchObject({ type: "REJECT", code: "BUY_IN_TOO_SMALL" });
    expect(await host.intent({ type: "ANSWER_SEAT_REQUEST", alias: benAlias, accept: true, stack: 250 })).toMatchObject({ type: "ACK" });
    await ben.until(() => ben.latest!.you.seat === 3, "Ben seated");
    expect(ben.latest!.seats[2]!.player).toMatchObject({ nickname: "Ben", stack: 250 });
    expect(await host.intent({ type: "ANSWER_SEAT_REQUEST", alias: catAlias, accept: false })).toMatchObject({ type: "ACK" });
    await cat.until(() => cat.frames.some((f) => f.type === "NOTICE" && f.text.includes("declined")), "rejection notice");
    // The notice goes out before the snapshot that clears the request; with compression the client unpacks the
    // (larger) snapshot a moment later, so wait for it rather than expecting it with the notice.
    await cat.until(() => cat.latest!.you.request === null, "request cleared");
    expect(await ben.intent({ type: "ANSWER_SEAT_REQUEST", alias: catAlias, accept: true })).toMatchObject({ type: "REJECT", code: "NOT_HOST" });
  });

  it('"don\'t ask again" turns on auto-approve, which seats waiting and later requests at once', async () => {
    const { host, others } = await table(["Ben", "Cat", "Dee"]);
    const [ben, cat, dee] = others as [TestClient, TestClient, TestClient];
    await sit(ben, 2, 100, host, { approve: false });
    await sit(cat, 3, 100, host, { approve: false });
    await host.until(() => host.latest!.requests.length === 2, "two waiting");
    const benAlias = host.latest!.requests.find((r) => r.nickname === "Ben")!.alias;
    await host.intent({ type: "ANSWER_SEAT_REQUEST", alias: benAlias, accept: true, autoApprove: true });
    await cat.until(() => cat.latest!.you.seat === 3, "Cat auto-seated");
    expect(host.latest!.config.autoApprove).toBe(true);
    expect(await sit(dee, 4, 100, host, { approve: false })).toMatchObject({ type: "ACK" });
    await dee.until(() => dee.latest!.you.seat === 4, "Dee seated without asking");
  });

  it("sitting with away set seats the player as sitting out", async () => {
    const { host, others } = await table(["Ben"]);
    await sit(others[0]!, 2, 100, host, { away: true });
    await host.until(() => host.latest!.seats[1]!.player?.status === "SITTING_OUT", "away");
  });
});

describe("before the game starts", () => {
  it("the host can shuffle seats, which keeps everyone seated in the same set of seats", async () => {
    const { host, others } = await table(["Ben", "Cat"]);
    await sit(host, 1, 100, host);
    await sit(others[0]!, 4, 100, host);
    await sit(others[1]!, 6, 100, host);
    await host.until(() => host.latest!.canShuffle, "can shuffle");
    expect(others[0]!.latest!.canShuffle).toBe(false);
    expect(await others[0]!.intent({ type: "SHUFFLE_SEATS" })).toMatchObject({ type: "REJECT", code: "NOT_HOST" });
    for (let i = 0; i < 5; i++) expect(await host.intent({ type: "SHUFFLE_SEATS" })).toMatchObject({ type: "ACK" });
    await sync([host, ...others]);
    const occupied = host.latest!.seats.filter((s) => s.player).map((s) => s.seat);
    expect(occupied).toEqual([1, 4, 6]);
    expect(new Set(host.latest!.seats.filter((s) => s.player).map((s) => s.player!.nickname))).toEqual(new Set(["Host", "Ben", "Cat"]));
    for (const c of [host, ...others]) expect(host.latest!.seats[c.latest!.you.seat! - 1]!.player!.alias).toBe(c.latest!.you.alias);
    await host.intent({ type: "START" });
    await allUntil([host, ...others], (v) => v.handNumber === 1, "started");
    expect(await host.intent({ type: "SHUFFLE_SEATS" })).toMatchObject({ type: "REJECT", code: "GAME_STARTED" });
  });
});

describe("pause, resume and end session", () => {
  async function running() {
    const { t, host, others } = await table(["Ben"]);
    await sit(host, 1, 200, host);
    await sit(others[0]!, 2, 200, host);
    await host.intent({ type: "START" });
    const all = [host, ...others];
    await allUntil(all, (v) => v.handNumber === 1 && v.turn !== null, "hand 1");
    return { t, host, ben: others[0]!, all };
  }

  it("pausing with no hand running takes effect at once, and a tab that connects later gets the same pausedAt", async () => {
    const { t, host, others } = await table(["Ben"]);
    await sit(host, 1, 200, host);
    await sit(others[0]!, 2, 200, host);
    expect(await host.intent({ type: "PAUSE" })).toMatchObject({ type: "ACK" });
    const at = srv.time.now();
    await host.until(() => host.latest!.paused, "paused");
    expect(host.latest!.pausedAt).toBe(at);
    srv.time.advance(134_000);
    const again = await TestClient.connect(srv.port, t.tableId, t.hostToken); // the host's second tab, or a reload
    open.push(again);
    await again.until(() => again.latest !== null, "snapshot");
    expect(again.latest!.pausedAt).toBe(at);
  });

  it("pausing during a hand takes effect when it ends; resume deals again", async () => {
    const { host, ben, all } = await running();
    expect(await ben.intent({ type: "PAUSE" })).toMatchObject({ type: "REJECT", code: "NOT_HOST" });
    expect(await host.intent({ type: "PAUSE" })).toMatchObject({ type: "ACK" });
    await sync(all);
    expect(host.latest!.pausePending).toBe(true);
    expect(host.latest!.pausedAt).toBeNull(); // not paused yet
    await passive(all, "fold");
    const foldedAt = srv.time.now();
    srv.time.advance(20_000);
    await allUntil(all, (v) => v.paused, "paused");
    expect(host.latest!.handNumber).toBe(1);
    // pausedAt: when the pause took effect (the end of the hand), the same for every player.
    const pausedAt = host.latest!.pausedAt!;
    expect(pausedAt).toBeGreaterThan(foldedAt);
    expect(pausedAt).toBeLessThanOrEqual(srv.time.now());
    expect(ben.latest!.pausedAt).toBe(pausedAt);
    srv.time.advance(60_000);
    await sync(all);
    expect(host.latest!.handNumber).toBe(1); // nothing dealt while paused
    expect(host.latest!.pausedAt).toBe(pausedAt); // it does not move while paused
    expect(await host.intent({ type: "RESUME" })).toMatchObject({ type: "ACK" });
    await sync(all);
    expect(host.latest!.pausedAt).toBeNull();
    srv.time.advance(6_000);
    await allUntil(all, (v) => v.handNumber === 2 && !v.paused, "hand 2 after resume");
  });

  it("ending the session finishes the hand, then deals no more", async () => {
    const { host, all } = await running();
    expect(await host.intent({ type: "END_SESSION" })).toMatchObject({ type: "ACK" });
    expect(host.latest!.ended).toBe(false);
    await passive(all, "fold");
    srv.time.advance(20_000);
    await allUntil(all, (v) => v.ended, "ended");
    srv.time.advance(60_000);
    await sync(all);
    expect(host.latest!.handNumber).toBe(1);
    expect(await host.intent({ type: "START" })).toMatchObject({ type: "REJECT", code: "SESSION_ENDED" });
  });
});

describe("own hand strength (amended INV-8)", () => {
  it("each player sees only their own made-hand label; never anyone else's", async () => {
    const { host, others } = await table(["Ben"]);
    await sit(host, 1, 200, host);
    await sit(others[0]!, 2, 200, host);
    await host.intent({ type: "START" });
    const all = [host, ...others];
    await allUntil(all, (v) => v.handNumber === 1, "hand 1");
    // Get to the flop, where every hand has a made-hand name.
    const a = await actorReady(all);
    await a.act("CALL");
    await sync(all);
    const b = await actorReady(all);
    await b.act("CHECK");
    await allUntil(all, (v) => v.hand?.street === "FLOP", "flop");
    for (const c of all) {
      expect(c.latest!.you.handLabel).toMatch(/^(High card|Pair|Two pair|Three|Straight|Flush|Full|Four|Royal)/);
      const json = JSON.stringify(c.latest);
      const other = all.find((x) => x !== c)!.latest!.you.handLabel!;
      if (other !== c.latest!.you.handLabel) expect(json).not.toContain(other);
    }
  });

  it("sends your best five per board, made only of your own cards and the board; none before the flop", async () => {
    const { host, others } = await table(["Ben"]);
    await sit(host, 1, 200, host);
    await sit(others[0]!, 2, 200, host);
    await host.intent({ type: "START" });
    const all = [host, ...others];
    await allUntil(all, (v) => v.handNumber === 1, "hand 1");
    for (const c of all) expect(c.latest!.you.handBest ?? null).toBeNull();
    const a = await actorReady(all);
    await a.act("CALL");
    await sync(all);
    const b = await actorReady(all);
    await b.act("CHECK");
    await allUntil(all, (v) => v.hand?.street === "FLOP", "flop");
    for (const c of all) {
      const v = c.latest!;
      const mine = v.hand!.seats.find((s) => s.seat === v.you.seat)!.cards!;
      const best = v.you.handBest!;
      expect(best).toHaveLength(1);
      expect(best[0]).toHaveLength(5);
      // Only your own hole cards and the public board: never a card of anyone else's.
      for (const card of best[0]!) expect([...mine, ...v.hand!.boards[0]!]).toContain(card);
    }
  });

  it("is off when the host turns the setting off", async () => {
    const { host, others } = await table(["Ben"]);
    const tableObj = [...(srv.app.registry as unknown as { tables: Map<string, { settings: { showHandStrength: boolean } }> }).tables.values()][0]!;
    tableObj.settings.showHandStrength = false;
    await sit(host, 1, 200, host);
    await sit(others[0]!, 2, 200, host);
    await host.intent({ type: "START" });
    await allUntil([host, ...others], (v) => v.handNumber === 1, "hand 1");
    expect(host.latest!.config.showHandStrength).toBe(false);
    expect(host.latest!.you.handLabel).toBeNull();
    expect(host.latest!.you.handBest ?? null).toBeNull();
  });
});
