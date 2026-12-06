// The Postgres store against a real database (ADR 0005): runs only when TEST_DATABASE_URL points at a throwaway
// Postgres (a local Docker container, or the CI service). Never point it at Supabase: it drops the vegas schema.
// The schema is built from supabase/migrations, so the migrations themselves are tested; the store connects as the
// vegas_server role, so the grants and policies are tested too.
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import type { StoredEvent } from "../src/eventlog";
import { PostgresStore } from "../src/persist/postgres";
import { actorReady, allUntil, createTable, joinTable, sit, startServer, sync, TestClient } from "./helpers";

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
  let serverUrl = "";
  /** A store with its own pool, for a test that closes it (an app closes its store on shutdown). */
  const freshStore = () => new PostgresStore(postgres(serverUrl, { max: 2, onnotice: () => {} }), key);

  beforeAll(async () => {
    admin = postgres(URL_!, { max: 1, onnotice: () => {} });
    await admin.unsafe("drop schema if exists vegas cascade");
    for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith(".sql")).sort()) await admin.unsafe(readFileSync(join(MIGRATIONS, f), "utf8"));
    // The owner sets this password in the Supabase SQL editor; here a throwaway one for the test database.
    await admin.unsafe("alter role vegas_server with password 'vegas-test-only'");
    const u = new URL(URL_!);
    u.username = "vegas_server";
    u.password = "vegas-test-only";
    serverUrl = u.toString();
    server = postgres(serverUrl, { max: 2, onnotice: () => {} });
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

  // pg_dump runs as vegas_backup with --enable-row-security: a table without a read policy for it is dumped with no
  // rows and no error. Any new table in the vegas schema (accounts, lifetime ledger, …) must ship with one.
  it("the backup role can read every row of every vegas table, and nothing else", async () => {
    const id = "tbl_pgbackup";
    await store.write(id, {
      table: { id, name: "B", config: {}, settings: {}, createdAt: "2026-12-06T11:00:00.000Z" },
      invites: [{ tokenHash: "c".repeat(64), tableId: id, expiresAt: Date.parse("2026-12-07T11:00:00.000Z"), revokedAt: null }],
      participants: [{ tableId: id, alias: "sp_b", guestTokenHash: "d".repeat(64), isHost: true }],
      events: [ev(`${id}:session`, 1, "SESSION_STARTED", "PUBLIC", {}), ev(`${id}:hand:1`, 1, "HOLE_CARDS_DEALT", "SEAT_PRIVATE", { cards: ["2c", "7d"] }, 1)],
      snapshot: { handNumber: 0, sessionSeq: 1, state: {} },
    });
    const tables = (await admin<{ name: string }[]>`select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'vegas' and c.relkind in ('r', 'p') order by 1`).map((t) => t.name);
    expect(tables.length).toBeGreaterThanOrEqual(5);

    // Every table: RLS on, and a permissive, unconditional read policy for vegas_backup.
    const missing = await admin<{ name: string }[]>`select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'vegas' and c.relkind in ('r', 'p') and not exists (
        select from pg_policies p where p.schemaname = 'vegas' and p.tablename = c.relname and p.permissive = 'PERMISSIVE'
          and p.cmd in ('SELECT', 'ALL') and p.qual = 'true' and ('vegas_backup' = any (p.roles) or 'public' = any (p.roles)))`;
    expect(missing.map((t) => t.name), "tables with no read policy for vegas_backup").toEqual([]);
    const noRls = await admin<{ name: string }[]>`select tablename as name from pg_tables where schemaname = 'vegas' and not rowsecurity`;
    expect(noRls.map((t) => t.name), "tables without row-level security").toEqual([]);
    // pg_dump also reads sequences (identity and serial columns): it fails without SELECT on them.
    // (pg_class, not information_schema.sequences, which leaves out identity-column sequences.)
    const seqs = await admin<{ name: string }[]>`select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'vegas' and c.relkind = 'S' and not has_table_privilege('vegas_backup', c.oid, 'select')`;
    expect(seqs.map((s) => s.name), "sequences vegas_backup cannot read").toEqual([]);

    // And in practice: logged in as vegas_backup, the row counts match the admin's, table by table; writes are refused.
    await admin.unsafe("alter role vegas_backup with password 'backup-test-only'");
    const u = new URL(URL_!);
    u.username = "vegas_backup";
    u.password = "backup-test-only";
    const backup = postgres(u.toString(), { max: 1, onnotice: () => {} });
    try {
      for (const t of tables) {
        const [a] = await admin.unsafe<{ n: string }[]>(`select count(*) as n from vegas.${t}`);
        const [b] = await backup.unsafe<{ n: string }[]>(`select count(*) as n from vegas.${t}`);
        expect(b!.n, `rows of vegas.${t} visible to vegas_backup`).toBe(a!.n);
      }
      await expect(backup`update vegas.tables set name = 'X' where id = ${id}`).rejects.toMatchObject({ code: "42501" });
      await expect(backup`delete from vegas.invites where table_id = ${id}`).rejects.toMatchObject({ code: "42501" });
    } finally {
      await backup.end({ timeout: 2 });
    }
  });

  it("a whole table survives a restart through Postgres: voided hand, stacks, ledger, seat links", async () => {
    const srv = await startServer(seededRng(5), { store: freshStore() });
    const t = await createTable(srv.base);
    const benToken = await joinTable(srv.base, t.inviteToken, "Ben");
    const host = await TestClient.connect(srv.port, t.tableId, t.hostToken);
    const ben = await TestClient.connect(srv.port, t.tableId, benToken);
    await sit(host, 1, 200, host);
    await sit(ben, 2, 300, host);
    await host.intent({ type: "START" });
    await allUntil([host, ben], (v) => v.handNumber === 1, "hand 1");
    const a = await actorReady([host, ben]);
    await a.act("CALL");
    await sync([host, ben]);
    const before = srv.app.registry.table(t.tableId)!.ledgerSnapshot();
    await host.close();
    await ben.close();
    await srv.close(); // closes this store's pool too

    const store2 = freshStore();
    const srv2 = await startServer(seededRng(6), { store: store2, restore: (await store2.loadOpen(Date.UTC(2026, 11, 2, 20, 0, 0))).filter((x) => x.table.id === t.tableId) });
    const host2 = await TestClient.connect(srv2.port, t.tableId, t.hostToken);
    const ben2 = await TestClient.connect(srv2.port, t.tableId, benToken);
    expect(host2.latest!.paused).toBe(true);
    expect(host2.latest!.seats.slice(0, 2).map((x) => x.player!.stack)).toEqual([200, 300]);
    expect(ben2.latest!.you.seat).toBe(2);
    const after = srv2.app.registry.table(t.tableId)!.ledgerSnapshot();
    expect(after.rows.map((r) => [r.nickname, r.net])).toEqual(before.rows.map((r) => [r.nickname, r.net]));
    // The hole cards dealt in the voided hand are stored, encrypted; the voided hand is recorded.
    const rows = await admin<{ type: string; payload_enc: Uint8Array | null }[]>`select type, payload_enc from vegas.events where table_id = ${t.tableId}`;
    expect(rows.some((r) => r.type === "HOLE_CARDS_DEALT" && r.payload_enc !== null)).toBe(true);
    await srv2.app.registry.settled(t.tableId);
    const voided = await admin`select 1 from vegas.events where table_id = ${t.tableId} and type = 'HAND_VOIDED'`;
    expect(voided.length).toBe(1);
    await host2.close();
    await ben2.close();
    await srv2.close();
  });
});
