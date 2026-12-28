// Shuffle phase 2 (docs/verifiable-shuffle.md §7): players' browser seeds. The next hand's server commitment is shown
// first; seated players commit; commits close (2 s before the deal, or at the deal); seeds are revealed, mixed into
// the deck key, never relayed during the session, and checked after it. A seed that never comes delays the deal by
// the window at most and is recorded as missing.
import { createHash } from "node:crypto";
import type { TableView } from "@vegas/protocol";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error: a plain .mjs script without types (deliberately independent of the app's code)
import { checkHand } from "../../../scripts/verify-shuffle.mjs";
import { clientCommit, deckFor, deckKey, revealedHand } from "../src/fairness";
import { MemoryStore } from "../src/persist/store";
import { allUntil, createTable, joinTable, passive, sit, startServer, sync, TestClient, type TestServer } from "./helpers";

const open: TestClient[] = [];
let srv: TestServer;
afterEach(async () => {
  for (const c of open.splice(0)) c.close();
  await srv?.close();
});

function seeds() {
  let n = 0;
  return { seed: () => createHash("sha256").update(`seed ${++n}`).digest() };
}
const seedFor = (who: string, hand: number) => createHash("sha256").update(`${who} ${hand}`).digest();

/**
 * Seed messages get no reply, and sync() waits only for snapshots, so a test could go on (START, the clock, a check
 * that something was refused) before the server had read them. The server handles one socket's messages in order:
 * the PONG to a PING sent after them proves it has.
 */
let pings = 0;
async function received(c: TestClient): Promise<void> {
  const t = ++pings;
  c.sendRaw({ type: "PING", t });
  await c.until(() => c.frames.some((f) => f.type === "PONG" && f.t === t), "the server read the seed message");
}

/** A player's browser: commits to its seed for the open round. Resolves once the server has the message. */
async function commit(c: TestClient, tableId: string, hand: number) {
  const seed = seedFor(c.name, hand);
  c.sendRaw({ type: "SEED_COMMIT", hand, commit: clientCommit(tableId, hand, c.latest!.you.alias, seed).toString("hex") });
  await received(c);
  return seed;
}
async function reveal(c: TestClient, hand: number, seed = seedFor(c.name, hand)) {
  c.sendRaw({ type: "SEED_REVEAL", hand, seed: seed.toString("hex") });
  await received(c);
}

async function table() {
  srv = await startServer(undefined, { deps: { fairness: seeds() } });
  const t = await createTable(srv.base);
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
  const ben = await TestClient.connect(srv.port, t.tableId, benToken);
  open.push(host, ben);
  await sit(host, 1, 100, host);
  await sit(ben, 2, 100, host);
  return { t, host, ben, benToken };
}

async function foldOut(host: TestClient, ben: TestClient) {
  while (host.latest!.hand?.status === "BETTING") await passive([host, ben], "fold");
}

async function endSession(host: TestClient, ben: TestClient) {
  while (host.latest!.hand?.status === "BETTING") await passive([host, ben], "fold");
  await host.intent({ type: "END_SESSION" });
  await srv.time.advance(10_000);
  await allUntil([host, ben], (v) => v.ended, "ended");
  expect(await ben.intent({ type: "FAIRNESS_REVEAL" })).toMatchObject({ type: "ACK" });
  const msg = ben.frames.find((f) => f.type === "FAIRNESS_REVEAL");
  return (msg as Extract<typeof msg, { type: "FAIRNESS_REVEAL" }>)!.reveal;
}

describe("players' seeds (shuffle phase 2)", () => {
  it("both seeds mixed in: committed before the close, revealed after, never relayed, verified after the session", async () => {
    const { t, host, ben } = await table();
    // The round for hand 1 is open before anything: the server's commitment, commits not yet closed.
    expect(ben.latest!.fairnessNext).toMatchObject({ hand: 1, reveal: false, commits: [] });
    const serverCommit1 = ben.latest!.fairnessNext!.serverCommit;
    const hostSeed = await commit(host, t.tableId, 1);
    const benSeed = await commit(ben, t.tableId, 1);
    await sync([host, ben]);

    // START closes the commits and waits for the seeds: none is dealt yet.
    expect(await host.intent({ type: "START" })).toMatchObject({ type: "ACK" });
    await allUntil([host, ben], (v: TableView) => v.fairnessNext?.reveal === true, "commits closed");
    expect(ben.latest!.fairnessNext!.commits.map((c) => c.seat)).toEqual([1, 2]);
    expect(ben.latest!.hand).toBeNull();
    await reveal(host, 1);
    await reveal(ben, 1);
    // The last seed in: the deal goes ahead at once, without waiting out the window.
    await allUntil([host, ben], (v) => v.handNumber === 1 && v.hand !== null, "hand 1");

    const fair = ben.latest!.fairness!;
    expect(fair.serverCommit).toBe(serverCommit1);
    expect(fair.clientCommits!.map((c) => c.seat)).toEqual([1, 2]);
    // During hand 1 the round for hand 2 is already open.
    expect(ben.latest!.fairnessNext).toMatchObject({ hand: 2, reveal: false });
    // No seed (server's or players') reached any client during the session.
    const seen = JSON.stringify([...host.frames, ...ben.frames]);
    for (const s of [createHash("sha256").update("seed 1").digest(), hostSeed, benSeed]) expect(seen).not.toContain(s.toString("hex"));

    const r = await endSession(host, ben);
    const h1 = r.hands[0]!;
    expect(h1.clientSeeds.map((c) => c.seat)).toEqual([1, 2]);
    expect(h1.missing).toEqual([]);
    expect(h1.clientSeeds.find((c) => c.seat === 2)!.seed).toBe(benSeed.toString("hex"));
    // The deck isn't the server seed's alone, and the standalone verifier accepts it, seeds checked against commits.
    expect(deckFor(deckKey(t.tableId, 1, Buffer.from(h1.serverSeed, "hex"))).join("")).not.toBe(deckFor(deckKey(t.tableId, 1, Buffer.from(h1.serverSeed, "hex"), h1.clientSeeds.map((c) => ({ ...c, seed: Buffer.from(c.seed, "hex") })))).join(""));
    expect(checkHand(r.tableId, h1, { hand: 1, serverCommit: fair.serverCommit }).result).toBe("deck matches");
  });

  it("a seat that committed but never reveals: the deal waits the window at most, then goes on, seed missing", async () => {
    const { t, host, ben } = await table();
    await commit(host, t.tableId, 1);
    await commit(ben, t.tableId, 1);
    await sync([host, ben]);
    await host.intent({ type: "START" });
    await allUntil([host, ben], (v: TableView) => v.fairnessNext?.reveal === true, "commits closed");
    await reveal(host, 1);
    await sync([host, ben]);
    await srv.time.advance(1_999);
    await sync([host, ben]);
    expect(host.latest!.hand).toBeNull();
    await srv.time.advance(1);
    await allUntil([host, ben], (v) => v.handNumber === 1 && v.hand !== null, "hand 1 after the window");
    // A late seed changes nothing: the hand is dealt.
    await reveal(ben, 1);
    const r = await endSession(host, ben);
    expect(r.hands[0]!.clientSeeds.map((c) => c.seat)).toEqual([1]);
    expect(r.hands[0]!.missing).toEqual([2]);
    expect(checkHand(r.tableId, r.hands[0]!, { hand: 1, serverCommit: r.hands[0]!.serverCommit }).result).toBe("deck matches (seed missing: seat 2)");
  });

  it("between hands commits close 2 s before the deal, so it doesn't wait; a player who reconnects still reveals", async () => {
    const { t, host, ben, benToken } = await table();
    await host.intent({ type: "START" }); // nobody committed for hand 1: dealt at once, server seed only
    await allUntil([host, ben], (v) => v.handNumber === 1 && v.hand !== null, "hand 1");
    await commit(host, t.tableId, 2);
    const benSeed = await commit(ben, t.tableId, 2);
    await sync([host, ben]);
    while (host.latest!.hand?.status === "BETTING") await passive([host, ben], "fold");
    await allUntil([host, ben], (v) => v.nextHandAt !== null, "countdown");
    // Ben drops after committing; his browser kept the seed.
    ben.close();
    const at = host.latest!.nextHandAt!;
    await srv.time.advance(at - 2_000 - srv.time.now());
    await allUntil([host], (v: TableView) => v.fairnessNext?.hand === 2 && v.fairnessNext.reveal, "commits closed in the countdown");
    await reveal(host, 2);
    // Back before the deal: he sees the round closed and sends his seed.
    const back = await TestClient.connect(srv.port, t.tableId, benToken);
    back.name = "Ben";
    open.push(back);
    expect(back.latest!.fairnessNext).toMatchObject({ hand: 2, reveal: true });
    await reveal(back, 2, benSeed);
    await sync([host, back]);
    await srv.time.advance(at - srv.time.now());
    // Dealt on time: no wait at the deal.
    await allUntil([host, back], (v) => v.handNumber === 2 && v.hand !== null, "hand 2 on time");
    expect(srv.time.now()).toBe(at);
    const r = await endSession(host, back);
    expect(r.hands[0]!.clientSeeds).toEqual([]); // hand 1: server seed only
    expect(r.hands[1]!.clientSeeds.map((c) => c.seat)).toEqual([1, 2]);
    expect(r.hands[1]!.missing).toEqual([]);
  });

  it("refused quietly: a spectator's commit, a second commit, a commit after the close, a seed that doesn't match", async () => {
    const { t, host, ben } = await table();
    const wes = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Wes"));
    open.push(wes);
    await commit(wes, t.tableId, 1); // not seated
    await commit(host, t.tableId, 1);
    // A second, different commit from the host doesn't replace the first.
    host.sendRaw({ type: "SEED_COMMIT", hand: 1, commit: "ab".repeat(32) });
    await received(host);
    await sync([host, ben]);
    await host.intent({ type: "START" });
    await allUntil([host, ben], (v: TableView) => v.fairnessNext?.reveal === true, "closed");
    await commit(ben, t.tableId, 1); // after the close
    expect(host.latest!.fairnessNext!.commits.map((c) => c.seat)).toEqual([1]);
    await reveal(host, 1, seedFor("someone else", 1)); // doesn't match the commit
    await sync([host, ben]);
    await srv.time.advance(2_000);
    await allUntil([host, ben], (v) => v.hand !== null, "hand 1");
    const r = await endSession(host, ben);
    expect(r.hands[0]!.clientCommits!.map((c) => c.seat)).toEqual([1]);
    expect(r.hands[0]!.clientSeeds).toEqual([]);
    expect(r.hands[0]!.missing).toEqual([1]);
  });

  it("a server restart opens the next hand's round again with a new commitment, which every browser sees (A7)", async () => {
    const store = new MemoryStore();
    srv = await startServer(undefined, { store, deps: { fairness: seeds() } });
    const t = await createTable(srv.base);
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    await sit(host, 1, 100, host);
    await sit(ben, 2, 100, host);
    await host.intent({ type: "START" });
    await allUntil([host, ben], (v) => v.handNumber === 1 && v.hand !== null, "hand 1");
    await commit(ben, t.tableId, 2);
    await sync([host, ben]);
    const before = ben.latest!.fairnessNext!;
    expect(before.hand).toBe(2);
    host.close();
    ben.close();
    await srv.close();

    let n = 100;
    srv = await startServer(undefined, { store, restore: await store.loadOpen(Date.UTC(2026, 11, 2, 20, 0, 0)), deps: { fairness: { seed: () => createHash("sha256").update(`seed ${++n}`).digest() } } });
    const back = await TestClient.connect(srv.port, t.tableId, benToken);
    open.push(back);
    // The same hand, another commitment, and no commits: the browser keeps both openings and says "restarted".
    expect(back.latest!.fairnessNext).toMatchObject({ hand: 2, reveal: false, commits: [] });
    expect(back.latest!.fairnessNext!.serverCommit).not.toBe(before.serverCommit);
  });

  it("a session claims to be verifiable only if every one of its hands is (turning FAIRNESS on or off later)", async () => {
    const at = Date.UTC(2026, 11, 2, 20, 0, 0);
    /** A session played with FAIRNESS `first`, the server restarted with it `then`, and one more hand. */
    const session = async (first: boolean, then: boolean) => {
      const store = new MemoryStore();
      const on = (yes: boolean) => (yes ? { deps: { fairness: seeds() } } : {});
      srv = await startServer(undefined, { store, ...on(first) });
      const t = await createTable(srv.base);
      const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
      let host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
      let ben = await TestClient.connect(srv.port, t.tableId, benToken);
      await sit(host, 1, 100, host);
      await sit(ben, 2, 100, host);
      const fresh = host.latest!.shuffleVerifiable;
      await host.intent({ type: "START" });
      await allUntil([host, ben], (v) => v.handNumber === 1 && v.hand !== null, "hand 1");
      await foldOut(host, ben);
      await srv.app.registry.settled(t.tableId);
      host.close();
      ben.close();
      await srv.close();
      srv = await startServer(undefined, { store, restore: await store.loadOpen(at), ...on(then) });
      host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
      ben = await TestClient.connect(srv.port, t.tableId, benToken);
      const restored = host.latest!.shuffleVerifiable;
      await host.intent({ type: "RESUME" });
      await srv.time.advance(10_000);
      await allUntil([host, ben], (v) => v.handNumber === 2 && v.hand !== null, "hand 2");
      await foldOut(host, ben);
      await host.intent({ type: "END_SESSION" });
      await srv.time.advance(10_000);
      await allUntil([host, ben], (v) => v.ended, "ended");
      const ended = host.latest!.shuffleVerifiable;
      host.close();
      ben.close();
      await srv.close();
      return { fresh, restored, ended };
    };
    // Turned on during the session: hand 1 can't be checked, so the results don't say every deck was locked.
    expect(await session(false, true)).toEqual({ fresh: undefined, restored: undefined, ended: undefined });
    // On throughout, also across a restart.
    expect(await session(true, true)).toEqual({ fresh: true, restored: true, ended: true });
    // Turned off during the session: the later hands can't be checked.
    expect(await session(true, false)).toEqual({ fresh: true, restored: undefined, ended: undefined });
  });

  it("a hand recorded before phase 2 (no player fields) reads as server seed only", () => {
    // Fixture: the two payloads exactly as phase 1 stored them (PR #38).
    const committed = { fairnessVersion: 1, hand: 3, serverCommit: "aa".repeat(32), deckCommit: "bb".repeat(32), dealt: [{ seat: 1, alias: "sp_a" }, { seat: 4, alias: "sp_b" }] };
    const seed = { hand: 3, serverSeed: "cc".repeat(32) };
    expect(revealedHand(3, committed, seed)).toEqual({ hand: 3, serverSeed: "cc".repeat(32), serverCommit: "aa".repeat(32), deckCommit: "bb".repeat(32), clientSeeds: [], clientCommits: [], missing: [] });
  });
});
