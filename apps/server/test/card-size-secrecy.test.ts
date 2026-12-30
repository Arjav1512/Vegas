// A player's own frames must not reveal their cards through size — not the hand label's length, and not its length
// after compression (security.md §3.4, the "message sizes reveal nothing" fix). The server sends the label and best
// five at a fixed width, resent only when the PUBLIC hand state changes (not when the player's own label changes), and
// never compresses a frame that carries them. So two very different hands produce byte-identical per-street frames.
import { deflateRawSync } from "node:zlib";
import { describe, expect, it, afterEach } from "vitest";
import type { Card } from "@vegas/engine";
import { maskHandLabel, readHandLabel } from "@vegas/protocol";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import { carriesHandLabel, encodeForWire } from "../src/wire";
import { stackedDeck, rngForDecks } from "../../../packages/engine/test-support/decks";
import { actorReady, allUntil, createTable, joinTable, sit, startServer, sync, TestClient, type TestServer } from "./helpers";

const bytes = (frame: string | Buffer) => (typeof frame === "string" ? Buffer.byteLength(frame) : frame.length);

// A SNAPSHOT_DIFF like the ones the server sends, with filler big enough to cross the compression threshold and a
// forced handLabel op (and an optional best-five). Everything but the label is identical between two calls.
function diffMsg(label: string, best: readonly (readonly string[])[] | null) {
  return {
    type: "SNAPSHOT_DIFF" as const,
    seq: 7,
    base: 6,
    serverNow: 1_000,
    ops: [
      [["seats", 0, "player", "nickname"], "a nickname long enough to make the frame worth compressing ".repeat(4)],
      [["you", "handLabel"], label],
      [["you", "handBest"], best],
    ],
  };
}

describe("message sizes reveal nothing about a player's own cards", () => {
  it("two different hands give the same final bytes on the wire — preflop, no cards in the frame", () => {
    // Preflop a pocket pair would otherwise show as 'Pair of X' and a non-pair as nothing: masked, both are one width.
    const pair = encodeForWire(diffMsg(maskHandLabel("Pair of kings", 1), null), true);
    const none = encodeForWire(diffMsg(maskHandLabel(null, 1), null), true);
    // Never compressed (still text frames), and exactly the same size.
    expect(typeof pair).toBe("string");
    expect(typeof none).toBe("string");
    expect(bytes(pair)).toBe(bytes(none));
  });

  it("the no-compress rule is what makes that hold: compressing would put the hand back into the size", () => {
    const pairJson = JSON.stringify(diffMsg(maskHandLabel("Pair of kings", 1), null));
    const noneJson = JSON.stringify(diffMsg(maskHandLabel(null, 1), null));
    // Same uncompressed size (both padded to one width)...
    expect(Buffer.byteLength(pairJson)).toBe(Buffer.byteLength(noneJson));
    // ...but DEFLATE strips the padding, so the compressed sizes differ — which is why such frames are never compressed.
    expect(deflateRawSync(pairJson).length).not.toBe(deflateRawSync(noneJson).length);
    expect(carriesHandLabel(diffMsg(maskHandLabel("Pair of kings", 1), null))).toBe(true);
  });

  it("two different hands give the same final bytes on the wire — postflop, with the best five", () => {
    const monster = encodeForWire(diffMsg(maskHandLabel("Full house, sevens full of sevens", 1), [["7h", "7d", "7s", "7c", "Ah"]]), true);
    const trash = encodeForWire(diffMsg(maskHandLabel("High card, king", 1), [["Kh", "9d", "7s", "4c", "2h"]]), true);
    expect(typeof monster).toBe("string");
    expect(typeof trash).toBe("string");
    expect(bytes(monster)).toBe(bytes(trash));
  });

  it("a frame with a non-null handLabel is never compressed, even when it is large and compresses well", () => {
    const big = { type: "SNAPSHOT" as const, seq: 1, serverNow: 0, table: { you: { handLabel: maskHandLabel("Pair of twos", 1) }, filler: "x".repeat(2000) } };
    expect(typeof encodeForWire(big, true)).toBe("string");
    // A null handLabel carries nothing and may still compress.
    const nullLabel = { type: "SNAPSHOT" as const, seq: 1, serverNow: 0, table: { you: { handLabel: null }, filler: "x".repeat(2000) } };
    expect(Buffer.isBuffer(encodeForWire(nullLabel, true))).toBe(true);
  });
});

// End to end: the same table and the same actions, but the viewer holds a monster in one run and trash in the other.
// Their own per-street frames must be the same size, and never arrive compressed.
let srv: TestServer;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((c) => c.close()));
  await srv?.close();
});

/** Everyone calls or checks (never folds), so the actions — and thus the pot and board — do not depend on anyone's
 *  hole cards. */
async function callOrCheck(clients: TestClient[]) {
  const a = await actorReady(clients);
  const legal = a.latest!.legal!;
  await a.act(legal.canCheck ? "CHECK" : "CALL");
  await sync(clients);
}

/** Plays one 3-handed hand to the river where seat 1 (the viewer) holds `hero`; seats 2 and 3 and the board are fixed.
 *  Returns the viewer, and the byte sizes of their own betting frames grouped by street (board length). */
async function heroFrames(hero: [Card, Card]) {
  const deck = stackedDeck({
    seats: [1, 2, 3],
    button: 1,
    holes: { 1: hero, 2: ["Qc", "Jc"], 3: ["8d", "3s"] },
    boards: [["Ad", "Kd", "2c", "5h", "9s"]],
  });
  srv = await startServer(rngForDecks([deck], seededRng(7)));
  const t = await createTable(srv.base, { maxSeats: 3 });
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken, { compress: true });
  open.push(host);
  const guests: TestClient[] = [];
  for (let seat = 1; seat <= 3; seat++) {
    const c = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, `P${seat}`), { compress: true });
    open.push(c);
    await sit(c, seat, 200, host);
    guests.push(c);
  }
  const heroClient = guests[0]!;
  const start = heroClient.wire.length;
  await host.intent({ type: "START" });
  await allUntil(guests, (v) => v.handNumber === 1 && v.hand !== null, "hand 1");
  for (let i = 0; i < 40 && heroClient.latest!.hand?.status === "BETTING"; i++) await callOrCheck(guests);
  await sync(guests);
  // The viewer's own betting frames (a table frame while a hand is being bet), grouped by board length = street.
  const byStreet = new Map<number, number[]>();
  heroClient.wire.forEach((f, i) => {
    if (i < start || (f.type !== "SNAPSHOT" && f.type !== "SNAPSHOT_DIFF") || f.status !== "BETTING" || f.boardLen === null) return;
    (byStreet.get(f.boardLen) ?? byStreet.set(f.boardLen, []).get(f.boardLen)!).push(f.bytes);
  });
  return { hero: heroClient, byStreet };
}

// A Pineapple discard is a public action everyone takes, so the player's own label must refresh the moment they
// discard — not wait for the next public street. Resending it then reveals nothing: the whole table discards.
describe("a Pineapple discard refreshes the player's own label at once", () => {
  it("after discarding out of a pair, the player's own label updates immediately, before the street changes", async () => {
    // Seat 2 (Ben) holds a pair; discarding one of it leaves no made hand, so the label must drop from 'Pair of nines'
    // to blank the instant he discards, not only when the flop comes.
    const deck = stackedDeck({
      seats: [1, 2],
      button: 1,
      holeCards: 3,
      holes: { 1: ["Kd", "Qh", "Jc"], 2: ["9h", "9s", "Ac"] },
    });
    srv = await startServer(rngForDecks([deck], seededRng(1)));
    const t = await createTable(srv.base, { variant: "PIN", maxSeats: 2 });
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken, { compress: true });
    open.push(host);
    const ben = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Ben"), { compress: true });
    open.push(ben);
    await sit(host, 1, 200, host);
    await sit(ben, 2, 200, host);
    const all = [host, ben];

    await host.intent({ type: "START" });
    await allUntil(all, (v) => v.hand !== null, "hand");
    let a = await actorReady(all);
    await a.act("CALL");
    a = await actorReady(all);
    await a.act("CHECK");
    await allUntil(all, (v) => v.hand!.status === "DISCARD", "discard step");
    // Still holding three cards: the pair shows.
    expect(readHandLabel(ben.latest!.you.handLabel)).toBe("Pair of nines");

    expect(await ben.intent({ type: "DISCARD", handNumber: 1, card: "9s" })).toMatchObject({ type: "ACK" });
    await sync(all);
    // Ben has discarded but the host has not, so the street has not changed — yet his own label must already be current.
    expect(ben.latest!.hand!.status).toBe("DISCARD");
    expect(ben.myCards()).toEqual(["9h", "Ac"]);
    expect(readHandLabel(ben.latest!.you.handLabel)).toBeNull();
  });
});

describe("a real hand: the viewer's frames do not leak their cards by size", () => {
  it("a monster and trash hand produce the same per-street frame sizes, never compressed", async () => {
    const monster = await heroFrames(["7c", "7h"]); // a pair of sevens on A K 2 5 9
    const monBoards = [...monster.byStreet.entries()].sort((a, b) => a[0] - b[0]);
    // No frame carrying cards was ever compressed (the D7 invariant). A frame carrying the label is never compressed
    // either; the per-frame byte equality below is the real proof (a compression that depended on the hand would show
    // up as a size difference).
    expect(monster.hero.binaryFramesWithCards).toBe(0);
    // The viewer's view always holds their label at one fixed width, and it still reads as the real made hand.
    const labels = monster.hero.views.map((v) => v.table.you.handLabel).filter((l): l is string => l !== null);
    expect(labels.length).toBeGreaterThan(0);
    expect(new Set(labels.map((l) => l.length)).size).toBe(1);
    expect(readHandLabel(labels.at(-1)!)).toBe("Pair of sevens");
    // Betting happened on all four streets.
    expect(monBoards.map(([b]) => b)).toEqual([0, 3, 4, 5]);

    await Promise.all(open.splice(0).map((c) => c.close()));
    await srv.close();

    const trash = await heroFrames(["Qh", "4s"]); // just a pair of queens — a very different hand
    const trashBoards = [...trash.byStreet.entries()].sort((a, b) => a[0] - b[0]);
    expect(trash.hero.binaryFramesWithCards).toBe(0);

    // Same streets, same number of frames per street, same bytes per frame — the hand is invisible in the sizes.
    expect(trashBoards.map(([b]) => b)).toEqual(monBoards.map(([b]) => b));
    for (let i = 0; i < monBoards.length; i++) expect(trashBoards[i]![1]).toEqual(monBoards[i]![1]);
  });
});
