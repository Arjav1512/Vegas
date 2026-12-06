// Step 4: PLO4, Pineapple and Double Board Omaha at the table (game-rules.md §9, §14; PRD ENG variants).
import { afterEach, describe, expect, it } from "vitest";
import { rngForDecks, stackedDeck } from "../../../packages/engine/test-support/decks";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import type { Rng } from "@vegas/engine";
import type { VariantKind } from "@vegas/protocol";
import { actorReady, allUntil, createTable, get, joinTable, passive, sit, startServer, sync, TestClient, type TestServer } from "./helpers";

let srv: TestServer;
const open: TestClient[] = [];
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open.length = 0;
  await srv.close();
});

async function seated(variant: VariantKind | undefined, names: string[], rng?: Rng) {
  srv = await startServer(rng);
  const t = await createTable(srv.base, variant ? { variant } : {});
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  const others: TestClient[] = [];
  for (const n of names) others.push(await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, n)));
  open.push(host, ...others);
  await sit(host, 1, 200, host);
  for (let i = 0; i < others.length; i++) await sit(others[i]!, i + 2, 200, host);
  return { t, host, others, all: [host, ...others] };
}

describe("choosing the game", () => {
  it("at table creation (shown in the invite preview), and in Game settings for the next hand", async () => {
    const { t, host, all } = await seated("PLO4", ["Ben"]);
    expect((await get(srv.base, `/api/invites/${t.inviteToken}`)).body).toMatchObject({ variant: "PLO4" });
    expect(host.latest!.config.variant).toBe("PLO4");
    expect(host.latest!.availableVariants).toEqual(["NLHE", "PLO4", "PIN", "DBO"]);
    await host.intent({ type: "START" });
    await allUntil(all, (v) => v.hand !== null, "hand");
    expect(host.myCards()).toHaveLength(4);
    // Pot-limit: the button (small blind) can raise to at most 6 heads-up at 1/2.
    const a = await actorReady(all);
    expect(a.latest!.legal!.raise).toMatchObject({ max: 6 });
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { variant: "NLHE" } })).toMatchObject({ type: "ACK" });
    expect(host.latest!.hand!.variant).toBe("PLO4");
    while (host.latest!.hand?.status === "BETTING") await passive(all, "fold");
    srv.time.advance(15_000);
    await allUntil(all, (v) => v.handNumber === 2, "hand 2");
    await sync(all);
    expect(host.latest!.hand!.variant).toBe("NLHE");
    expect(host.myCards()).toHaveLength(2);
  });

  it("the 7-2 bounty never applies to Omaha games", async () => {
    const { t, host } = await seated("DBO", ["Ben"]);
    await host.intent({ type: "UPDATE_SETTINGS", settings: { bounty72: 20 } });
    await host.intent({ type: "START" });
    await host.until(() => host.latest!.hand !== null, "hand");
    const started = srv.log.read(`${t.tableId}:hand:1`).find((e) => e.type === "HAND_STARTED")!.payload as { modifiers: Record<string, unknown> };
    expect(started.modifiers.bounty72).toBe(0);
  });
});

describe("Pineapple", () => {
  it("after preflop everyone discards one card in private; the timer discards the third card dealt", async () => {
    const deck = stackedDeck({ seats: [1, 2], button: 1, holeCards: 3, holes: { 2: ["7h", "2c", "Ks"], 1: ["9s", "4h", "3c"] } });
    const { host, others, all } = await seated("PIN", ["Ben"], rngForDecks([deck], seededRng(1)));
    const [ben] = others as [TestClient];
    await host.intent({ type: "START" });
    await allUntil(all, (v) => v.hand !== null, "hand");
    expect(host.myCards()).toHaveLength(3);
    let a = await actorReady(all);
    await a.act("CALL");
    a = await actorReady(all);
    await a.act("CHECK");
    await allUntil(all, (v) => v.hand!.status === "DISCARD", "discard step");
    expect(host.latest!.discard!.waiting).toEqual([1, 2]);
    expect(host.latest!.discard!.deadline - srv.time.now()).toBe(30_000);
    expect(ben.latest!.you.discardPending).toBe(true);
    expect(await ben.intent({ type: "DISCARD", handNumber: 1, card: "9s" })).toMatchObject({ type: "REJECT" }); // not his card
    expect(await ben.intent({ type: "DISCARD", handNumber: 1, card: "Ks" })).toMatchObject({ type: "ACK" });
    await host.until(() => host.latest!.hand!.seats.find((s) => s.seat === 2)!.hasDiscarded, "Ben is done");
    expect(JSON.stringify(host.latest)).not.toContain('"Ks"'); // never which card
    expect(ben.latest!.hand!.seats.find((s) => s.seat === 2)!.discarded).toBe("Ks");
    expect(ben.myCards()).toEqual(["7h", "2c"]);
    expect(ben.latest!.you.discardPending).toBe(false);
    srv.time.advance(30_000); // Host does not choose: the third card dealt goes
    await allUntil(all, (v) => v.hand!.street === "FLOP" && v.hand!.status === "BETTING", "flop");
    expect(host.myCards()).toEqual(["9s", "4h"]);
    expect(host.latest!.discard).toBeNull();
  });
});

describe("Double Board Omaha", () => {
  it("two boards; each player's own hand label names both boards", async () => {
    const { host, all } = await seated("DBO", ["Ben"]);
    await host.intent({ type: "START" });
    let a = await actorReady(all);
    await a.act("CALL");
    a = await actorReady(all);
    await a.act("CHECK");
    await allUntil(all, (v) => v.hand!.street === "FLOP", "flop");
    expect(host.latest!.hand!.boards.map((b) => b.length)).toEqual([3, 3]);
    expect(host.latest!.you.handLabel).toMatch(/^Board 1: .+ · Board 2: .+$/);
    // One best five per board, each exactly two of your cards and three of that board (Omaha).
    const v = host.latest!;
    const mine = v.hand!.seats.find((s) => s.seat === v.you.seat)!.cards!;
    expect(v.you.handBest).toHaveLength(2);
    v.you.handBest!.forEach((five, i) => {
      expect(five!.filter((c) => mine.includes(c))).toHaveLength(2);
      expect(five!.filter((c) => v.hand!.boards[i]!.includes(c))).toHaveLength(3);
    });
  });
});
