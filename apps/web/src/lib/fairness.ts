/**
 * Verifiable shuffle in the browser (docs/verifiable-shuffle.md, fairness version 1): the same steps as the server
 * (apps/server/src/fairness.ts) and the standalone script (scripts/verify-shuffle.mjs), with Web Crypto. A third,
 * independent implementation; the tests check all of them against the same vectors.
 *
 * Loaded only when a player verifies (it brings in the engine's shuffle); what the device saw during each hand is kept
 * by ./fairnessRecords, which loads with the table.
 */
import { canonicalDeck, dealLayout, shuffle, VARIANTS, type VariantId } from "@vegas/engine";
import type { FairnessReveal } from "@vegas/protocol";
import type { HandRecord } from "./fairnessRecords";
import { clientCommitOf, hex, lp, sha256, u32, unhex } from "./fairnessSeeds";

const enc = new TextEncoder();
async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", key as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data as BufferSource));
}

export async function serverCommitOf(tableId: string, hand: number, seed: Uint8Array): Promise<string> {
  return hex(await sha256(lp(enc.encode("vegas/server/v1"), enc.encode(tableId), u32(hand), seed)));
}

/** The deck for a hand, from its revealed seeds. */
export async function deckOf(tableId: string, hand: number, seed: Uint8Array, clientSeeds: readonly { seat: number; alias: string; seed: string }[] = []): Promise<string[]> {
  const commit = unhex(await serverCommitOf(tableId, hand, seed));
  const sorted = [...clientSeeds].sort((a, b) => a.seat - b.seat);
  const parts = [enc.encode("vegas/deck/v1"), enc.encode(tableId), u32(hand), commit, u32(sorted.length)];
  for (const c of sorted) parts.push(u32(c.seat), enc.encode(c.alias), unhex(c.seed));
  const key = await hmac(seed, lp(...parts));
  // The generator is HMAC in counter mode; Web Crypto is async, so blocks are made ahead. A shuffle of 52 needs 51
  // words plus rare rejections: 16 blocks (128 words) and more if ever needed.
  for (let blocks = 16; ; blocks *= 2) {
    const words: number[] = [];
    for (let i = 0; i < blocks; i++) {
      const counter = new Uint8Array(8);
      new DataView(counter.buffer).setBigUint64(0, BigInt(i));
      const d = await hmac(key, lp(enc.encode("vegas/rng/v1"), counter));
      const v = new DataView(d.buffer);
      for (let k = 0; k < 32; k += 4) words.push(v.getUint32(k));
    }
    let at = 0;
    try {
      return shuffle(
        {
          nextUint32() {
            if (at >= words.length) throw new RangeError("more words");
            return words[at++]!;
          },
        },
        canonicalDeck(),
      ).map(String);
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
    }
  }
}

export async function deckCommitOf(tableId: string, hand: number, deck: readonly string[]): Promise<string> {
  return hex(await sha256(lp(enc.encode("vegas/deck-order/v1"), enc.encode(tableId), u32(hand), enc.encode(deck.join("")))));
}

// ---------------------------------------------------------------- verification

export type HandOutcome = "verified" | "server-only" | "mismatch";
export interface HandResult {
  readonly hand: number;
  readonly outcome: HandOutcome;
  readonly detail?: string;
  readonly deck: readonly string[];
  /** Deck positions this device saw dealt (its cards and the board), and the burns before board cards. */
  readonly dealt: ReadonlySet<number>;
  readonly burns: ReadonlySet<number>;
  readonly serverCommit: string;
  readonly serverSeed: string;
  readonly playerSeeds: number;
  /** Phase 2: the commitments of the seeds mixed in (by seat), this device's own, and seats whose seed is missing. */
  readonly commits: readonly string[];
  readonly myCommit?: string;
  readonly missing: number;
}

/**
 * Phase 2 checks (verifiable-shuffle.md §7.3), or the reason they fail: every revealed seed matches the commitment
 * this device saw during the hand; the commitments are the ones it saw; its own seed is the one mixed in (or its seat
 * is listed as missing).
 */
async function seedProblem(tableId: string, h: FairnessReveal["hands"][number], rec: HandRecord, commits: string[]): Promise<string | null> {
  const seen = new Map((rec.clientCommits ?? []).map((c) => [c.seat, c.commit]));
  const listed = h.clientCommits ?? [];
  if (rec.clientCommits && (listed.length !== seen.size || listed.some((c) => seen.get(c.seat) !== c.commit))) return "The player seed commitments aren't the ones shown during the hand.";
  for (const c of [...h.clientSeeds].sort((a, b) => a.seat - b.seat)) {
    const commit = await clientCommitOf(tableId, h.hand, c.alias, unhex(c.seed));
    if ((rec.clientCommits ? seen.get(c.seat) : listed.find((l) => l.seat === c.seat)?.commit) !== commit) return "A player's seed doesn't match the commitment made before the deal.";
    commits.push(commit);
  }
  if (rec.mine && seen.get(rec.seat) === rec.mine.commit) {
    const mine = h.clientSeeds.find((c) => c.seat === rec.seat);
    if (mine ? mine.seed !== rec.mine.seed : !(h.missing ?? []).includes(rec.seat)) return "Your seed wasn't mixed in as sent.";
  }
  return null;
}

/** Checks every hand of the reveal that this device recorded (security.md §5.6). */
export async function verifyReveal(reveal: FairnessReveal, records: Record<number, HandRecord>): Promise<HandResult[]> {
  const out: HandResult[] = [];
  for (const h of reveal.hands) {
    const rec = records[h.hand];
    if (!rec) continue; // this device wasn't dealt in, or didn't see the hand
    const seed = unhex(h.serverSeed);
    const commits: string[] = [];
    const seedIssue = await seedProblem(reveal.tableId, h, rec, commits);
    const base = { hand: h.hand, serverCommit: rec.serverCommit, serverSeed: h.serverSeed, playerSeeds: h.clientSeeds.length, commits, missing: (h.missing ?? []).length, ...(rec.mine ? { myCommit: rec.mine.commit } : {}) };
    const empty = { deck: [] as string[], dealt: new Set<number>(), burns: new Set<number>() };
    if ((await serverCommitOf(reveal.tableId, h.hand, seed)) !== rec.serverCommit) {
      out.push({ ...base, ...empty, outcome: "mismatch", detail: "The revealed seed isn't the one committed to before the deal." });
      continue;
    }
    if (seedIssue) {
      out.push({ ...base, ...empty, outcome: "mismatch", detail: seedIssue });
      continue;
    }
    const deck = await deckOf(reveal.tableId, h.hand, seed, h.clientSeeds);
    if ((await deckCommitOf(reveal.tableId, h.hand, deck)) !== rec.deckCommit) {
      out.push({ ...base, ...empty, deck, outcome: "mismatch", detail: "The recomputed deck doesn't match the deck commitment." });
      continue;
    }
    const v = VARIANTS[rec.variant as VariantId];
    const layout = dealLayout(v.holeCards, rec.dealOrder.length, rec.boards.length || v.boards);
    const p = rec.dealOrder.indexOf(rec.seat);
    const holes = layout.holes[p] ?? [];
    const dealt = new Set<number>(holes);
    const burns = new Set<number>();
    let detail: string | undefined;
    const fromDeck = holes.map((i) => deck[i]!).sort();
    if (fromDeck.join() !== [...rec.cards].sort().join()) detail = "Your cards aren't where the deck puts them.";
    rec.boards.forEach((cards, b) =>
      cards.forEach((c, k) => {
        const pos = layout.boards[b]?.[k];
        if (pos === undefined) return;
        dealt.add(pos);
        if (deck[pos] !== c) detail ??= `Board card ${c} isn't where the deck puts it.`;
      }),
    );
    for (const i of layout.burns) if ([...dealt].some((d) => d > i)) burns.add(i);
    out.push({ ...base, deck, dealt, burns, outcome: detail ? "mismatch" : h.clientSeeds.length === 0 ? "server-only" : "verified", ...(detail ? { detail } : {}) });
  }
  return out;
}

/**
 * The proof file (E8's "Proof file"): the reveal plus what this device saw, in the form the standalone verifier
 * reads (`node verify-shuffle.mjs proof.json`). Board cards at their deal positions; hole cards at the position the
 * seat was dealt them (any order: a Pineapple discard reorders them), or flagged if they aren't in the seat's slots.
 */
export async function proofOf(reveal: FairnessReveal, records: Record<number, HandRecord>): Promise<{ fairnessVersion: number; reveal: FairnessReveal; mine: { hand: number; serverCommit: string; seen: { position: number; card: string }[]; seat: number; clientCommits?: readonly { seat: number; commit: string }[]; seed?: string }[] }> {
  const mine = [];
  for (const h of reveal.hands) {
    const rec = records[h.hand];
    if (!rec) continue;
    const v = VARIANTS[rec.variant as VariantId];
    const layout = dealLayout(v.holeCards, rec.dealOrder.length, rec.boards.length || v.boards);
    const holes = layout.holes[rec.dealOrder.indexOf(rec.seat)] ?? [];
    const deck = await deckOf(reveal.tableId, h.hand, unhex(h.serverSeed), h.clientSeeds);
    const seen = rec.cards.map((card) => ({ position: holes.find((i) => deck[i] === card) ?? holes[0] ?? 0, card }));
    rec.boards.forEach((cards, b) => cards.forEach((card, k) => layout.boards[b]?.[k] !== undefined && seen.push({ position: layout.boards[b]![k]!, card })));
    mine.push({ hand: h.hand, serverCommit: rec.serverCommit, seen, seat: rec.seat, ...(rec.clientCommits ? { clientCommits: rec.clientCommits } : {}), ...(rec.mine ? { seed: rec.mine.seed } : {}) });
  }
  return { fairnessVersion: reveal.fairnessVersion, reveal, mine };
}
