// Verifiable shuffle, fairness version 1 (docs/verifiable-shuffle.md): fixed test vectors, agreement with the
// independent standalone verifier (scripts/verify-shuffle.mjs), the engine dealing exactly the committed deck in all
// four variants, and every way verification must fail.
import { randomBytes } from "node:crypto";
import { dealLayout, newHand, VARIANTS, ENABLED_VARIANTS, type VariantId } from "@vegas/engine";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { clientCommit, deckCommit, deckFor, deckKey, keyedRng, serverCommit, verifyHand } from "../src/fairness";
// @ts-expect-error: a plain .mjs script without types (deliberately independent of the app's code)
import { checkHand, deckCommitOf, deckOf, serverCommitOf } from "../../../scripts/verify-shuffle.mjs";

const SEED = Buffer.from("000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f", "hex");
const T = "tbl_testvector1";
const H = 7;

describe("test vectors (fairness version 1: anyone writing a verifier can check against these)", () => {
  it("server commitment, deck key, the first generator words, the deck and its commitment", () => {
    expect(serverCommit(T, H, SEED).toString("hex")).toBe("d7bd2c437e3136b7d322b9626b0a3ed261332614191da37b394fa05903c5f04b");
    const k = deckKey(T, H, SEED);
    expect(k.toString("hex")).toBe("6f75afe8184145ffe5cb2588002698e886728bed39da7d3cd8dc20063ecc2509");
    const r = keyedRng(k);
    expect([r.nextUint32(), r.nextUint32(), r.nextUint32(), r.nextUint32()]).toEqual([1178769243, 3372345689, 3598429945, 1664188446]);
    const deck = deckFor(k);
    expect(deck.join(" ")).toBe(
      "Tc 7d 3c Jc 2h Ts 5c 3h 4c Qc 2s Jd 9c 8s 6h 9h 7s Qd Jh 3s 2d As Th 3d 7c Kh 4s 4d 8h 5d Td 9s 9d Qh Ad Ah 8c Ks 6c Js 2c Qs 6s Ac 4h Kc 7h 6d 8d Kd 5h 5s",
    );
    expect(deckCommit(T, H, deck).toString("hex")).toBe("422d696fa66424e9da9fc9fd8c7b0b941a8ca67131c46a8c95b457f464992472");
  });

  it("with a client seed: its commitment and a different deck", () => {
    const cs = Buffer.alloc(32, 0xab);
    expect(clientCommit(T, H, "sp_ana", cs).toString("hex")).toBe("4eeac0e7e446427a4ccc5295f0ec8172ca48e8f0666a194e8a09740b86e1faf3");
    const k = deckKey(T, H, SEED, [{ seat: 3, alias: "sp_ana", seed: cs }]);
    expect(k.toString("hex")).toBe("7dfaeeb30324f478dc232d1ec57af6b5343da45fd021ba7e7068e381e641b44e");
    expect(deckFor(k).slice(0, 10).join(" ")).toBe("4d 5c Kh Td 3c 6h Js 9h 9c Jh");
  });
});

describe("the standalone verifier agrees with the server on every input", () => {
  it("random seeds, hands, tables and client seeds (in any order)", () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ minLength: 32, maxLength: 32 }),
        fc.integer({ min: 1, max: 100_000 }),
        fc.stringMatching(/^tbl_[A-Za-z0-9]{8,16}$/),
        fc.uniqueArray(fc.record({ seat: fc.integer({ min: 1, max: 9 }), seed: fc.uint8Array({ minLength: 32, maxLength: 32 }) }), { maxLength: 4, selector: (c) => c.seat }), // one seed per seat, as the protocol has
        (seedBytes, hand, table, clients) => {
          const seed = Buffer.from(seedBytes);
          const cs = clients.map((c) => ({ seat: c.seat, alias: `sp_${c.seat}`, seed: Buffer.from(c.seed) }));
          const ours = deckFor(deckKey(table, hand, seed, cs));
          const theirs = deckOf(table, hand, seed, [...cs].reverse().map((c) => ({ seat: c.seat, alias: c.alias, seed: c.seed.toString("hex") }))) as string[];
          expect(theirs).toEqual(ours);
          expect(serverCommitOf(table, hand, seed)).toBe(serverCommit(table, hand, seed).toString("hex"));
          expect(deckCommitOf(table, hand, ours)).toBe(deckCommit(table, hand, ours).toString("hex"));
        },
      ),
      { numRuns: 300 },
    );
  });

  it("every deck is a permutation of the 52 cards", () => {
    for (let i = 0; i < 200; i++) {
      const d = deckFor(deckKey("tbl_perm", i, randomBytes(32)));
      expect(new Set(d).size).toBe(52);
    }
  });

  it("no card favours a position: the first card is spread across all 52 (rough uniformity check)", () => {
    const counts = new Map<string, number>();
    const n = 52 * 300;
    for (let i = 0; i < n; i++) {
      const first = deckFor(deckKey("tbl_uniform", i, randomBytes(32)))[0]!;
      counts.set(first, (counts.get(first) ?? 0) + 1);
    }
    expect(counts.size).toBe(52);
    // Chi-square with 51 degrees of freedom: the 99.99th percentile is about 101.
    const chi = [...counts.values()].reduce((a, c) => a + (c - 300) ** 2 / 300, 0);
    expect(chi).toBeLessThan(101);
  });
});

describe("the engine deals exactly the committed deck, in every variant", () => {
  const seats = [1, 3, 4, 6, 7, 9].map((seat) => ({ seat, stack: 1000 }));
  for (const variant of ENABLED_VARIANTS) {
    for (const bomb of [false, true]) {
      it(`${variant}${bomb ? ", bomb pot" : ""}: the engine's deck is the keyed deck, and hole cards sit at their deal positions`, () => {
        const k = deckKey("tbl_engine", 3, randomBytes(32));
        const v = VARIANTS[variant as VariantId];
        const r = newHand({ variant: variant as VariantId, smallBlind: 1, bigBlind: 2, ante: 0 }, bomb ? { bombPot: { amount: 5 } } : {}, seats, 4, keyedRng(k));
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const deck = deckFor(k);
        expect(r.state.deck.map(String)).toEqual(deck);
        // Deal order starts left of the button (seat 4): 6, 7, 9, 1, 3, 4.
        const order = [6, 7, 9, 1, 3, 4];
        const layout = dealLayout(v.holeCards, order.length, v.boards);
        order.forEach((seat, p) => {
          const st = r.state.seats.find((x) => x.seat === seat)!;
          expect(st.holeCards.map(String)).toEqual(layout.holes[p]!.map((i) => deck[i]));
        });
      });
    }
  }
});

describe("verification: passes for the honest record, fails for every kind of tampering", () => {
  const seed = randomBytes(32);
  const deck = deckFor(deckKey(T, 12, seed));
  const record = { hand: 12, serverCommit: serverCommit(T, 12, seed).toString("hex"), deckCommit: deckCommit(T, 12, deck).toString("hex") };
  const reveal = { hand: 12, serverSeed: seed.toString("hex"), clientSeeds: [] };
  const layout = dealLayout(2, 6, 1);
  const mine = [{ position: layout.holes[2]![0]!, card: deck[layout.holes[2]![0]!]! }, { position: layout.boards[0]![0]!, card: deck[layout.boards[0]![0]!]! }];

  it("the honest record verifies, server seed only", () => {
    expect(verifyHand(T, record, reveal, mine)).toEqual({ ok: true, hand: 12, deck, serverOnly: true });
    expect(checkHand(T, { ...reveal, ...record }, { hand: 12, serverCommit: record.serverCommit, seen: mine }).result).toBe("deck matches (server seed only)");
  });
  it("a different seed than the one committed to", () => {
    expect(verifyHand(T, record, { ...reveal, serverSeed: randomBytes(32).toString("hex") })).toMatchObject({ ok: false, reason: "server-commit" });
  });
  it("a deck commitment that doesn't match the deck the seed gives", () => {
    expect(verifyHand(T, { ...record, deckCommit: "00".repeat(32) }, reveal)).toMatchObject({ ok: false, reason: "deck-commit" });
  });
  it("a card the player saw that isn't where the deck puts it", () => {
    const wrong = deck[layout.holes[2]![0]! + 1]!;
    expect(verifyHand(T, record, reveal, [{ position: layout.holes[2]![0]!, card: wrong }])).toMatchObject({ ok: false, reason: "cards" });
    expect(checkHand(T, { ...reveal, ...record }, { hand: 12, serverCommit: record.serverCommit, seen: [{ position: layout.holes[2]![0]!, card: wrong }] }).result).toBe("MISMATCH");
  });
  it("the standalone verifier checks against the commitment the player saw, not the server's copy", () => {
    const otherSeed = randomBytes(32);
    const forged = { ...reveal, serverSeed: otherSeed.toString("hex"), serverCommit: serverCommit(T, 12, otherSeed).toString("hex"), deckCommit: deckCommit(T, 12, deckFor(deckKey(T, 12, otherSeed))).toString("hex") };
    expect(checkHand(T, forged, { hand: 12, serverCommit: record.serverCommit, seen: [] }).result).toBe("MISMATCH");
  });
});
