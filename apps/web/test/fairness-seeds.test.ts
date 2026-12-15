// Shuffle phase 2 in the browser (docs/verifiable-shuffle.md §7): the seed is kept before it is committed to, the
// commit goes while commits are open and the seed once they're closed (only if this browser's commit was accepted),
// and the verifier checks every revealed seed against the commitments seen during the hand, and its own seed.
import type { TableView } from "@vegas/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deckCommitOf, deckOf, serverCommitOf, verifyReveal } from "../src/lib/fairness";
import type { HandRecord } from "../src/lib/fairnessRecords";
import { clientCommitOf, loadSeeds, playerSeedsLine, seedStep, unhex } from "../src/lib/fairnessSeeds";
// @ts-expect-error: a plain .mjs script without types (deliberately independent of the app's code)
import { checkHand, clientCommitOf as scriptClientCommit } from "../../../scripts/verify-shuffle.mjs";

const T = "tbl_testvector1";
const SEED_HEX = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f";

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

const view = (next: TableView["fairnessNext"], seat: number | null = 2) => ({ tableId: T, you: { alias: "sp_me", seat }, fairnessNext: next }) as unknown as TableView;

describe("players' seeds in the browser", () => {
  it("the commitment matches the test vector and the standalone script", async () => {
    const seed = unhex("ab".repeat(32));
    expect(await clientCommitOf(T, 7, "sp_ana", seed)).toBe("4eeac0e7e446427a4ccc5295f0ec8172ca48e8f0666a194e8a09740b86e1faf3");
    expect(await clientCommitOf("tbl_x", 3, "sp_b", seed)).toBe(scriptClientCommit("tbl_x", 3, "sp_b", Buffer.from(seed)));
  });

  it("keeps the seed, commits while open, reveals once closed, once per connection", async () => {
    const sent = new Set<string>();
    const commit = await seedStep(T, view({ hand: 4, serverCommit: "cc".repeat(32), reveal: false, commits: [] }), sent);
    expect(commit).toMatchObject({ type: "SEED_COMMIT", hand: 4 });
    const kept = loadSeeds(T)[4]!;
    expect(kept.serverCommit).toBe("cc".repeat(32));
    expect(commit).toMatchObject({ commit: await clientCommitOf(T, 4, "sp_me", unhex(kept.seed)) });
    expect(await seedStep(T, view({ hand: 4, serverCommit: "cc".repeat(32), reveal: false, commits: [] }), sent)).toBeNull();
    // A reconnect (a new connection) commits the same seed again; the server keeps the first commit anyway.
    expect(await seedStep(T, view({ hand: 4, serverCommit: "cc".repeat(32), reveal: false, commits: [] }), new Set())).toMatchObject({ commit: kept.commit });
    // Closed, and this browser's commit is listed for its seat: the seed goes, once.
    const closed = view({ hand: 4, serverCommit: "cc".repeat(32), reveal: true, commits: [{ seat: 2, commit: kept.commit }] });
    expect(await seedStep(T, closed, sent)).toEqual({ type: "SEED_REVEAL", hand: 4, seed: kept.seed });
    expect(await seedStep(T, closed, sent)).toBeNull();
  });

  it("sends nothing when not seated, when its commit wasn't taken, or for a round it never committed to", async () => {
    expect(await seedStep(T, view({ hand: 1, serverCommit: "aa".repeat(32), reveal: false, commits: [] }, null), new Set())).toBeNull();
    await seedStep(T, view({ hand: 2, serverCommit: "aa".repeat(32), reveal: false, commits: [] }), new Set());
    expect(await seedStep(T, view({ hand: 2, serverCommit: "aa".repeat(32), reveal: true, commits: [{ seat: 2, commit: "ee".repeat(32) }] }), new Set())).toBeNull();
    // After a server restart the round has a new commitment: the old seed isn't sent for it.
    expect(await seedStep(T, view({ hand: 2, serverCommit: "bb".repeat(32), reveal: true, commits: [] }), new Set())).toBeNull();
  });

  it("the verifier checks seeds against the commitments seen, and its own seed", async () => {
    const serverSeed = unhex(SEED_HEX);
    const mineSeed = "11".repeat(32);
    const other = { seat: 5, alias: "sp_e", seed: "22".repeat(32) };
    const me = { seat: 2, alias: "sp_me", seed: mineSeed };
    const commits = [
      { seat: 2, alias: "sp_me", commit: await clientCommitOf(T, 7, "sp_me", unhex(mineSeed)) },
      { seat: 5, alias: "sp_e", commit: await clientCommitOf(T, 7, "sp_e", unhex(other.seed)) },
    ];
    const deck = await deckOf(T, 7, serverSeed, [me, other]);
    const rec: HandRecord = {
      hand: 7,
      serverCommit: await serverCommitOf(T, 7, serverSeed),
      deckCommit: await deckCommitOf(T, 7, deck),
      variant: "NLHE",
      dealOrder: [2, 5],
      seat: 2,
      cards: [deck[0]!, deck[2]!],
      boards: [],
      clientCommits: commits.map(({ seat, commit }) => ({ seat, commit })),
      mine: { seed: mineSeed, commit: commits[0]!.commit },
    };
    const hand = { hand: 7, serverSeed: SEED_HEX, serverCommit: rec.serverCommit, deckCommit: rec.deckCommit, clientSeeds: [me, other], clientCommits: commits, missing: [] };
    const reveal = { fairnessVersion: 1, tableId: T, hands: [hand] };
    const [ok] = await verifyReveal(reveal, { 7: rec });
    expect(ok).toMatchObject({ outcome: "verified", playerSeeds: 2, myCommit: commits[0]!.commit });
    expect(playerSeedsLine(ok!)).toBe(`${commits[0]!.commit.slice(0, 8)}… + 1 more · yours ends …${commits[0]!.commit.slice(-4)}`);
    // The standalone script agrees, with the same record (the proof file's "mine").
    expect(checkHand(T, hand, { hand: 7, serverCommit: rec.serverCommit, seat: 2, clientCommits: rec.clientCommits, seed: mineSeed }).result).toBe("verified");

    // A seed swapped after the fact: it doesn't match the commitment seen during the hand.
    const swapped = { ...hand, clientSeeds: [me, { ...other, seed: "33".repeat(32) }] };
    expect((await verifyReveal({ ...reveal, hands: [swapped] }, { 7: rec }))[0]).toMatchObject({ outcome: "mismatch", detail: "A player's seed doesn't match the commitment made before the deal." });
    expect(checkHand(T, swapped, undefined).result).toBe("MISMATCH");
    // A commitment added after the hand.
    const added = { ...hand, clientCommits: [...commits, { seat: 7, alias: "sp_g", commit: "44".repeat(32) }] };
    expect((await verifyReveal({ ...reveal, hands: [added] }, { 7: rec }))[0]).toMatchObject({ outcome: "mismatch" });
    // Its own seed left out without being listed as missing; listed as missing is honest (and then the deck differs).
    const dropped = { ...hand, clientSeeds: [other] };
    expect((await verifyReveal({ ...reveal, hands: [dropped] }, { 7: rec }))[0]).toMatchObject({ outcome: "mismatch", detail: "Your seed wasn't mixed in as sent." });
    const honest = { ...hand, clientSeeds: [other], missing: [2], deckCommit: await deckCommitOf(T, 7, await deckOf(T, 7, serverSeed, [other])) };
    const deck2 = await deckOf(T, 7, serverSeed, [other]);
    const [missingOk] = await verifyReveal({ ...reveal, hands: [honest] }, { 7: { ...rec, deckCommit: honest.deckCommit, cards: [deck2[0]!, deck2[2]!] } });
    expect(missingOk).toMatchObject({ outcome: "verified", missing: 1 });
    expect(playerSeedsLine(missingOk!)).toBe(`${commits[1]!.commit.slice(0, 8)}…`);
  });

  it("server seed only: no row", () => {
    expect(playerSeedsLine({ commits: [] })).toBeNull();
  });
});
