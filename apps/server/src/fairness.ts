/**
 * Verifiable shuffle (security.md §5, docs/verifiable-shuffle.md; TD-013): fairness version 1.
 *
 * Every hand's deck comes from a key the server commits to before the deal:
 *   serverCommit  = SHA-256( lp("vegas/server/v1") ‖ lp(S) ‖ lp(u32 h) ‖ lp(serverSeed) )
 *   K_h           = HMAC-SHA-256( key = serverSeed,
 *                     lp("vegas/deck/v1") ‖ lp(S) ‖ lp(u32 h) ‖ lp(serverCommit) ‖ lp(u32 n)
 *                     ‖ for each revealed client seed, by seat: lp(u32 seat) ‖ lp(alias) ‖ lp(clientSeed) )
 *   stream        = HMAC-SHA-256(K_h, lp("vegas/rng/v1") ‖ u64 block) for block 0, 1, 2, …, each block read as
 *                   eight big-endian 32-bit words
 *   deck          = Fisher–Yates over the canonical deck (2c 2d 2h 2s 3c … As), i from 51 down to 1,
 *                   j = uniformInt(i + 1) by rejection sampling (no modulo bias), as the engine does (game-rules §4.2)
 *   deckCommit    = SHA-256( lp("vegas/deck-order/v1") ‖ lp(S) ‖ lp(u32 h) ‖ lp(deck as ASCII "2c2d…") )
 * where lp(x) is x's length as a big-endian u32 followed by x, strings are UTF-8, and S is the table id.
 *
 * Node's crypto only: this lives in the server, never in the engine (INV-6, the engine purity rule). The standalone
 * verifier (scripts/verify-shuffle.mjs) implements the same steps independently; the tests check they agree.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { canonicalDeck, shuffle, type Rng } from "@vegas/engine";

export const FAIRNESS_VERSION = 1;

const utf8 = (s: string) => Buffer.from(s, "utf8");
function u32(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}
function u64(n: number): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(n));
  return b;
}
/** Length-prefixed: the parts of every hash input can't run into each other. */
function lp(...parts: Buffer[]): Buffer {
  return Buffer.concat(parts.flatMap((p) => [u32(p.length), p]));
}

export interface ClientSeed {
  readonly seat: number;
  readonly alias: string;
  readonly seed: Buffer;
}

export function serverCommit(tableId: string, hand: number, serverSeed: Buffer): Buffer {
  return createHash("sha256").update(lp(utf8("vegas/server/v1"), utf8(tableId), u32(hand), serverSeed)).digest();
}

export function clientCommit(tableId: string, hand: number, alias: string, clientSeed: Buffer): Buffer {
  return createHash("sha256").update(lp(utf8("vegas/client/v1"), utf8(tableId), u32(hand), utf8(alias), clientSeed)).digest();
}

/** K_h: the deck key. Client seeds are optional (none in fairness version 1's first release: "server-only"). */
export function deckKey(tableId: string, hand: number, serverSeed: Buffer, clientSeeds: readonly ClientSeed[] = []): Buffer {
  const sorted = [...clientSeeds].sort((a, b) => a.seat - b.seat);
  const parts = [utf8("vegas/deck/v1"), utf8(tableId), u32(hand), serverCommit(tableId, hand, serverSeed), u32(sorted.length)];
  for (const c of sorted) parts.push(u32(c.seat), utf8(c.alias), c.seed);
  return createHmac("sha256", serverSeed).update(lp(...parts)).digest();
}

/** The keyed generator: HMAC-SHA-256 in counter mode, read as big-endian 32-bit words. */
export function keyedRng(key: Buffer): Rng {
  let block = 0;
  let buf = Buffer.alloc(0);
  let off = 0;
  return {
    nextUint32() {
      if (off + 4 > buf.length) {
        buf = createHmac("sha256", key).update(lp(utf8("vegas/rng/v1"), u64(block))).digest();
        block += 1;
        off = 0;
      }
      const v = buf.readUInt32BE(off);
      off += 4;
      return v;
    },
  };
}

/** The deck the engine deals for this key: its shuffle over the canonical deck, with the keyed generator. */
export function deckFor(key: Buffer): string[] {
  return shuffle(keyedRng(key), canonicalDeck()).map(String);
}

export function deckCommit(tableId: string, hand: number, deck: readonly string[]): Buffer {
  return createHash("sha256").update(lp(utf8("vegas/deck-order/v1"), utf8(tableId), u32(hand), utf8(deck.join("")))).digest();
}

/** What a player keeps during a hand (stored on their device), and what the reveal adds after the session. */
export interface HandRecord {
  readonly hand: number;
  readonly serverCommit: string; // hex, as the player saw it during the hand
  readonly deckCommit: string; // hex
}
export interface HandReveal {
  readonly hand: number;
  readonly serverSeed: string; // hex
  readonly clientSeeds: readonly { readonly seat: number; readonly alias: string; readonly seed: string }[];
  /** Phase 2: each seat's commitment; every revealed seed must match its seat's. */
  readonly clientCommits?: readonly { readonly seat: number; readonly alias: string; readonly commit: string }[];
}
export type HandCheck =
  | { readonly ok: true; readonly hand: number; readonly deck: readonly string[]; readonly serverOnly: boolean }
  | { readonly ok: false; readonly hand: number; readonly reason: "server-commit" | "client-commit" | "deck-commit" | "cards"; readonly detail?: string };

const same = (a: Buffer, hex: string) => {
  const b = Buffer.from(hex, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Verifies one hand (security.md §5.6): the revealed seed matches the commitment the player saw before the deal, the
 * recomputed deck matches the deck commitment, and every card the player saw is where the deck puts it. `seen`:
 * deck positions (0-based, from the engine's dealLayout, game-rules §4.3) and the card the player saw there.
 */
export function verifyHand(tableId: string, record: HandRecord, reveal: HandReveal, seen: readonly { readonly position: number; readonly card: string }[] = []): HandCheck {
  const seed = Buffer.from(reveal.serverSeed, "hex");
  if (!same(serverCommit(tableId, record.hand, seed), record.serverCommit)) return { ok: false, hand: record.hand, reason: "server-commit" };
  const clients = reveal.clientSeeds.map((c) => ({ seat: c.seat, alias: c.alias, seed: Buffer.from(c.seed, "hex") }));
  for (const c of clients) {
    const listed = reveal.clientCommits?.find((x) => x.seat === c.seat)?.commit;
    if (reveal.clientCommits && (!listed || !same(clientCommit(tableId, record.hand, c.alias, c.seed), listed))) return { ok: false, hand: record.hand, reason: "client-commit", detail: `seat ${c.seat}` };
  }
  const deck = deckFor(deckKey(tableId, record.hand, seed, clients));
  if (!same(deckCommit(tableId, record.hand, deck), record.deckCommit)) return { ok: false, hand: record.hand, reason: "deck-commit" };
  for (const s of seen) {
    if (deck[s.position] !== s.card) return { ok: false, hand: record.hand, reason: "cards", detail: `position ${s.position}: saw ${s.card}, the deck has ${deck[s.position] ?? "nothing"}` };
  }
  return { ok: true, hand: record.hand, deck, serverOnly: clients.length === 0 };
}

/** One hand of the session's reveal, from its two stored events. */
export interface RevealedHand {
  readonly hand: number;
  readonly serverSeed: string;
  readonly serverCommit: string;
  readonly deckCommit: string;
  readonly clientSeeds: readonly { readonly seat: number; readonly alias: string; readonly seed: string }[];
  readonly clientCommits: readonly { readonly seat: number; readonly alias: string; readonly commit: string }[];
  readonly missing: readonly number[];
}

/**
 * Reads a hand's FAIRNESS_COMMITTED and FAIRNESS_SEED payloads into its reveal. Hands stored before players' seeds
 * (phase 1) have no player fields: they read as empty lists, which is "server seed only".
 */
export function revealedHand(hand: number, committed: Readonly<Record<string, unknown>>, seed: Readonly<Record<string, unknown>>): RevealedHand {
  const c = committed as { serverCommit: string; deckCommit: string; clientCommits?: RevealedHand["clientCommits"]; missing?: readonly number[] };
  const s = seed as { serverSeed: string; clientSeeds?: RevealedHand["clientSeeds"] };
  return { hand, serverSeed: String(s.serverSeed), serverCommit: c.serverCommit, deckCommit: c.deckCommit, clientSeeds: s.clientSeeds ?? [], clientCommits: c.clientCommits ?? [], missing: c.missing ?? [] };
}
