#!/usr/bin/env node
// Vegas shuffle verifier (fairness version 1; docs/verifiable-shuffle.md). Standalone: plain Node.js 18+, no
// dependencies, no code from the Vegas app, so you can read every line and check the server's work yourself.
//
//   node verify-shuffle.mjs proof.json                      (the app's "Proof file": the reveal and what you saw)
//   node verify-shuffle.mjs reveal.json [my-hands.json]
//
// reveal.json: the session's reveal bundle (from the results page after the session ends):
//   { "fairnessVersion": 1, "tableId": "tbl_…", "hands": [ { "hand": 1, "serverSeed": "<hex>", "serverCommit": "<hex>",
//     "deckCommit": "<hex>", "clientSeeds": [ { "seat": 3, "alias": "sp_…", "seed": "<hex>" } ] }, … ] }
// my-hands.json (optional): what YOUR device recorded during each hand, before any seed was revealed:
//   [ { "hand": 1, "serverCommit": "<hex>", "seen": [ { "position": 4, "card": "Ah" }, … ] }, … ]
//   With it, each hand is checked against the commitment you saw, not the server's copy, and every card you saw must
//   sit where the deck puts it.
//
// The algorithm, step by step (every hash input length-prefixed: a big-endian u32 length, then the bytes):
//   serverCommit = SHA-256("vegas/server/v1", tableId, u32 hand, serverSeed)
//   key          = HMAC-SHA-256(serverSeed; "vegas/deck/v1", tableId, u32 hand, serverCommit, u32 n,
//                  then for each client seed by seat: u32 seat, alias, seed)
//   stream       = HMAC-SHA-256(key; "vegas/rng/v1", u64 block) for block 0, 1, …, as big-endian u32 words
//   deck         = Fisher–Yates over 2c 2d 2h 2s 3c … As: for i = 51 down to 1, j = uniform(0..i) by rejection
//                  sampling (draw w; accept if w < floor(2^32 / (i+1)) * (i+1); j = w mod (i+1)); swap i and j
//   deckCommit   = SHA-256("vegas/deck-order/v1", tableId, u32 hand, the deck as text "Tc7d3c…")
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const RANKS = "23456789TJQKA";
const SUITS = "cdhs";

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}
function lp(parts) {
  return Buffer.concat(parts.flatMap((p) => [u32(p.length), p]));
}
const text = (s) => Buffer.from(s, "utf8");

export function serverCommitOf(tableId, hand, seed) {
  return createHash("sha256").update(lp([text("vegas/server/v1"), text(tableId), u32(hand), seed])).digest("hex");
}

export function deckOf(tableId, hand, seed, clientSeeds = []) {
  const commit = Buffer.from(serverCommitOf(tableId, hand, seed), "hex");
  const parts = [text("vegas/deck/v1"), text(tableId), u32(hand), commit, u32(clientSeeds.length)];
  for (const c of [...clientSeeds].sort((a, b) => a.seat - b.seat)) parts.push(u32(c.seat), text(c.alias), Buffer.from(c.seed, "hex"));
  const key = createHmac("sha256", seed).update(lp(parts)).digest();
  let block = 0;
  let words = [];
  const next = () => {
    if (words.length === 0) {
      const counter = Buffer.alloc(8);
      counter.writeBigUInt64BE(BigInt(block++));
      const d = createHmac("sha256", key).update(lp([text("vegas/rng/v1"), counter])).digest();
      for (let k = 0; k < 32; k += 4) words.push(d.readUInt32BE(k));
    }
    return words.shift();
  };
  const deck = [];
  for (const r of RANKS) for (const s of SUITS) deck.push(r + s);
  for (let i = deck.length - 1; i > 0; i--) {
    const n = i + 1;
    const limit = Math.floor(2 ** 32 / n) * n;
    let w;
    do w = next();
    while (w >= limit);
    const j = w % n;
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function deckCommitOf(tableId, hand, deck) {
  return createHash("sha256").update(lp([text("vegas/deck-order/v1"), text(tableId), u32(hand), text(deck.join(""))])).digest("hex");
}

/** One hand: "verified", or why not. `mine`: what this player's device recorded (optional). */
export function checkHand(tableId, h, mine) {
  const seed = Buffer.from(h.serverSeed, "hex");
  const commit = serverCommitOf(tableId, h.hand, seed);
  const expected = mine?.serverCommit ?? h.serverCommit;
  if (commit !== expected) return { hand: h.hand, result: "MISMATCH", detail: "the server seed doesn't match the commitment made before the deal" };
  const deck = deckOf(tableId, h.hand, seed, h.clientSeeds ?? []);
  if (deckCommitOf(tableId, h.hand, deck) !== h.deckCommit) return { hand: h.hand, result: "MISMATCH", detail: "the recomputed deck doesn't match the deck commitment" };
  for (const s of mine?.seen ?? []) {
    if (deck[s.position] !== s.card) return { hand: h.hand, result: "MISMATCH", detail: `position ${s.position}: you saw ${s.card}, the deck has ${deck[s.position]}` };
  }
  return { hand: h.hand, result: (h.clientSeeds ?? []).length === 0 ? "verified (server seed only)" : "verified", deck };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [revealPath, minePath] = process.argv.slice(2);
  if (!revealPath) {
    console.error("usage: node verify-shuffle.mjs reveal.json [my-hands.json]");
    process.exit(2);
  }
  const first = JSON.parse(readFileSync(revealPath, "utf8"));
  // A proof file from the app carries both parts: { reveal, mine }.
  const bundle = first.reveal ?? first;
  const minePart = first.mine ?? (minePath ? JSON.parse(readFileSync(minePath, "utf8")) : []);
  if (bundle.fairnessVersion !== 1) {
    console.error(`this script checks fairness version 1; the bundle says ${bundle.fairnessVersion}`);
    process.exit(2);
  }
  const mine = new Map(minePart.map((m) => [m.hand, m]));
  let bad = 0;
  for (const h of bundle.hands) {
    const r = checkHand(bundle.tableId, h, mine.get(h.hand));
    if (r.result === "MISMATCH") bad += 1;
    console.log(`hand ${r.hand}: ${r.result}${r.detail ? ` (${r.detail})` : ""}`);
  }
  console.log(bad === 0 ? `all ${bundle.hands.length} hands verified` : `${bad} hand(s) did not verify`);
  process.exit(bad === 0 ? 0 : 1);
}
