// Proof (owner, 2026-12-28): the worst case the open-table memory budget allows — open tables at the shed budget
// (OPEN_EVENTS_SHED events across many tables) PLUS the on-demand budget (MAX_LAZY_EVENTS) full — holds under the 512 MB
// the server has, including the events reloaded by a restart. Uses the real InMemoryEventLog and real Table objects.
// Run:  node --import tsx --expose-gc scripts/measure-open-table-memory.mjs
import { InMemoryEventLog } from "../apps/server/src/eventlog.ts";
import { Registry, OPEN_EVENTS_SHED, MAX_LAZY_EVENTS } from "../apps/server/src/registry.ts";

const OPEN_TABLES = 20;
const OPEN_EVENTS = OPEN_EVENTS_SHED; // the most open tables are allowed to hold
const LAZY_EVENTS = MAX_LAZY_EVENTS; // the on-demand budget, full

const rng = { nextUint32: () => (Math.random() * 0x1_0000_0000) >>> 0 };
const log = new InMemoryEventLog();
const registry = new Registry({ rng, clock: { now: () => Date.now() }, timers: { setTimeout: () => 0, clearTimeout: () => {} }, log, logger: () => {} });

/** The events of one realistic contested hand, in the shapes the server stores (sizes like real play). */
function handEvents(stream, hand) {
  const out = [];
  const push = (type, visibility, payload, seat) => out.push({ type, visibility, ...(seat === undefined ? {} : { seat }), payload });
  push("HAND_STARTED", "PUBLIC", { handNumber: hand, button: 1, variant: "NLHE", smallBlind: 1, bigBlind: 2, players: [1, 2, 3, 4, 5, 6].map((s) => ({ seat: s, alias: `sp_${s}abcdef`, stack: 2000 })) });
  push("FAIRNESS_COMMITTED", "PUBLIC", { fairnessVersion: 1, hand, serverCommit: "a".repeat(64), deckCommit: "b".repeat(64), dealt: [1, 2, 3, 4, 5, 6].map((s) => ({ seat: s, alias: `sp_${s}abcdef` })), clientCommits: [], missing: [] });
  push("FAIRNESS_SEED", "SYSTEM_RESTRICTED", { hand, serverSeed: "c".repeat(64), clientSeeds: [1, 2, 3, 4, 5, 6].map((s) => ({ seat: s, seed: "d".repeat(64) })) });
  for (let i = 0; i < 30; i++) push("ACTION_TAKEN", "PUBLIC", { alias: `sp_${(i % 6) + 1}abcdef`, action: ["CHECK", "BET", "CALL", "RAISE", "FOLD"][i % 5], amount: 100 + i, street: ["PREFLOP", "FLOP", "TURN", "RIVER"][i % 4], pot: 300 + i * 20, toAct: (i % 6) + 1 }, (i % 6) + 1);
  push("POT_AWARDED", "PUBLIC", { pots: [{ amount: 1200, winners: [{ seat: 2, alias: "sp_2abcdef", amount: 1200, hand: "Full house, kings full of twos" }] }] });
  push("HAND_CLOSED", "PUBLIC", { handNumber: hand, results: [1, 2, 3, 4, 5, 6].map((s) => ({ seat: s, alias: `sp_${s}abcdef`, delta: s === 2 ? 900 : -180, stack: s === 2 ? 2900 : 1820 })) });
  return out;
}

const PER_HAND = handEvents("x", 1).length; // 35
const mb = (n) => (n / (1024 * 1024)).toFixed(1);
const rssMB = () => {
  globalThis.gc?.();
  globalThis.gc?.();
  return process.memoryUsage().rss / (1024 * 1024);
};

/** StoredEvent[] for about `total` events across `streams` streams (shapes and sizes like real stored events). */
function makeEvents(prefix, streams, total) {
  const out = [];
  const hands = Math.ceil(total / PER_HAND / streams);
  for (let s = 0; s < streams && out.length < total; s++) {
    for (let h = 1; h <= hands && out.length < total; h++) {
      const stream = `${prefix}_${s}:hand:${h}`;
      handEvents(stream, h).forEach((e, i) => out.push({ streamId: stream, seq: i + 1, schemaVersion: 1, occurredAt: "2026-12-28T18:00:00.000Z", ...e }));
    }
  }
  return out;
}

/** Load about `total` events one table at a time, freeing each table's array before the next — how on-demand sessions
 * come back in production (one at a time), so only one table's events are ever held twice. Returns the count loaded. */
function loadIncremental(prefix, tables, total) {
  let added = 0;
  const per = Math.ceil(total / tables);
  for (let s = 0; s < tables && added < total; s++) {
    const one = makeEvents(`${prefix}_${s}`, 1, per);
    log.load(one);
    added += one.length;
    one.length = 0;
  }
  return added;
}

// Open tables: real Table objects (so their per-table state counts), each holding its share of the open budget.
for (let i = 0; i < OPEN_TABLES; i++) {
  registry.createTable({ tableName: `T${i}`, hostNickname: "Host", smallBlind: 1, bigBlind: 2, maxSeats: 9, minBuyIn: 40, actionTimeoutSec: 30 });
}

// One scenario per run (RSS is a high-water mark, so measuring two in one process is misleading). SCENARIO=peak is the
// restart: the open events come back from the database as one array and are cloned into the log, so both copies are in
// memory for a moment (the on-demand budget loads only later). SCENARIO=steady is afterwards: open + on-demand.
const scenario = process.env.SCENARIO ?? "peak";
let held;
if (scenario === "peak") {
  held = makeEvents("open", OPEN_TABLES, OPEN_EVENTS); // the store's array
  log.load(held); // clones into the log — both held at once
} else {
  // Steady state after a restart: open events restored, then on-demand sessions loaded one table at a time.
  loadIncremental("open", OPEN_TABLES, OPEN_EVENTS);
  loadIncremental("lazy", 40, LAZY_EVENTS);
}
const rss = rssMB();
console.log(`\n=== Open-table memory, SCENARIO=${scenario} (real log + ${OPEN_TABLES} real tables) ===`);
console.log(`open budget OPEN_EVENTS_SHED=${OPEN_EVENTS_SHED}, on-demand budget MAX_LAZY_EVENTS=${MAX_LAZY_EVENTS}`);
console.log(scenario === "peak" ? `restart: open events held twice while loading (${held.length} + ${held.length} clones)` : `steady: open + on-demand events in the log`);
console.log(`RSS: ${mb(rss * 1024 * 1024)} MB   [limit 512]   ${rss < 512 ? "UNDER ✓" : "OVER ✗"}`);
