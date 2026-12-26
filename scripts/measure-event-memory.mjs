// One-off measurement (owner, 2026-12-26): how much heap one stored event uses once loaded into the in-memory event
// log, so the on-demand-session memory budget can be set in events. Run: node --expose-gc scripts/measure-event-memory.mjs
// It mirrors how InMemoryEventLog holds events — a Map of per-stream arrays of frozen objects with cloned payloads —
// over a realistic mix of a poker hand's events (actions dominate; one fairness seed per hand carries the hex seeds).
const HANDS = 20_000;
const streams = new Map();
const lasts = new Map();

/** The events of one hand, in the shapes the server stores (payload sizes representative of real play). */
function handEvents(tableId, hand) {
  const stream = `${tableId}:hand:${hand}`;
  const out = [];
  let seq = 0;
  const push = (type, visibility, payload, seat) => out.push({ streamId: stream, seq: ++seq, type, visibility, ...(seat === undefined ? {} : { seat }), schemaVersion: 1, payload, occurredAt: "2026-12-26T18:00:00.000Z" });
  push("HAND_STARTED", "PUBLIC", { handNumber: hand, button: 1, variant: "NLHE", smallBlind: 1, bigBlind: 2, players: [1, 2, 3, 4, 5, 6].map((s) => ({ seat: s, alias: `sp_${s}abcdef`, stack: 2000 })) });
  push("FAIRNESS_COMMITTED", "PUBLIC", { fairnessVersion: 1, hand, serverCommit: "a".repeat(64), deckCommit: "b".repeat(64), dealt: [1, 2, 3, 4, 5, 6].map((s) => ({ seat: s, alias: `sp_${s}abcdef` })), clientCommits: [], missing: [] });
  push("FAIRNESS_SEED", "SYSTEM_RESTRICTED", { hand, serverSeed: "c".repeat(64), clientSeeds: [1, 2, 3, 4, 5, 6].map((s) => ({ seat: s, seed: "d".repeat(64) })) });
  // ~30 betting actions across four streets for a contested hand.
  for (let i = 0; i < 30; i++) push("ACTION_TAKEN", "PUBLIC", { alias: `sp_${(i % 6) + 1}abcdef`, action: ["CHECK", "BET", "CALL", "RAISE", "FOLD"][i % 5], amount: 100 + i, street: ["PREFLOP", "FLOP", "TURN", "RIVER"][i % 4], pot: 300 + i * 20, toAct: (i % 6) + 1 }, (i % 6) + 1);
  push("POT_AWARDED", "PUBLIC", { pots: [{ amount: 1200, winners: [{ seat: 2, alias: "sp_2abcdef", amount: 1200, hand: "Full house, kings full of twos" }] }] });
  push("HAND_CLOSED", "PUBLIC", { handNumber: hand, results: [1, 2, 3, 4, 5, 6].map((s) => ({ seat: s, alias: `sp_${s}abcdef`, delta: s === 2 ? 900 : -180, stack: s === 2 ? 2900 : 1820 })) });
  return out;
}

/** Exactly what InMemoryEventLog.load keeps per event. */
function load(events) {
  for (const e of events) {
    streams.set(e.streamId, [...(streams.get(e.streamId) ?? []), Object.freeze({ ...e, payload: structuredClone(e.payload) })]);
    lasts.set(e.streamId, e.seq);
  }
}

if (!global.gc) {
  console.error("run with: node --expose-gc scripts/measure-event-memory.mjs");
  process.exit(1);
}
global.gc();
const before = process.memoryUsage().heapUsed;
let total = 0;
for (let h = 1; h <= HANDS; h++) {
  const evs = handEvents("tbl_abcdefghijkl", h);
  total += evs.length;
  load(evs);
}
global.gc();
const after = process.memoryUsage().heapUsed;
// Keep the structures alive past the measurement.
console.log("streams", streams.size, "lasts", lasts.size);
const perEvent = (after - before) / total;
console.log(`events: ${total}`);
console.log(`heap delta: ${((after - before) / 1024 / 1024).toFixed(1)} MiB`);
console.log(`bytes/event: ${perEvent.toFixed(1)}`);
console.log(`at 100 MiB budget → max events: ${Math.floor((100 * 1024 * 1024) / perEvent).toLocaleString()}`);
