// The browser's verifier (lib/fairness.ts, Web Crypto) against fairness version 1's test vectors and the standalone
// script: three independent implementations, one answer. Plus the device's record and the checks on it.
import { describe, expect, it } from "vitest";
import { deckCommitOf, deckOf, serverCommitOf, verifyReveal } from "../src/lib/fairness";
import { dealOrderOf, type HandRecord } from "../src/lib/fairnessRecords";
// @ts-expect-error: a plain .mjs script without types (deliberately independent of the app's code)
import { deckOf as scriptDeck } from "../../../scripts/verify-shuffle.mjs";

const SEED = new Uint8Array(Array.from({ length: 32 }, (_, i) => i));
const T = "tbl_testvector1";
const DECK = "Tc 7d 3c Jc 2h Ts 5c 3h 4c Qc 2s Jd 9c 8s 6h 9h 7s Qd Jh 3s 2d As Th 3d 7c Kh 4s 4d 8h 5d Td 9s 9d Qh Ad Ah 8c Ks 6c Js 2c Qs 6s Ac 4h Kc 7h 6d 8d Kd 5h 5s".split(" ");

describe("the browser's verifier", () => {
  it("matches the test vectors", async () => {
    expect(await serverCommitOf(T, 7, SEED)).toBe("d7bd2c437e3136b7d322b9626b0a3ed261332614191da37b394fa05903c5f04b");
    const deck = await deckOf(T, 7, SEED);
    expect(deck).toEqual(DECK);
    expect(await deckCommitOf(T, 7, deck)).toBe("422d696fa66424e9da9fc9fd8c7b0b941a8ca67131c46a8c95b457f464992472");
    const withClient = await deckOf(T, 7, SEED, [{ seat: 3, alias: "sp_ana", seed: "ab".repeat(32) }]);
    expect(withClient.slice(0, 10).join(" ")).toBe("4d 5c Kh Td 3c 6h Js 9h 9c Jh");
  });

  it("agrees with the standalone script on random seeds", async () => {
    for (let i = 0; i < 40; i++) {
      const seed = crypto.getRandomValues(new Uint8Array(32));
      const hand = 1 + Math.floor(Math.random() * 500);
      const clients = i % 2 ? [{ seat: 2, alias: "sp_b", seed: "11".repeat(32) }, { seat: 5, alias: "sp_e", seed: "22".repeat(32) }] : [];
      expect(await deckOf("tbl_random", hand, seed, clients)).toEqual(scriptDeck("tbl_random", hand, Buffer.from(seed), clients));
    }
  });

  it("deal order starts left of the button, heads-up included", () => {
    expect(dealOrderOf([1, 3, 6, 8], 3)).toEqual([6, 8, 1, 3]);
    expect(dealOrderOf([1, 3, 6, 8], 8)).toEqual([1, 3, 6, 8]);
    expect(dealOrderOf([2, 5], 5)).toEqual([2, 5]);
  });

  it("verifies a hand the device saw, and catches a changed seed, a changed card and a changed board", async () => {
    // Hand 7 of the test vector: 6 players, NLHE, the button on seat 9 (deal order 1, 3, 4, 6, 7, 9); seat 4 is third.
    const dealOrder = [1, 3, 4, 6, 7, 9];
    const rec: HandRecord = { hand: 7, serverCommit: await serverCommitOf(T, 7, SEED), deckCommit: await deckCommitOf(T, 7, DECK), variant: "NLHE", dealOrder, seat: 4, cards: [DECK[2]!, DECK[8]!], boards: [[DECK[13]!, DECK[14]!, DECK[15]!, DECK[17]!, DECK[19]!]] };
    const reveal = { fairnessVersion: 1, tableId: T, hands: [{ hand: 7, serverSeed: "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f", serverCommit: rec.serverCommit, deckCommit: rec.deckCommit, clientSeeds: [] }] };
    const [ok] = await verifyReveal(reveal, { 7: rec });
    expect(ok).toMatchObject({ hand: 7, outcome: "server-only" });
    expect([...ok!.dealt].sort((a, b) => a - b)).toEqual([2, 8, 13, 14, 15, 17, 19]);
    expect([...ok!.burns].sort((a, b) => a - b)).toEqual([12, 16, 18]);
    const [badSeed] = await verifyReveal({ ...reveal, hands: [{ ...reveal.hands[0]!, serverSeed: "ff".repeat(32) }] }, { 7: rec });
    expect(badSeed!.outcome).toBe("mismatch");
    const [badCard] = await verifyReveal(reveal, { 7: { ...rec, cards: [DECK[2]!, DECK[9]!] } });
    expect(badCard).toMatchObject({ outcome: "mismatch", detail: "Your cards aren't where the deck puts them." });
    const [badBoard] = await verifyReveal(reveal, { 7: { ...rec, boards: [[DECK[13]!, DECK[14]!, DECK[16]!]] } });
    expect(badBoard!.outcome).toBe("mismatch");
    expect(await verifyReveal(reveal, {})).toEqual([]); // a hand this device didn't see isn't claimed
  });
});
