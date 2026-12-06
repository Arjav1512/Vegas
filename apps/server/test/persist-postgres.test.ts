// The Postgres store against a real database (ADR 0005): runs only when TEST_DATABASE_URL points at a throwaway
// Postgres (a local Docker container, or the CI service). Never point it at Supabase: it drops the vegas schema.
// The schema is built from supabase/migrations, so the migrations themselves are tested; the store connects as the
// vegas_server role, so the grants and policies are tested too.
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { StoredEvent } from "../src/eventlog";
import { PostgresStore } from "../src/persist/postgres";

const URL_ = process.env.TEST_DATABASE_URL;
const MIGRATIONS = join(__dirname, "../../../supabase/migrations");
const key = randomBytes(32);

const ev = (streamId: string, seq: number, type: string, visibility: StoredEvent["visibility"], payload: Record<string, unknown>, seat?: number): StoredEvent => ({
  streamId,
  seq,
  type,
  visibility,
  ...(seat === undefined ? {} : { seat }),
  payload,
  schemaVersion: 1,
  occurredAt: "2026-12-06T12:00:00.000Z",
});

describe.skipIf(!URL_)("Postgres store (TEST_DATABASE_URL)", () => {
  let admin: postgres.Sql;
  let server: postgres.Sql;
  let store: PostgresStore;

  beforeAll(async () => {
    admin = postgres(URL_!, { max: 1, onnotice: () => {} });
    await admin.unsafe("drop schema if exists vegas cascade");
    for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith(".sql")).sort()) await admin.unsafe(readFileSync(join(MIGRATIONS, f), "utf8"));
    // The owner sets this password in the Supabase SQL editor; here a throwaway one for the test database.
    await admin.unsafe("alter role vegas_server with password 'vegas-test-only'");
    const u = new URL(URL_!);
    u.username = "vegas_server";
    u.password = "vegas-test-only";
    server = postgres(u.toString(), { max: 2, onnotice: () => {} });
    store = new PostgresStore(server, key);
  });

  afterAll(async () => {
    await server?.end({ timeout: 2 });
    await admin?.end({ timeout: 2 });
  });

  it("writes a table's batches in transactions and loads them back, private payloads encrypted at rest", async () => {
    const id = "tbl_pgtest1";
    await store.write(id, {
      table: { id, name: "Friday", config: { maxSeats: 6 }, settings: { smallBlind: 1 }, createdAt: "2026-12-06T11:00:00.000Z" },
      invites: [{ tokenHash: "a".repeat(64), tableId: id, expiresAt: Date.parse("2026-12-07T11:00:00.000Z"), revokedAt: null }],
      participants: [{ tableId: id, alias: "sp_host", guestTokenHash: "b".repeat(64), isHost: true }],
    });
    await store.write(id, {
      events: [
        ev(`${id}:session`, 1, "SESSION_STARTED", "PUBLIC", { tableId: id }),
        ev(`${id}:hand:1`, 1, "HOLE_CARDS_DEALT", "SEAT_PRIVATE", { seat: 2, cards: ["Ah", "Kd"] }, 2),
      ],
      snapshot: { handNumber: 1, sessionSeq: 1, state: { v: 1, seats: ["sp_host"] } },
    });
    const [t] = (await store.loadOpen(Date.parse("2026-12-06T12:00:00.000Z"))).filter((x) => x.table.id === id);
    expect(t!.table).toMatchObject({ name: "Friday", config: { maxSeats: 6 } });
    expect(t!.invites[0]).toMatchObject({ tokenHash: "a".repeat(64), revokedAt: null });
    expect(t!.participants[0]).toMatchObject({ alias: "sp_host", isHost: true });
    expect(t!.snapshot).toMatchObject({ handNumber: 1, sessionSeq: 1, state: { seats: ["sp_host"] } });
    const hole = t!.events.find((e) => e.type === "HOLE_CARDS_DEALT")!;
    expect(hole.payload).toEqual({ seat: 2, cards: ["Ah", "Kd"] });
    // At rest: no JSON payload, only ciphertext without the cards in it.
    const [row] = await admin<{ payload: unknown; payload_enc: Uint8Array }[]>`select payload, payload_enc from vegas.events where stream_id = ${`${id}:hand:1`}`;
    expect(row!.payload).toBeNull();
    expect(Buffer.from(row!.payload_enc).toString("latin1")).not.toContain("Ah");
    // A retried batch that had already committed is harmless.
    await store.write(id, { events: [ev(`${id}:session`, 1, "SESSION_STARTED", "PUBLIC", { tableId: id })] });
  });

  it("keeps the event log append-only: the server role cannot change it, and nobody can (trigger)", async () => {
    const id = "tbl_pgtest2";
    await store.write(id, { table: { id, name: "T", config: {}, settings: {}, createdAt: "2026-12-06T11:00:00.000Z" }, events: [ev(`${id}:session`, 1, "SESSION_STARTED", "PUBLIC", {})] });
    await expect(server`update vegas.events set type = 'X' where table_id = ${id}`).rejects.toMatchObject({ code: "42501" });
    await expect(server`delete from vegas.events where table_id = ${id}`).rejects.toMatchObject({ code: "42501" });
    await expect(admin`update vegas.events set type = 'X' where table_id = ${id}`).rejects.toThrow(/append-only/);
    await expect(admin`delete from vegas.events where table_id = ${id}`).rejects.toThrow(/append-only/);
    await expect(admin`truncate vegas.events`).rejects.toThrow(/append-only/);
  });

  it("rejects a private payload stored as plain JSON, and a public one stored encrypted", async () => {
    const id = "tbl_pgtest3";
    await store.write(id, { table: { id, name: "T", config: {}, settings: {}, createdAt: "2026-12-06T11:00:00.000Z" } });
    await expect(
      admin`insert into vegas.events (stream_id, seq, table_id, type, visibility, schema_version, payload, occurred_at)
            values (${`${id}:hand:1`}, 1, ${id}, 'HOLE_CARDS_DEALT', 'SEAT_PRIVATE', 1, ${admin.json({ cards: ["Ah"] })}, now())`,
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      admin`insert into vegas.events (stream_id, seq, table_id, type, visibility, schema_version, payload_enc, occurred_at)
            values (${`${id}:session`}, 1, ${id}, 'SESSION_STARTED', 'PUBLIC', 1, ${Buffer.from([1, 2])}, now())`,
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("loads open tables and recently ended ones, not old ended ones", async () => {
    const make = async (id: string, endedAt?: string) => {
      await store.write(id, { table: { id, name: id, config: {}, settings: {}, createdAt: "2026-12-01T00:00:00.000Z" } });
      if (endedAt) await store.write(id, { endedAt });
    };
    await make("tbl_pgopen");
    await make("tbl_pgrecent", "2026-12-05T00:00:00.000Z");
    await make("tbl_pgold", "2026-10-01T00:00:00.000Z");
    const ids = (await store.loadOpen(Date.parse("2026-12-06T12:00:00.000Z"))).map((t) => t.table.id);
    expect(ids).toContain("tbl_pgopen");
    expect(ids).toContain("tbl_pgrecent");
    expect(ids).not.toContain("tbl_pgold");
  });
});
