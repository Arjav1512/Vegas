// Shuffle phase 2 in the browser (docs/verifiable-shuffle.md §7): the seed is kept before it is committed to, the
// commit goes while commits are open and the seed once they're closed (only if this browser's commit was accepted),
// and the verifier checks every revealed seed against the commitments seen during the hand, and its own seed.
import type { TableView } from "@vegas/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deckCommitOf, deckOf, hasWarning, serverCommitOf, verifyReveal } from "../src/lib/fairness";
import type { HandRecord } from "../src/lib/fairnessRecords";
import { verdictOf } from "../src/table/VerifyShuffle";
import { clientCommitOf, loadRounds, playerSeedsLine, type SeedRound, seedSent, seedStep, unhex } from "../src/lib/fairnessSeeds";
// @ts-expect-error: a plain .mjs script without types (deliberately independent of the app's code)
import { checkHand, clientCommitOf as scriptClientCommit } from "../../../scripts/verify-shuffle.mjs";

const T = "tbl_testvector1";
const SEED_HEX = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f";

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear() });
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
    const [kept] = loadRounds(T)[4] as [Required<SeedRound>];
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

  // A4 (owner, 2026-12-16): the same seat open in two tabs. Each tab has its own connection (`sent`), both see the
  // round open at once, and the server keeps whichever commitment arrives first.
  describe("one seat open in two tabs", () => {
    const opened = (hand: number) => ({ hand, serverCommit: "cc".repeat(32), reveal: false, commits: [] });
    const closedWith = (hand: number, commit: string) => view({ ...opened(hand), reveal: true, commits: [{ seat: 2, commit }] });
    type Commit = { type: "SEED_COMMIT"; commit: string };

    it("both commit to the same seed, so whichever arrives first, the seed is sent", async () => {
      const [a, b] = (await Promise.all([seedStep(T, view(opened(4)), new Set()), seedStep(T, view(opened(4)), new Set())])) as Commit[];
      expect(a!.commit).toBe(b!.commit);
      for (const first of [a!, b!]) {
        const reveal = await seedStep(T, closedWith(4, first.commit), new Set());
        expect(reveal).toMatchObject({ type: "SEED_REVEAL", hand: 4 });
        expect(await clientCommitOf(T, 4, "sp_me", unhex((reveal as { seed: string }).seed))).toBe(first.commit);
      }
    });

    it("even if the second tab overwrites the first one's storage, the tab whose commitment counted sends its seed", async () => {
      const sentA = new Set<string>();
      const a = (await seedStep(T, view(opened(5)), sentA)) as Commit;
      // The other tab read the storage before this one wrote it: its write wins.
      localStorage.clear();
      vi.resetModules();
      const otherTab = await import("../src/lib/fairnessSeeds");
      const b = (await otherTab.seedStep(T, view(opened(5)), new Set())) as Commit;
      expect(b.commit).not.toBe(a.commit);
      const reveal = await seedStep(T, closedWith(5, a.commit), sentA);
      expect(reveal).toMatchObject({ type: "SEED_REVEAL", hand: 5 });
      expect(await clientCommitOf(T, 5, "sp_me", unhex((reveal as { seed: string }).seed))).toBe(a.commit);
    });
  });

  it("keeps every opening of a round, every commitment shown at the close, and that its seed was sent", async () => {
    const sent = new Set<string>();
    const A = "aa".repeat(32), B = "bb".repeat(32);
    const { commit } = (await seedStep(T, view({ hand: 6, serverCommit: A, reveal: false, commits: [] }), sent)) as { commit: string };
    const all = [{ seat: 2, commit }, { seat: 5, commit: "55".repeat(32) }];
    const reveal = (await seedStep(T, view({ hand: 6, serverCommit: A, reveal: true, commits: all }), sent)) as { seed: string };
    expect(loadRounds(T)[6]![0]!.sent).toBeUndefined(); // not until it really went out
    seedSent(T, 6, reveal.seed);
    // The list gets shorter: the browser keeps what it was first shown.
    await seedStep(T, view({ hand: 6, serverCommit: A, reveal: true, commits: [all[0]!] }), sent);
    // The server opens the same hand again: a second round, with a new seed. The first stays.
    await seedStep(T, view({ hand: 6, serverCommit: B, reveal: false, commits: [] }), sent);
    const rounds = loadRounds(T)[6]!;
    expect(rounds.map((x) => x.serverCommit)).toEqual([A, B]);
    expect(rounds[0]).toMatchObject({ seed: reveal.seed, commit, sent: true });
    expect([...rounds[0]!.commits!].sort((x, y) => x.seat - y.seat)).toEqual(all);
    expect(rounds[1]!.seed).not.toBe(reveal.seed);
    // Someone watching keeps the openings too (they may sit down before the deal), and never a seed.
    await seedStep(T, view({ hand: 7, serverCommit: A, reveal: false, commits: [] }, null), new Set());
    expect(loadRounds(T)[7]).toEqual([{ serverCommit: A }]);
  });
});

describe("the verdict on a hand with players' seeds (A6, A7)", () => {
  const serverSeed = unhex(SEED_HEX);
  const me = { seat: 2, alias: "sp_me", seed: "11".repeat(32) };
  const eve = { seat: 5, alias: "sp_e", seed: "22".repeat(32) };
  const gus = { seat: 7, alias: "sp_g", seed: "33".repeat(32) };
  type Seed = typeof me;
  const commitOf = async (s: Seed) => ({ seat: s.seat, alias: s.alias, commit: await clientCommitOf(T, 7, s.alias, unhex(s.seed)) });

  /** Hand 7, seats 2, 5 and 7 dealt in: `used` mixed in, `listed` in the hand's commitments, `closed` as shown at the close. */
  async function hand(o: { used?: Seed[]; listed?: Seed[]; closed?: Seed[]; missing?: number[]; sent?: boolean; before?: SeedRound[]; dealOrder?: number[] } = {}) {
    const used = o.used ?? [me, eve, gus], listed = o.listed ?? [me, eve, gus], closed = o.closed ?? [me, eve, gus];
    const deck = await deckOf(T, 7, serverSeed, used);
    const commits = await Promise.all(listed.map(commitOf));
    const strip = (cs: { seat: number; commit: string }[]) => cs.map(({ seat, commit }) => ({ seat, commit }));
    const dealOrder = o.dealOrder ?? [2, 5, 7];
    const rec: HandRecord = { hand: 7, serverCommit: await serverCommitOf(T, 7, serverSeed), deckCommit: await deckCommitOf(T, 7, deck), variant: "NLHE", dealOrder, seat: 2, cards: [deck[0]!, deck[dealOrder.length]!], boards: [], clientCommits: strip(commits) };
    const rounds: SeedRound[] = [...(o.before ?? []), { serverCommit: rec.serverCommit, seed: me.seed, commit: (await commitOf(me)).commit, commits: strip(await Promise.all(closed.map(commitOf))), ...(o.sent === false ? {} : { sent: true as const }) }];
    const h = { hand: 7, serverSeed: SEED_HEX, serverCommit: rec.serverCommit, deckCommit: rec.deckCommit, clientSeeds: used, clientCommits: commits, missing: o.missing ?? listed.filter((l) => !used.includes(l)).map((l) => l.seat) };
    const [r] = await verifyReveal({ fairnessVersion: 1, tableId: T, hands: [h] }, { 7: rec }, { 7: rounds });
    const script = checkHand(T, h, { hand: 7, serverCommit: rec.serverCommit, seat: 2, dealtIn: dealOrder, clientCommits: rec.clientCommits, rounds }).result as string;
    return { h, rec, rounds, r: r!, verdict: verdictOf(r!), script };
  }

  it("every seed in: plainly verified", async () => {
    const { r, verdict, script } = await hand();
    expect(r).toMatchObject({ outcome: "verified", playerSeeds: 3, missing: 0, openings: 1, mineUnused: null });
    expect(verdict).toMatchObject({ tone: "ok", title: "Deck matches its commitment" });
    expect(script).toBe("deck matches");
    const mine = (await commitOf(me)).commit;
    expect(playerSeedsLine(r)).toBe(`${mine.slice(0, 8)}… + 2 more · yours ends …${mine.slice(-4)}`);
  });

  it("a player's seed missing: says how many, not \"Deck matches its commitment\"", async () => {
    const { verdict, script } = await hand({ used: [me, eve] });
    expect(verdict).toMatchObject({ tone: "warn", title: "Deck matches · 1 of 3 player seeds missing" });
    expect(script).toBe("deck matches (seed missing: seat 7)");
  });

  it("a commitment the server left out of the hand altogether still counts as missing", async () => {
    const { r, verdict, script } = await hand({ used: [me, eve], listed: [me, eve], missing: [] });
    expect(r.missing).toBe(1);
    expect(verdict.title).toBe("Deck matches · 1 of 3 player seeds missing");
    expect(script).toBe("deck matches (seed missing: seat 7)");
    // But a player who committed and then wasn't dealt in (sat out, out of chips) isn't a missing seed.
    const out = await hand({ used: [me, eve], listed: [me, eve], missing: [], dealOrder: [2, 5] });
    expect(out.verdict.title).toBe("Deck matches its commitment");
    expect(out.script).toBe("deck matches");
  });

  it("no seed arrived at all: not \"server seed only\", which is for hands nobody committed to", async () => {
    const { r, verdict } = await hand({ used: [], sent: false });
    expect(r.outcome).toBe("server-only");
    expect(verdict.title).toBe("Deck matches · 3 of 3 player seeds missing");
  });

  it("my seed sent but not used: the stronger warning, whether listed as missing or left out", async () => {
    for (const o of [{ used: [eve, gus] }, { used: [eve, gus], listed: [eve, gus], missing: [] }]) {
      const { r, verdict, script } = await hand(o);
      expect(r.mineUnused).toBe("left-out");
      expect(verdict).toMatchObject({ tone: "alert", title: "Your seed was sent but not used" });
      expect(script).toBe("deck matches (seed missing: seat 2; YOUR SEED WAS SENT BUT NOT USED)");
      expect(playerSeedsLine(r)).toMatch(/^[0-9a-f]{8}… \+ 1 more · yours not used$/);
    }
    // Committed but never sent (this browser was offline): an ordinary missing seed.
    expect((await hand({ used: [eve, gus], sent: false })).verdict).toMatchObject({ tone: "warn", title: "Deck matches · 1 of 3 player seeds missing" });
  });

  it("a restarted shuffle: says so; stronger if my seed had already been sent", async () => {
    const first = { serverCommit: "dd".repeat(32), seed: "44".repeat(32), commit: "ee".repeat(32) };
    const early = await hand({ before: [first] });
    expect(early.verdict).toMatchObject({ tone: "warn", title: "Deck matches · this hand's shuffle was restarted" });
    expect(early.script).toBe("deck matches (shuffle restarted)");
    // In plain words, as after every server update during a game (owner, 2026-12-16).
    expect(early.verdict.body).toBe("The server restarted before this hand was dealt (for example, for an update), so its shuffle was started again. The deck was still locked before the deal.");
    const both = await hand({ before: [first], used: [me, eve] });
    expect(both.verdict).toMatchObject({ tone: "warn", title: "Deck matches · shuffle restarted, 1 of 3 player seeds missing" });
    const late = await hand({ before: [{ ...first, sent: true }] });
    expect(late.verdict).toMatchObject({ tone: "alert", title: "Shuffle restarted after your seed was sent" });
    expect(late.script).toBe("deck matches (shuffle restarted; YOUR SEED WAS SENT BUT NOT USED)");
  });

  it("a deck dealt from a commitment this browser was never shown is a restart too", async () => {
    const { h, rec, rounds } = await hand();
    const other = [{ ...rounds[0]!, serverCommit: "dd".repeat(32) }];
    const [r] = await verifyReveal({ fairnessVersion: 1, tableId: T, hands: [h] }, { 7: rec }, { 7: other });
    expect(verdictOf(r!)).toMatchObject({ tone: "alert", title: "Shuffle restarted after your seed was sent" });
  });

  it("seeds or commitments changed afterwards still fail the hand, in the app and the script", async () => {
    const { h, rec, rounds } = await hand();
    const check = async (x: typeof h) => ({ r: (await verifyReveal({ fairnessVersion: 1, tableId: T, hands: [x] }, { 7: rec }, { 7: rounds }))[0]!, s: checkHand(T, x, { hand: 7, serverCommit: rec.serverCommit, clientCommits: rec.clientCommits }).result as string });
    const swapped = await check({ ...h, clientSeeds: [me, eve, { ...gus, seed: "99".repeat(32) }] });
    expect(swapped).toMatchObject({ r: { outcome: "mismatch", detail: "A player's seed doesn't match the commitment made before the deal." }, s: "MISMATCH" });
    const added = await check({ ...h, clientCommits: [...h.clientCommits, { seat: 8, alias: "sp_h", commit: "44".repeat(32) }] });
    expect(added).toMatchObject({ r: { outcome: "mismatch" }, s: "MISMATCH" });
    // A seed dropped after the deal gives another deck.
    expect((await check({ ...h, clientSeeds: [me, eve] })).r.outcome).toBe("mismatch");
  });

  it("no combination of warnings reads as plainly verified, and my own unused seed is always the strong one", () => {
    const plain = new Set(["Deck matches its commitment", "Deck matches its commitment · server seed only"]);
    const titles = new Set<string>();
    for (const outcome of ["verified", "server-only"] as const)
      for (const missing of [0, 1, 2, 9])
        for (const openings of [1, 2, 4])
          for (const mineUnused of [null, "left-out", "restarted"] as const) {
            const v = verdictOf({ outcome, playerSeeds: 3, missing, openings, mineUnused });
            const warned = hasWarning({ missing, openings, mineUnused });
            expect(plain.has(v.title)).toBe(!warned);
            expect(v.tone).toBe(mineUnused ? "alert" : warned ? "warn" : "ok");
            titles.add(v.title);
          }
    expect(titles).toContain("Deck matches · 2 of 5 player seeds missing");
    // A mismatch outranks everything.
    expect(verdictOf({ outcome: "mismatch", missing: 1, openings: 2, mineUnused: "left-out" }).title).toBe("This hand didn't verify");
  });

  it("a pattern is told, one case isn't", () => {
    const base = { outcome: "verified", playerSeeds: 8, missing: 1 } as const;
    expect(verdictOf({ ...base, session: { hands: 31, warned: 1, mineUnused: 0 } }).body).not.toContain("31");
    expect(verdictOf({ ...base, session: { hands: 31, warned: 6, mineUnused: 0 } }).body).toContain("in 6 of your 31 hands.");
    expect(verdictOf({ ...base, mineUnused: "left-out", session: { hands: 31, warned: 6, mineUnused: 4 } }).body).toContain("It happened in 4 of your 31 hands.");
  });

  it("server seed only: no row", () => {
    expect(playerSeedsLine({ commits: [] })).toBeNull();
  });
});
