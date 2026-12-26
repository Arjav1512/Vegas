// A table survives a server restart (ADR 0005, RQ-87): tables, invites, seat links, stacks and the ledger come back
// from storage; a hand in progress is voided with every stack as before it; the game returns paused for the host.
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import { MemoryStore, type Batch } from "../src/persist/store";
import { LAZY_IDLE_MS, LAZY_SWEEP_MS } from "../src/registry";
import { actorReady, allUntil, createTable, get, joinTable, post, sit, startServer, sync, TestClient, type TestServer, waitFor, passive } from "./helpers";

const LOAD_AT = Date.UTC(2026, 11, 2, 20, 0, 0);

const servers: TestServer[] = [];
const clients: TestClient[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
  for (const s of servers.splice(0)) await s.close().catch(() => {});
});

/** The server's own seeds for the verifiable shuffle (fairness on): deterministic, so a restart is reproducible. */
function fairSeeds() {
  let n = 0;
  return { seed: () => createHash("sha256").update(`restart fair ${++n}`).digest() };
}

async function boot(store: MemoryStore, restore = false, fairness = false): Promise<TestServer> {
  const srv = await startServer(seededRng(11), {
    store,
    ...(restore ? { restore: await store.loadOpen(Date.UTC(2026, 11, 2, 20, 0, 0)) } : {}),
    ...(fairness ? { deps: { fairness: fairSeeds() } } : {}),
  });
  servers.push(srv);
  return srv;
}

async function connect(srv: TestServer, tableId: string, token: string): Promise<TestClient> {
  const c = await TestClient.connect(srv.port, tableId, token);
  clients.push(c);
  return c;
}

/** Two players seated with 200 and 300; the host starts the game. */
async function game(srv: TestServer) {
  const t = await createTable(srv.base);
  const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
  const host = await connect(srv, t.tableId, t.hostToken);
  const ben = await connect(srv, t.tableId, benToken);
  await sit(host, 1, 200, host);
  await sit(ben, 2, 300, host);
  await host.intent({ type: "START" });
  await allUntil([host, ben], (v) => v.handNumber === 1, "hand 1");
  return { t, benToken, host, ben };
}

async function restart(srv: TestServer, store: MemoryStore, fairness = false): Promise<TestServer> {
  await Promise.all(clients.splice(0).map((c) => c.close()));
  await srv.close();
  servers.splice(servers.indexOf(srv), 1);
  return boot(store, true, fairness);
}

describe("restart recovery", () => {
  it("survives a stored stream with a gap (a row the database refused) without crash-looping, and brings up the other tables", async () => {
    const store = new MemoryStore();
    const srv = await boot(store);
    const { t } = await game(srv);
    const t2 = await createTable(srv.base, { tableName: "Second" });
    await connect(srv, t2.tableId, t2.hostToken);
    await srv.app.registry.settled(t.tableId);
    await srv.app.registry.settled(t2.tableId);
    // Simulate a middle session-stream event the store refused to keep (a seq gap), as could exist in data written
    // before the encoding fix. Recovery must keep the rest of the table and load the healthy table too.
    const mt = store.tables.get(t.tableId)!;
    const sessionKeys = [...mt.events.keys()].filter((k) => k.startsWith(`${t.tableId}:session#`)).sort();
    expect(sessionKeys.length).toBeGreaterThan(2);
    mt.events.delete(sessionKeys[1]!); // drop one non-first session event
    const srv2 = await restart(srv, store);
    expect(srv2.app.registry.table(t.tableId)).toBeDefined();
    expect(srv2.app.registry.table(t2.tableId)).toBeDefined();
  });

  it("voids the hand in progress, restores stacks and the ledger, keeps seat and invite links, and comes back paused", async () => {
    const store = new MemoryStore();
    const srv = await boot(store);
    const { t, benToken, host, ben } = await game(srv);
    // Chips go in during hand 1 (blinds and a call), then the server goes down mid-hand.
    const a = await actorReady([host, ben]);
    await a.act("CALL");
    await sync([host, ben]);
    const before = srv.app.registry.table(t.tableId)!.ledgerSnapshot();

    const srv2 = await restart(srv, store);
    const host2 = await connect(srv2, t.tableId, t.hostToken);
    const ben2 = await connect(srv2, t.tableId, benToken);
    const v = host2.latest!;
    expect(v.hand).toBeNull();
    expect(v.paused).toBe(true);
    expect(v.pauseReason).toBe("RESTART_HAND_CANCELLED"); // not "the host paused it" (QA-07)
    expect(v.seats[0]!.player).toMatchObject({ nickname: "Host", stack: 200 });
    expect(v.seats[1]!.player).toMatchObject({ nickname: "Ben", stack: 300 });
    expect(ben2.latest!.you.seat).toBe(2);
    // The ledger is rebuilt from the stored events: same rows, nets zero, no chips from the voided hand.
    const after = srv2.app.registry.table(t.tableId)!.ledgerSnapshot();
    expect(after.rows.map((r) => [r.nickname, r.buyIn, r.stack, r.net])).toEqual(before.rows.map((r) => [r.nickname, r.buyIn, r.stack, r.net]));
    expect(after.totals.net).toBe(0);
    // The voided hand is recorded in the session stream and stored.
    const session = srv2.log.read(`${t.tableId}:session`);
    expect(session.at(-1)).toMatchObject({ type: "HAND_VOIDED", payload: { handNumber: 1, reason: "SERVER_RESTART" } });
    await srv2.app.registry.settled(t.tableId);
    expect([...store.tables.get(t.tableId)!.events.values()].some((e) => e.type === "HAND_VOIDED")).toBe(true);
    // The invite link still works.
    expect((await get(srv2.base, `/api/invites/${t.inviteToken}`)).status).toBe(200);
    // The host resumes and the next hand is hand 2.
    expect(await host2.intent({ type: "RESUME" })).toMatchObject({ type: "ACK" });
    srv2.time.advance(5_000); // the pause before the next hand
    await allUntil([host2, ben2], (x) => x.handNumber === 2 && x.hand !== null, "hand 2 starts");
  });

  it("keeps a closed hand's result: stacks after the hand, the hand counted in the ledger", async () => {
    const store = new MemoryStore();
    const srv = await boot(store);
    const { t, benToken, host, ben } = await game(srv);
    const a = await actorReady([host, ben]);
    await a.act("FOLD");
    srv.time.advance(5_000); // the pause between hands: hand 1 closes, hand 2 starts
    await allUntil([host, ben], (x) => x.handNumber === 2, "hand 2");
    const closed = srv.app.registry.table(t.tableId)!.ledgerSnapshot();
    expect(closed.hands).toBe(1);

    const srv2 = await restart(srv, store);
    const host2 = await connect(srv2, t.tableId, t.hostToken);
    await connect(srv2, t.tableId, benToken);
    const ledger = srv2.app.registry.table(t.tableId)!.ledgerSnapshot();
    expect(ledger.hands).toBe(1);
    expect(ledger.rows.map((r) => r.stack).sort()).toEqual(closed.rows.map((r) => r.stack).sort());
    expect(host2.latest!.seats.slice(0, 2).map((s) => s.player!.stack).sort()).toEqual(closed.rows.map((r) => r.stack).sort());
    expect(host2.latest!.handNumber).toBe(2); // hand 2 was voided; the next one will be 3
  });

  it("an ended session stays openable after a restart, with its final ledger and settle-up", async () => {
    const store = new MemoryStore();
    const srv = await boot(store);
    const { t, host, ben } = await game(srv);
    expect(await host.intent({ type: "END_SESSION" })).toMatchObject({ type: "ACK" });
    // End session waits for the hand to finish.
    const a = await actorReady([host, ben]);
    await a.act("FOLD");
    srv.time.advance(5_000);
    await host.until(() => host.latest!.ended, "ended");
    const srv2 = await restart(srv, store);
    const host2 = await connect(srv2, t.tableId, t.hostToken);
    expect(host2.latest!.ended).toBe(true);
    expect(host2.latest!.paused).toBe(false);
    const ledger = srv2.app.registry.table(t.tableId)!.ledgerSnapshot();
    expect(ledger.final).toBe(true);
    expect(ledger.settlement).not.toBeNull();
  });
});

describe("chip-moving changes wait for the database", () => {
  it("a rebuy is announced and acknowledged only once stored; in-hand actions are not held back", async () => {
    class GatedStore extends MemoryStore {
      gate: Promise<void> | null = null;
      held = false;
      override async write(tableId: string, b: Batch): Promise<void> {
        if (this.gate && b.events?.some((e) => e.type === "REBUY")) {
          this.held = true;
          await this.gate;
        }
        return super.write(tableId, b);
      }
    }
    const store = new GatedStore();
    const srv = await boot(store);
    const t = await createTable(srv.base);
    const host = await connect(srv, t.tableId, t.hostToken);
    await sit(host, 1, 100, host);
    let open!: () => void;
    store.gate = new Promise<void>((r) => (open = r));
    const reply = host.intent({ type: "REBUY", amount: 50 });
    let acked = false;
    void reply.then(() => (acked = true));
    // The write is held at the gate: the reply must still be waiting (QA-15: a condition, not a 50 ms sleep).
    await waitFor(() => store.held, "the rebuy's write to reach the store");
    expect(acked).toBe(false); // not before it is stored
    expect(host.latest!.seats[0]!.player!.stack).toBe(100);
    open();
    expect(await reply).toMatchObject({ type: "ACK" });
    await host.until(() => host.latest!.seats[0]!.player!.stack === 150, "rebuy shown");
  });

  it("a database that is down does not freeze the table: replies continue after the bounded wait, writes retry", async () => {
    const store = new MemoryStore();
    const srv = await boot(store);
    const t = await createTable(srv.base);
    const host = await connect(srv, t.tableId, t.hostToken);
    store.failNext = 1_000_000; // down
    const timers = srv.time.pending();
    const reply = host.intent({ type: "REQUEST_SEAT", seat: 1, nickname: "Host", stack: 100, away: false });
    // Advance only once the bounded wait's timer is set (it used to sleep 20 ms and hope; QA-15).
    await waitFor(() => srv.time.pending() > timers, "the bounded wait to start");
    srv.time.advance(5_000); // the bounded wait (STORE_WAIT_MS)
    expect(await reply).toMatchObject({ type: "ACK" });
    // Once failing, later chip changes are not held at all.
    const second = await host.intent({ type: "REBUY", amount: 50 });
    if (second.type !== "ACK") store.failNext = 0; // let shutdown drain if the assertion below fails
    expect(second).toMatchObject({ type: "ACK" });
    store.failNext = 0; // back up: the queued writes land, in order
    await srv.app.registry.settled(t.tableId);
    const types = () => [...store.tables.get(t.tableId)!.events.values()].map((e) => e.type);
    await waitFor(() => types().includes("SEAT_TAKEN") && types().includes("REBUY"), "the queued writes to land");
  });
});

describe("snapshots stored by an older server", () => {
  it("a snapshot without queued rebuys (before QA-10) restores, and rebuys during a hand still count one by one", async () => {
    const store = new MemoryStore();
    const srv = await boot(store);
    const { t, benToken } = await game(srv);
    await srv.app.registry.settled(t.tableId);
    const snap = store.tables.get(t.tableId)!.snapshot!;
    for (const p of (snap.state as { participants: Record<string, unknown>[] }).participants) delete p.pendingRebuys;
    const srv2 = await restart(srv, store);
    const host = await connect(srv2, t.tableId, t.hostToken);
    const ben = await connect(srv2, t.tableId, benToken);
    expect(await host.intent({ type: "RESUME" })).toMatchObject({ type: "ACK" });
    srv2.time.advance(10_000);
    await allUntil([host, ben], (v) => v.hand?.status === "BETTING", "a hand");
    expect(await ben.intent({ type: "REBUY", amount: 100 })).toMatchObject({ type: "ACK" });
    expect(await ben.intent({ type: "REBUY", amount: 100 })).toMatchObject({ type: "ACK" });
    while (host.latest!.hand?.status === "BETTING") await passive([host, ben], "fold");
    srv2.time.advance(10_000);
    await host.until(() => host.ledger!.rows.find((r) => r.nickname === "Ben")!.rebuys.count === 2, "two rebuys");
  });
});

describe("ended sessions load on demand, not at restart", () => {
  /** Plays hand 1 to a fold, ends the session, and waits for it to be ended. */
  async function endAfterGame(srv: TestServer, host: TestClient, ben: TestClient) {
    expect(await host.intent({ type: "END_SESSION" })).toMatchObject({ type: "ACK" });
    const a = await actorReady([host, ben]);
    await a.act("FOLD");
    srv.time.advance(5_000);
    await host.until(() => host.latest!.ended, "ended");
  }

  it("is not in memory after a restart, comes back when its results are opened, and shows the same final ledger", async () => {
    const store = new MemoryStore();
    const srv = await boot(store);
    const { t, host, ben } = await game(srv);
    await endAfterGame(srv, host, ben);
    const before = srv.app.registry.table(t.tableId)!.ledgerSnapshot();
    expect(before.final).toBe(true);
    await srv.app.registry.settled(t.tableId);

    const srv2 = await restart(srv, store);
    // Not loaded at restart: it waits until someone opens its results.
    expect(srv2.app.registry.table(t.tableId)).toBeUndefined();
    // Opening the table (a HELLO with the seat token) brings it back.
    const host2 = await connect(srv2, t.tableId, t.hostToken);
    expect(host2.latest!.ended).toBe(true);
    expect(host2.latest!.paused).toBe(false);
    expect(srv2.app.registry.table(t.tableId)).toBeDefined();
    expect(srv2.app.registry.table(t.tableId)!.ledgerSnapshot()).toEqual(before);
  });

  it("serves the shuffle reveal for an ended session that was not loaded at restart", async () => {
    const store = new MemoryStore();
    const srv = await boot(store, false, true);
    const { t, host, ben } = await game(srv);
    const hostAlias = host.latest!.you.alias;
    await endAfterGame(srv, host, ben);
    const before = srv.app.registry.table(t.tableId)!.fairnessReveal(hostAlias);
    expect(before).not.toBeNull();
    expect(before!.hands.length).toBeGreaterThan(0);
    await srv.app.registry.settled(t.tableId);

    const srv2 = await restart(srv, store, true);
    expect(srv2.app.registry.table(t.tableId)).toBeUndefined();
    // The verify page posts the seat token: the ended session loads and the reveal matches what it was.
    const res = await post(srv2.base, `/api/tables/${t.tableId}/fairness`, { guestToken: t.hostToken });
    expect(res.status).toBe(200);
    expect(res.body).toEqual(JSON.parse(JSON.stringify(before)));
    expect(srv2.app.registry.table(t.tableId)).toBeDefined();
  });

  it("outside the results window it is not loaded and its results are gone", async () => {
    const store = new MemoryStore();
    const srv = await boot(store);
    const { t, host, ben } = await game(srv);
    await endAfterGame(srv, host, ben);
    await srv.app.registry.settled(t.tableId);
    await Promise.all(clients.splice(0).map((c) => c.close()));
    await srv.close();
    servers.splice(servers.indexOf(srv), 1);
    // A fresh server, restoring long after the window: nothing to restore, and the table cannot be loaded on demand.
    const srv2 = await startServer(seededRng(11), { store, restore: await store.loadOpen(Date.UTC(2030, 0, 1)) });
    servers.push(srv2);
    expect(srv2.app.registry.table(t.tableId)).toBeUndefined();
    expect(await store.loadTable(t.tableId, Date.UTC(2030, 0, 1))).toBeNull();
  });
});

describe("ended sessions are unloaded to bound memory", () => {
  async function endedGame(srv: TestServer) {
    const { t, host, ben } = await game(srv);
    expect(await host.intent({ type: "END_SESSION" })).toMatchObject({ type: "ACK" });
    const a = await actorReady([host, ben]);
    await a.act("FOLD");
    srv.time.advance(5_000);
    await host.until(() => host.latest!.ended, "ended");
    await srv.app.registry.settled(t.tableId);
    return t;
  }

  it("unloads an ended session after 10 minutes without use, and loads it again correctly", async () => {
    const store = new MemoryStore();
    const srv = await boot(store);
    const t = await endedGame(srv);
    const before = srv.app.registry.table(t.tableId)!.ledgerSnapshot();

    const srv2 = await restart(srv, store);
    expect(srv2.app.registry.table(t.tableId)).toBeUndefined();
    const viewer = await connect(srv2, t.tableId, t.hostToken);
    expect(srv2.app.registry.table(t.tableId)).toBeDefined();
    await viewer.close();
    await waitFor(() => srv2.app.registry.table(t.tableId)?.anyConnected === false, "no viewers");
    // Ten idle minutes (plus a sweep interval): the session is unloaded.
    srv2.time.advance(LAZY_IDLE_MS + LAZY_SWEEP_MS);
    expect(srv2.app.registry.table(t.tableId)).toBeUndefined();
    // It loads again, unchanged.
    const again = await connect(srv2, t.tableId, t.hostToken);
    expect(again.latest!.ended).toBe(true);
    expect(srv2.app.registry.table(t.tableId)!.ledgerSnapshot()).toEqual(before);
  });

  it("keeps at most the cap loaded, unloading the least recently used, and reloads an evicted one", async () => {
    const store = new MemoryStore();
    const srv = await boot(store);
    const made = [await endedGame(srv), await endedGame(srv), await endedGame(srv)];

    await Promise.all(clients.splice(0).map((c) => c.close()));
    await srv.close();
    servers.splice(servers.indexOf(srv), 1);
    const srv2 = await startServer(seededRng(11), { store, restore: await store.loadOpen(LOAD_AT), deps: { maxLazyTables: 2 } });
    servers.push(srv2);
    const reg = srv2.app.registry;

    // Open each in turn (a little apart), closing after: the first becomes the least recently used.
    for (const t of made) {
      const c = await connect(srv2, t.tableId, t.hostToken);
      await c.close();
      await waitFor(() => reg.table(t.tableId)?.anyConnected === false, `no viewers ${t.tableId}`);
      srv2.time.advance(1_000);
    }
    // Loading the third over a cap of two unloaded the least recently used (the first); the other two stay.
    expect(reg.table(made[0]!.tableId)).toBeUndefined();
    expect(reg.table(made[1]!.tableId)).toBeDefined();
    expect(reg.table(made[2]!.tableId)).toBeDefined();
    // The evicted one loads again correctly.
    const back = await connect(srv2, made[0]!.tableId, made[0]!.hostToken);
    expect(back.latest!.ended).toBe(true);
    expect(reg.table(made[0]!.tableId)).toBeDefined();
  });

  it("loads an ended session only once when players open it together, and serves them all", async () => {
    class CountingStore extends MemoryStore {
      loads = 0;
      override async loadTable(id: string, now: number) {
        this.loads += 1;
        return super.loadTable(id, now);
      }
    }
    const store = new CountingStore();
    const srv = await boot(store);
    const { t, benToken, host, ben } = await game(srv);
    expect(await host.intent({ type: "END_SESSION" })).toMatchObject({ type: "ACK" });
    const a = await actorReady([host, ben]);
    await a.act("FOLD");
    srv.time.advance(5_000);
    await host.until(() => host.latest!.ended, "ended");
    await srv.app.registry.settled(t.tableId);

    const srv2 = await restart(srv, store);
    expect(srv2.app.registry.table(t.tableId)).toBeUndefined();
    // Two players open the results at the same moment: the session loads once and both are served.
    const [h, b] = await Promise.all([connect(srv2, t.tableId, t.hostToken), connect(srv2, t.tableId, benToken)]);
    expect(h.latest!.ended).toBe(true);
    expect(b.latest!.ended).toBe(true);
    expect(store.loads).toBe(1);
  });

  it("refuses a new load when the memory budget is full and nothing can be unloaded, then loads once room frees", async () => {
    const store = new MemoryStore();
    const srv = await boot(store, false, true); // fairness on, so the verify endpoint returns a reveal
    const a = await endedGame(srv);
    const b = await endedGame(srv);
    const eventsA = store.tables.get(a.tableId)!.events.size;

    await Promise.all(clients.splice(0).map((c) => c.close()));
    await srv.close();
    servers.splice(servers.indexOf(srv), 1);
    // A budget that holds one of these sessions but not both: a second load has nowhere to go.
    const srv2 = await startServer(seededRng(11), { store, restore: await store.loadOpen(LOAD_AT), deps: { fairness: fairSeeds(), maxLazyEvents: eventsA } });
    servers.push(srv2);

    // Open A and keep the viewer connected, so A fills the budget and cannot be unloaded.
    const viewerA = await connect(srv2, a.tableId, a.hostToken);
    expect(srv2.app.registry.table(a.tableId)).toBeDefined();
    // B's shuffle-verify is refused rather than risk the server's memory; A's viewer is never cut off.
    const refused = await post(srv2.base, `/api/tables/${b.tableId}/fairness`, { guestToken: b.hostToken });
    expect(refused.status).toBe(503);
    expect(refused.body).toMatchObject({ error: { code: "SERVER_FULL" } });
    expect(srv2.app.registry.table(b.tableId)).toBeUndefined();
    expect(srv2.app.registry.table(a.tableId)).toBeDefined();

    // Once A's viewer leaves, room is made on demand and B loads.
    await viewerA.close();
    await waitFor(() => srv2.app.registry.table(a.tableId)?.anyConnected === false, "A idle");
    const ok = await post(srv2.base, `/api/tables/${b.tableId}/fairness`, { guestToken: b.hostToken });
    expect(ok.status).toBe(200);
    expect(srv2.app.registry.table(b.tableId)).toBeDefined();
  });
});
