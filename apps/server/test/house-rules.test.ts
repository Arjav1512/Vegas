// Which house rules each game has (pilot feedback, 2026-12-21; game-rules.md §15.1, §15.3): run it twice is not played
// in Double Board Omaha, and the 7-2 bounty only in No-Limit Hold'em. The server refuses them for the other games, turns
// them off when the game changes to one without them, and never applies them there, even on a table saved before.
import { afterEach, describe, expect, it } from "vitest";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import type { VariantKind } from "@vegas/protocol";
import { MemoryStore } from "../src/persist/store";
import { actorReady, allUntil, createTable, joinTable, post, sit, startServer, sync, TABLE, TestClient, type TestServer } from "./helpers";

const servers: TestServer[] = [];
const clients: TestClient[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
  for (const s of servers.splice(0)) await s.close().catch(() => {});
});

async function boot(store?: MemoryStore, restore = false): Promise<TestServer> {
  const srv = await startServer(seededRng(4), store ? { store, ...(restore ? { restore: await store.loadOpen(Date.UTC(2026, 11, 2, 20, 0, 0)) } : {}) } : {});
  servers.push(srv);
  return srv;
}

async function table(srv: TestServer, variant: VariantKind) {
  const t = await createTable(srv.base, { variant });
  const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
  const ben = await TestClient.connect(srv.port, t.tableId, await joinTable(srv.base, t.inviteToken, "Ben"));
  clients.push(host, ben);
  await sit(host, 1, 200, host);
  await sit(ben, 2, 200, host);
  return { t, host, ben };
}

function modifiers(srv: TestServer, tableId: string, hand: number): Record<string, unknown> {
  const e = srv.log.read(`${tableId}:hand:${hand}`).find((x) => x.type === "HAND_STARTED")!;
  return (e.payload as { modifiers: Record<string, unknown> }).modifiers;
}

describe("run it twice is not played in Double Board Omaha", () => {
  it("is refused for a Double Board table", async () => {
    const srv = await boot();
    const { host } = await table(srv, "DBO");
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { runItTwice: true } })).toMatchObject({ type: "REJECT", code: "VALIDATION", message: "Run it twice isn't played in Double Board Omaha." });
    expect(host.latest!.config.runItTwice).toBe(false);
  });

  it("is refused when the game and run it twice are asked for together", async () => {
    const srv = await boot();
    const { host } = await table(srv, "NLHE");
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { variant: "DBO", runItTwice: true } })).toMatchObject({ type: "REJECT", code: "VALIDATION" });
    expect(host.latest!.config.variant).toBe("NLHE");
  });

  it("is refused on Create table", async () => {
    const srv = await boot();
    const r = await post(srv.base, "/api/tables", { ...TABLE, variant: "DBO", settings: { runItTwice: true } });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ error: { code: "VALIDATION", message: "Run it twice isn't played in Double Board Omaha." } });
  });

  it("turns off when the game changes to Double Board, and stays off when it changes back", async () => {
    const srv = await boot();
    const { t, host } = await table(srv, "NLHE");
    await host.intent({ type: "UPDATE_SETTINGS", settings: { runItTwice: true } });
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { variant: "DBO" } })).toMatchObject({ type: "ACK" });
    expect(host.latest!.config).toMatchObject({ variant: "DBO", runItTwice: false });
    await host.intent({ type: "START" });
    await host.until(() => host.latest!.hand !== null, "hand");
    expect(modifiers(srv, t.tableId, 1).ritAllowed).toBe(false);
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { variant: "NLHE" } })).toMatchObject({ type: "ACK" });
    expect(host.latest!.pendingSettings).toMatchObject({ variant: "NLHE" });
    expect(host.latest!.pendingSettings).not.toHaveProperty("runItTwice", true);
  });

  it("other games keep it", async () => {
    const srv = await boot();
    for (const variant of ["NLHE", "PLO4", "PIN"] as const) {
      const { host } = await table(srv, variant);
      expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { runItTwice: true } })).toMatchObject({ type: "ACK" });
    }
  });
});

describe("run it twice is never offered on two boards (owner, 2026-12-21)", () => {
  /** A bomb pot (on two boards or one) with run it twice on; both players all in on the flop. */
  async function bombAllIn(variant: VariantKind, doubleBoard: boolean) {
    const srv = await boot();
    const { t, host, ben } = await table(srv, variant);
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { runItTwice: true, bombPotDoubleBoard: doubleBoard } })).toMatchObject({ type: "ACK" });
    await host.intent({ type: "TRIGGER_BOMB_POT", on: true });
    await host.intent({ type: "START" });
    const all = [host, ben];
    await allUntil(all, (v) => v.hand?.street === "FLOP", "bomb pot flop");
    expect(host.latest!.hand!.boards).toHaveLength(doubleBoard ? 2 : 1);
    // All in: the most each may raise (pot limit in Omaha) until nobody can bet.
    for (let i = 0; i < 12 && host.latest!.hand!.status === "BETTING"; i++) {
      const p = await actorReady(all);
      const raise = p.latest!.legal!.raise;
      await (raise ? p.act(p.latest!.legal!.canCheck ? "BET" : "RAISE", raise.max) : p.act("CALL"));
      await sync(all);
    }
    expect(host.latest!.hand!.seats.every((x) => x.allIn)).toBe(true);
    return { srv, t, host, all };
  }

  for (const variant of ["NLHE", "PLO4"] as const) {
    it(`a double-board bomb pot in ${variant}: no vote, and a vote is refused`, async () => {
      const { srv, t, host, all } = await bombAllIn(variant, true);
      expect(modifiers(srv, t.tableId, 1)).toMatchObject({ boards: 2, ritAllowed: false });
      expect(host.latest!.hand!.status).not.toBe("RIT_DECISION");
      expect(host.latest!.rit).toBeNull();
      expect(host.latest!.you.ritPending).toBeFalsy();
      expect(await host.intent({ type: "RIT_VOTE", handNumber: 1, vote: true })).toMatchObject({ type: "REJECT" });
      await allUntil(all, (v) => v.hand!.status === "RUNOUT" || v.hand!.status === "POST_HAND" || v.hand!.status === "SHOWDOWN", "one run");
    });
  }

  it("a bomb pot on one board still asks", async () => {
    const { host } = await bombAllIn("NLHE", false);
    expect(host.latest!.hand!.status).toBe("RIT_DECISION");
  });
});

describe("the 7-2 bounty is played only in No-Limit Hold'em", () => {
  it("is refused in every other game", async () => {
    const srv = await boot();
    for (const variant of ["PLO4", "PIN", "DBO"] as const) {
      const { host } = await table(srv, variant);
      expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { bounty72: 20 } }), variant).toMatchObject({ type: "REJECT", code: "VALIDATION", message: "The 7-2 bounty is played only in No-Limit Hold'em." });
      expect(host.latest!.config.bounty72).toBe(0);
      const r = await post(srv.base, "/api/tables", { ...TABLE, variant, settings: { bounty72: 20 } });
      expect(r.status, variant).toBe(400);
    }
  });

  it("turns off when the game changes from Hold'em", async () => {
    const srv = await boot();
    const { t, host } = await table(srv, "NLHE");
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { bounty72: 20 } })).toMatchObject({ type: "ACK" });
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { variant: "PIN" } })).toMatchObject({ type: "ACK" });
    expect(host.latest!.config).toMatchObject({ variant: "PIN", bounty72: 0 });
    await host.intent({ type: "START" });
    await host.until(() => host.latest!.hand !== null, "hand");
    expect(modifiers(srv, t.tableId, 1).bounty72).toBe(0);
  });
});

describe("a table saved before these rules", () => {
  it("never offers them, and turns them off with the host's next change", async () => {
    const store = new MemoryStore();
    const srv = await boot(store);
    const { t } = await table(srv, "NLHE");
    // Saved with the rules on in Double Board, as the server allowed before 2026-12-21.
    const saved = store.tables.get(t.tableId)!;
    const state = saved.snapshot!.state as { settings: Record<string, unknown> };
    state.settings = { ...state.settings, variant: "DBO", runItTwice: true, bounty72: 20 };
    await Promise.all(clients.splice(0).map((c) => c.close()));
    await srv.close();
    servers.splice(0);
    const srv2 = await boot(store, true);
    const host = await TestClient.connect(srv2.port, t.tableId, t.hostToken);
    clients.push(host);
    await host.until(() => host.latest !== null, "view");
    expect(host.latest!.config).toMatchObject({ variant: "DBO", runItTwice: false, bounty72: 0 });
    await host.intent({ type: "RESUME" }).catch(() => undefined);
    await host.intent({ type: "START" }).catch(() => undefined);
    await host.until(() => host.latest!.hand !== null, "hand");
    expect(modifiers(srv2, t.tableId, host.latest!.handNumber)).toMatchObject({ ritAllowed: false, bounty72: 0 });
    // Any other change still saves.
    expect(await host.intent({ type: "UPDATE_SETTINGS", settings: { rabbitHunt: true } })).toMatchObject({ type: "ACK" });
  });
});
