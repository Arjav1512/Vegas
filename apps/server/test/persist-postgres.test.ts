// The Postgres store against a real database (ADR 0005): runs only when TEST_DATABASE_URL points at a throwaway
// Postgres (a local Docker container, or the CI service). Never point it at Supabase: it drops the vegas schema.
// The schema is built from supabase/migrations, so the migrations themselves are tested; the store connects as the
// vegas_server role, so the grants and policies are tested too.
import { randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seededRng } from "../../../packages/engine/test-support/seeded-rng";
import { batchBytes, OWN_TRAFFIC } from "../src/bandwidth";
import type { StoredEvent } from "../src/eventlog";
import type { LoadedTable } from "../src/persist/store";
import { LeaseLostError, PgLease } from "../src/persist/lease";
import { PostgresStore } from "../src/persist/postgres";
import { PaymentRejectedError } from "../src/persist/store";
import { startDurable } from "../src/persist/writer";
import { actorReady, allUntil, createTable, joinTable, sit, startServer, sync, TestClient, waitFor } from "./helpers";

const URL_ = process.env.TEST_DATABASE_URL;
const MIGRATIONS = join(__dirname, "../../../supabase/migrations");
const key = randomBytes(32);
/** Lease timings for tests: a crashed holder expires in 1.5 s, renewals and retries every 50-100 ms. */
const FAST = { ttlMs: 1500, renewMs: 100, pollMs: 50, idleRenewMs: 1000, ringMs: 200 };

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

  it("loadOpen loads only open sessions; loadTable brings a recently ended one back on demand, not an old one", async () => {
    const make = async (id: string, endedAt?: string) => {
      await store.write(id, { table: { id, name: id, config: {}, settings: {}, createdAt: "2026-12-01T00:00:00.000Z" } });
      if (endedAt) await store.write(id, { endedAt });
    };
    await make("tbl_pgopen");
    await make("tbl_pgrecent", "2026-12-05T00:00:00.000Z");
    await make("tbl_pgold", "2026-10-01T00:00:00.000Z");
    const now = Date.parse("2026-12-06T12:00:00.000Z");
    const open = (await store.loadOpen(now)).map((t) => t.table.id);
    expect(open).toContain("tbl_pgopen");
    expect(open).not.toContain("tbl_pgrecent"); // ended sessions are not loaded at restart
    expect(open).not.toContain("tbl_pgold");
    // On demand: an open table or one still within the results window loads; an old one does not.
    expect(await store.loadTable("tbl_pgopen", now)).not.toBeNull();
    expect(await store.loadTable("tbl_pgrecent", now)).not.toBeNull();
    expect(await store.loadTable("tbl_pgold", now)).toBeNull();
  });

  it("accounts: seats and hosts point at account rows; a link rewrites the seat token; the server cannot edit accounts", async () => {
    const id = "tbl_pgacct1";
    const host = randomUUID();
    const dee = randomUUID();
    await store.write(id, {
      accounts: [{ id: host }],
      table: { id, name: "A", config: {}, settings: {}, createdAt: "2026-12-06T11:00:00.000Z", hostAccountId: host },
      participants: [
        { tableId: id, alias: "sp_host", guestTokenHash: "e".repeat(64), isHost: true, accountId: host },
        { tableId: id, alias: "sp_dee", guestTokenHash: "f".repeat(64), isHost: false, accountId: null },
      ],
      snapshot: { handNumber: 0, sessionSeq: 1, state: {} },
    });
    // Dee links an account: the row gets the account and a new seat token (the old hash is gone).
    await store.write(id, { accounts: [{ id: dee }], participants: [{ tableId: id, alias: "sp_dee", guestTokenHash: "1".repeat(64), isHost: false, accountId: dee }] });
    const [t] = (await store.loadOpen(Date.parse("2026-12-06T12:00:00.000Z"))).filter((x) => x.table.id === id);
    expect(t!.table.hostAccountId).toBe(host);
    expect(t!.participants.find((p) => p.alias === "sp_dee")).toMatchObject({ accountId: dee, guestTokenHash: "1".repeat(64) });
    // One seat per account per table.
    await expect(store.write(id, { participants: [{ tableId: id, alias: "sp_other", guestTokenHash: "2".repeat(64), isHost: false, accountId: dee }] })).rejects.toMatchObject({ code: "23505" });
    await expect(server`update vegas.accounts set created_at = now() where id = ${host}`).rejects.toMatchObject({ code: "42501" });
    await expect(server`delete from vegas.accounts where id = ${host}`).rejects.toMatchObject({ code: "42501" });
    // Deleting an account (Supabase deletes the user; here the admin) anonymizes: seats and tables lose the id.
    await admin`delete from vegas.accounts where id = ${dee}`;
    const [row] = await admin<{ account_id: string | null }[]>`select account_id from vegas.participants where table_id = ${id} and alias = 'sp_dee'`;
    expect(row!.account_id).toBeNull();
  });

  it("a deleted Supabase user with a still-valid token: their seat is stored as a guest's, the batch isn't stuck (SEC-04)", async () => {
    // Supabase ties vegas.accounts to auth.users; the plain test Postgres has no auth schema, so emulate it here.
    await admin.unsafe("create schema auth; create table auth.users (id uuid primary key)");
    await admin.unsafe("alter table vegas.accounts add constraint zz_test_auth_fk foreign key (id) references auth.users (id) on delete cascade not valid");
    try {
      const id = `tbl_${randomUUID().slice(0, 8)}`;
      const host = randomUUID();
      const deleted = randomUUID(); // never in auth.users: deleted in Supabase
      await admin`insert into auth.users (id) values (${host})`;
      const lines: string[] = [];
      const s = new PostgresStore(server, key, undefined, (l) => lines.push(l));
      await s.write(id, {
        accounts: [{ id: host }],
        table: { id, name: "Deleted", config: {}, settings: {}, createdAt: "2026-12-06T12:00:00.000Z", hostAccountId: host },
        participants: [{ tableId: id, alias: "sp_host", guestTokenHash: randomBytes(32).toString("hex"), isHost: true, accountId: host }],
      });
      await s.write(id, { accounts: [{ id: deleted }], participants: [{ tableId: id, alias: "sp_gone", guestTokenHash: randomBytes(32).toString("hex"), isHost: false, accountId: deleted }] });
      const rows = await admin<{ alias: string; account_id: string | null }[]>`select alias, account_id from vegas.participants where table_id = ${id} order by alias`;
      expect(rows).toEqual([
        { alias: "sp_gone", account_id: null },
        { alias: "sp_host", account_id: host },
      ]);
      expect(lines).toEqual([`[vegas] an account no longer exists; its seat at ${id} is stored as a guest's`]);
    } finally {
      await admin.unsafe("alter table vegas.accounts drop constraint zz_test_auth_fk; drop schema auth cascade");
    }
  });

  it("host status (P5, SEC-07): verified accounts host, vegas.hosts revokes and overrides, the server can't change it", async () => {
    // Supabase's auth.users, emulated: the plain test Postgres has no auth schema (vegas.host_status reads it at run time).
    await admin.unsafe("create schema auth; create table auth.users (id uuid primary key, email_confirmed_at timestamptz, banned_until timestamptz, is_anonymous boolean, deleted_at timestamptz)");
    try {
      const [verified, unverified, banned, revoked, listed, deleted, anonymous] = Array.from({ length: 7 }, () => randomUUID());
      await admin`insert into auth.users (id, email_confirmed_at) values (${verified!}, now()), (${revoked!}, now()), (${deleted!}, now())`;
      await admin`insert into auth.users (id) values (${unverified!}), (${listed!})`;
      await admin`insert into auth.users (id, email_confirmed_at, banned_until) values (${banned!}, now(), now() + interval '1 day')`;
      await admin`insert into auth.users (id, email_confirmed_at, is_anonymous) values (${anonymous!}, now(), true)`;
      await admin`update auth.users set deleted_at = now() where id = ${deleted!}`;
      // The owner's SQL from docs/accounts.md: revoke one, list one with a higher limit.
      await admin`insert into vegas.hosts (account_id, note, revoked_at) values (${revoked!}, 'test', now()) on conflict (account_id) do update set revoked_at = now()`;
      await admin`insert into vegas.hosts (account_id, note, max_open_tables) values (${listed!}, 'test', 4)`;
      expect(await store.hostStatus(verified!)).toEqual({ allowed: true, reason: "verified", maxOpenTables: null });
      expect(await store.hostStatus(unverified!)).toEqual({ allowed: false, reason: "unverified", maxOpenTables: null });
      expect(await store.hostStatus(banned!)).toEqual({ allowed: false, reason: "blocked", maxOpenTables: null });
      expect(await store.hostStatus(anonymous!)).toEqual({ allowed: false, reason: "blocked", maxOpenTables: null });
      expect(await store.hostStatus(revoked!)).toEqual({ allowed: false, reason: "revoked", maxOpenTables: null });
      expect(await store.hostStatus(listed!)).toEqual({ allowed: true, reason: "listed", maxOpenTables: 4 });
      expect(await store.hostStatus(deleted!)).toEqual({ allowed: false, reason: "unknown", maxOpenTables: null });
      expect(await store.hostStatus(randomUUID())).toEqual({ allowed: false, reason: "unknown", maxOpenTables: null });
      // The server only reads: it can't add, lift a revocation or remove anyone.
      await expect(server`insert into vegas.hosts (account_id) values (${unverified!})`).rejects.toMatchObject({ code: "42501" });
      await expect(server`update vegas.hosts set revoked_at = null`).rejects.toMatchObject({ code: "42501" });
      await expect(server`delete from vegas.hosts where account_id = ${revoked!}`).rejects.toMatchObject({ code: "42501" });
      await expect(server`select * from auth.users`).rejects.toMatchObject({ code: "42501" });
      // Nobody but the server may call it.
      const [grants] = await admin<{ server: boolean; public_: boolean }[]>`
        select has_function_privilege('vegas_server', 'vegas.host_status(uuid)', 'execute') as server,
               has_function_privilege('vegas_backup', 'vegas.host_status(uuid)', 'execute') as public_`;
      expect(grants).toEqual({ server: true, public_: false });
    } finally {
      await admin.unsafe("delete from vegas.hosts where note = 'test'; drop schema auth cascade");
    }
  });

  it("hosting allowlist (20261211130000): every account that existed when it ran was added", async () => {
    const early = randomUUID();
    await admin`insert into vegas.accounts (id) values (${early})`;
    const seed = /insert into vegas\.hosts \(account_id, note\)\s+select[\s\S]*?;/.exec(readFileSync(join(MIGRATIONS, "20261211130000_vegas_hosts.sql"), "utf8"))![0];
    await admin.unsafe(seed);
    const [row] = await admin<{ revoked_at: Date | null }[]>`select revoked_at from vegas.hosts where account_id = ${early}`;
    expect(row).toEqual({ revoked_at: null });
  });

  it("bandwidth (P5): the server adds per period and reads the total back as a number; the count never goes down", async () => {
    const period = "2031-01-01"; // a period no other test uses
    expect(await store.addBandwidth(period, 0)).toBe(0);
    expect(await store.addBandwidth(period, 2_500_000_000)).toBe(2_500_000_000);
    expect(await store.addBandwidth(period, 2_000_000_000)).toBe(4_500_000_000); // past 2^31 and 2^32: bigint, as a number
    await expect(server`update vegas.bandwidth_usage set bytes = 0 where period_start = ${period}`).rejects.toMatchObject({ code: "23514" });
    await expect(server`delete from vegas.bandwidth_usage where period_start = ${period}`).rejects.toMatchObject({ code: "42501" });
    expect(await store.addBandwidth("2031-02-01", 7)).toBe(7);
  });

  // The postgres client returns int8 as a string; every read converts it (postgres.ts: accountLedger, settlements).
  // Each assertion below would fail with strings: buyIn is buy-in + rebuys + adjustments, totals.net and paid start
  // from 0 + …, so strings would concatenate ("0-3000000100"), not add. The payments also run the trigger's sum()
  // past 2^31 (owed and paid are bigint in settlement_payment_check).
  it("chip totals past 2^31 are stored and read back as numbers (bigint columns, SEC-04)", async () => {
    const id = `tbl_${randomUUID().slice(0, 8)}`;
    const settlementId = `stl_${randomUUID().slice(0, 8)}`;
    const maya = randomUUID();
    const end = "2026-12-06T22:00:00.000Z";
    const big = 3_000_000_100;
    await store.write(id, {
      accounts: [{ id: maya }],
      table: { id, name: "Big", config: {}, settings: {}, createdAt: "2026-12-06T20:00:00.000Z", hostAccountId: maya },
      participants: [
        { tableId: id, alias: "sp_maya", guestTokenHash: randomBytes(32).toString("hex"), isHost: true, accountId: maya },
        { tableId: id, alias: "sp_raj", guestTokenHash: randomBytes(32).toString("hex"), isHost: false, accountId: null },
      ],
      endedAt: end,
      results: [
        { alias: "sp_maya", nickname: "Maya", buyIn: big, rebuys: big, adjustments: -big, cashOut: 0, net: -big, endedAt: end },
        { alias: "sp_raj", nickname: "Raj", buyIn: 100, rebuys: 0, adjustments: 0, cashOut: big + 100, net: big, endedAt: end },
      ],
      settlements: [{ id: settlementId, fromAlias: "sp_maya", toAlias: "sp_raj", amount: big, createdAt: end }],
    });
    const now = Date.parse("2026-12-07T12:00:00.000Z");
    const before = await store.accountLedger(maya, now);
    expect(before.sessions[0]).toMatchObject({ buyIn: big, net: -big });
    expect(typeof before.sessions[0]!.buyIn).toBe("number");
    expect(before.totals).toMatchObject({ net: -big, youOwe: big });
    // Two payments that together pass 2^31, then one that would overpay by a chip.
    const pay = (pid: string, amount: number) =>
      store.appendPayment(id, { event: { type: "SETTLEMENT_PAYMENT_RECORDED", payload: { paymentId: pid, settlementId, amount, by: "sp_maya", byNickname: "Maya" } }, row: { id: pid, settlementId, amount, reverses: null, recordedBy: "sp_maya", recordedAt: "2026-12-07T10:00:00.000Z" } }, "2026-12-07T10:00:00.000Z");
    await pay("pay_big00001", 2_000_000_000);
    await pay("pay_big00002", 1_000_000_000);
    await expect(pay("pay_big00003", 101)).rejects.toThrow();
    const after = await store.accountLedger(maya, now);
    const s = after.settlements[0]!;
    expect(typeof s.amount).toBe("number");
    expect(s.payments.map((p) => typeof p.amount)).toEqual(["number", "number"]);
    expect(s.paid).toBe(3_000_000_000);
    expect(after.totals).toMatchObject({ net: -big, youOwe: 100 });
  });

  it("lifetime ledger (P4): results, settlements and payments are append-only, add up, and anonymize with the account", async () => {
    const id = "tbl_pgledger1";
    const maya = randomUUID();
    const raj = randomUUID();
    const end = "2026-12-06T22:00:00.000Z";
    await store.write(id, {
      accounts: [{ id: maya }, { id: raj }],
      table: { id, name: "Friday Night", config: {}, settings: { variant: "PLO4", smallBlind: 1, bigBlind: 2 }, createdAt: "2026-12-06T20:00:00.000Z", hostAccountId: maya },
      participants: [
        { tableId: id, alias: "sp_maya", guestTokenHash: "a1".repeat(32), isHost: true, accountId: maya },
        { tableId: id, alias: "sp_raj", guestTokenHash: "a2".repeat(32), isHost: false, accountId: raj },
        { tableId: id, alias: "sp_sam", guestTokenHash: "a3".repeat(32), isHost: false, accountId: null },
      ],
      snapshot: { handNumber: 0, sessionSeq: 1, state: {} },
      events: [ev(`${id}:session`, 1, "SESSION_STARTED", "PUBLIC", {}), ev(`${id}:session`, 2, "SESSION_ENDED", "PUBLIC", {})],
      endedAt: end,
      results: [
        { alias: "sp_maya", nickname: "Maya", buyIn: 200, rebuys: 0, adjustments: 0, cashOut: 60, net: -140, endedAt: end },
        { alias: "sp_raj", nickname: "Raj", buyIn: 200, rebuys: 100, adjustments: 0, cashOut: 400, net: 100, endedAt: end },
        { alias: "sp_sam", nickname: "Sam", buyIn: 100, rebuys: 0, adjustments: 0, cashOut: 140, net: 40, endedAt: end },
      ],
      settlements: [
        { id: "stl_pgmayaraj", fromAlias: "sp_maya", toAlias: "sp_raj", amount: 100, createdAt: end },
        { id: "stl_pgmayasam", fromAlias: "sp_maya", toAlias: "sp_sam", amount: 40, createdAt: end },
      ],
      payments: [{ id: "pay_pgfirst01", settlementId: "stl_pgmayaraj", amount: 60, reverses: null, recordedBy: "sp_raj", recordedAt: "2026-12-06T23:00:00.000Z" }],
    });
    const now = Date.parse("2026-12-07T12:00:00.000Z");
    const ledger = await store.accountLedger(maya, now);
    expect(ledger.sessions).toEqual([{ tableId: id, name: "Friday Night", game: "PLO 1/2", endedAt: end, buyIn: 200, cashOut: 60, net: -140, open: true }]);
    expect(ledger.totals).toEqual({ sessions: 1, net: -140, owedToYou: 0, youOwe: 80 });
    const toRaj = ledger.settlements.find((x) => x.id === "stl_pgmayaraj")!;
    expect(toRaj).toMatchObject({ you: "sp_maya", tableName: "Friday Night", amount: 100, paid: 60, from: { nickname: "Maya", you: true, guest: false }, to: { nickname: "Raj", you: false, guest: false } });
    expect(toRaj.payments).toEqual([{ id: "pay_pgfirst01", amount: 60, at: "2026-12-06T23:00:00.000Z", by: "sp_raj", byNickname: "Raj", reverses: null, reversed: false }]);
    expect(ledger.settlements.find((x) => x.id === "stl_pgmayasam")!.to).toEqual({ nickname: "Sam", you: false, guest: true });
    expect((await store.accountLedger(raj, now)).settlements.map((x) => x.id)).toEqual(["stl_pgmayaraj"]);

    // The database refuses what the server would: overpaying, a reversal that doesn't cancel exactly, edits, deletes.
    const pay = (row: { id: string; amount: number; reverses?: string }) => store.write(id, { payments: [{ settlementId: "stl_pgmayaraj", reverses: null, recordedBy: "sp_maya", recordedAt: "2026-12-07T10:00:00.000Z", ...row }] });
    await expect(pay({ id: "pay_pgtoomuch", amount: 41 })).rejects.toMatchObject({ code: "P0001" });
    await expect(pay({ id: "pay_pgpartrev", amount: -30, reverses: "pay_pgfirst01" })).rejects.toMatchObject({ code: "P0001" });
    await expect(pay({ id: "pay_pgnegativ", amount: -10 })).rejects.toMatchObject({ code: "23514" });
    await expect(server`update vegas.settlement_payments set amount = 100 where id = 'pay_pgfirst01'`).rejects.toMatchObject({ code: "42501" });
    await expect(server`delete from vegas.settlements where id = 'stl_pgmayasam'`).rejects.toMatchObject({ code: "42501" });
    await expect(admin`update vegas.session_results set net = 0 where table_id = ${id}`).rejects.toThrow(/append-only/);
    await expect(admin`delete from vegas.settlement_payments where id = 'pay_pgfirst01'`).rejects.toThrow(/append-only/);

    // A session no longer loaded: the payment event goes on the same stream, numbered after the last one.
    await store.appendPayment(id, { event: { type: "SETTLEMENT_PAYMENT_REVERSED", payload: { paymentId: "pay_pgreverse", settlementId: "stl_pgmayaraj", reverses: "pay_pgfirst01", amount: -60, by: "sp_maya", byNickname: "Maya" } }, row: { id: "pay_pgreverse", settlementId: "stl_pgmayaraj", amount: -60, reverses: "pay_pgfirst01", recordedBy: "sp_maya", recordedAt: "2026-12-07T11:00:00.000Z" } }, "2026-12-07T11:00:00.000Z");
    const [last] = await admin<{ seq: number; type: string }[]>`select seq, type from vegas.events where stream_id = ${id + ":session"} order by seq desc limit 1`;
    expect(last).toEqual({ seq: 3, type: "SETTLEMENT_PAYMENT_REVERSED" });
    // Reversing it again is refused by the database too (the store reports it as a rejected payment).
    await expect(store.appendPayment(id, { event: { type: "SETTLEMENT_PAYMENT_REVERSED", payload: {} }, row: { id: "pay_pgrevtwice", settlementId: "stl_pgmayaraj", amount: -60, reverses: "pay_pgfirst01", recordedBy: "sp_maya", recordedAt: "2026-12-07T11:01:00.000Z" } }, "2026-12-07T11:01:00.000Z")).rejects.toThrow();
    const after = (await store.settlement("stl_pgmayaraj"))!;
    expect(after.payments.map((p) => [p.id, p.amount])).toEqual([
      ["pay_pgfirst01", 60],
      ["pay_pgreverse", -60],
    ]);
    expect((await store.settlementOfPayment("pay_pgreverse"))!.id).toBe("stl_pgmayaraj");

    // Deleting Raj's account anonymizes him in Maya's ledger; his own ledger is empty.
    await admin`delete from vegas.accounts where id = ${raj}`;
    expect((await store.accountLedger(maya, now)).settlements.find((x) => x.id === "stl_pgmayaraj")!.to).toEqual({ nickname: "Raj", you: false, guest: true });
    expect((await store.accountLedger(raj, now)).sessions).toEqual([]);
  });

  it("two payments to one settlement at the same moment that together would overpay: the database lets only one in", async () => {
    const id = "tbl_pgrace01";
    const end = "2026-12-06T22:00:00.000Z";
    await store.write(id, {
      table: { id, name: "Race", config: {}, settings: {}, createdAt: "2026-12-06T20:00:00.000Z" },
      participants: [
        { tableId: id, alias: "sp_ra", guestTokenHash: "b1".repeat(32), isHost: true, accountId: null },
        { tableId: id, alias: "sp_rb", guestTokenHash: "b2".repeat(32), isHost: false, accountId: null },
      ],
      snapshot: { handNumber: 0, sessionSeq: 1, state: {} },
      events: [ev(`${id}:session`, 1, "SESSION_STARTED", "PUBLIC", {})],
      endedAt: end,
      settlements: [{ id: "stl_pgrace001", fromAlias: "sp_ra", toAlias: "sp_rb", amount: 40, createdAt: end }],
    });
    const insert = (tx: postgres.TransactionSql, pid: string) =>
      tx`insert into vegas.settlement_payments (id, settlement_id, table_id, amount, reverses, recorded_by, recorded_at)
         values (${pid}, 'stl_pgrace001', ${id}, 30, null, 'sp_ra', now())`;
    // Two connections as the game server, at the default isolation level (READ COMMITTED). The first inserts and
    // holds its transaction open; the second's insert starts meanwhile and waits on the settlement's lock. Once the
    // first commits, the second sees its 30 chips and is refused: 30 + 30 would pass the 40 owed.
    const a = postgres(serverUrl, { max: 1, onnotice: () => {} });
    const b = postgres(serverUrl, { max: 1, onnotice: () => {} });
    try {
      let inserted!: () => void;
      const firstIn = new Promise<void>((resolve) => (inserted = resolve));
      let release!: () => void;
      const hold = new Promise<void>((resolve) => (release = resolve));
      const first = a.begin(async (tx) => {
        await insert(tx, "pay_pgrace0001");
        inserted();
        await hold;
      });
      await firstIn;
      const second = b.begin((tx) => insert(tx, "pay_pgrace0002"));
      // The second is waiting on the lock, not refused yet: it can only decide once the first has committed.
      const early = await Promise.race([second.then(() => "done", () => "done"), new Promise((r) => setTimeout(() => r("waiting"), 300))]);
      expect(early).toBe("waiting");
      release();
      const [one, two] = await Promise.allSettled([first, second]);
      expect(one.status).toBe("fulfilled");
      expect(two).toMatchObject({ status: "rejected", reason: { code: "P0001" } });
      const rows = await admin<{ id: string; amount: number }[]>`select id, amount::int as amount from vegas.settlement_payments where settlement_id = 'stl_pgrace001'`;
      expect(rows).toEqual([{ id: "pay_pgrace0001", amount: 30 }]);

      // The same through the store's append for sessions no longer loaded (the lifetime ledger): one of two lands.
      const append = (pid: string) =>
        store.appendPayment(id, { event: { type: "SETTLEMENT_PAYMENT_RECORDED", payload: { paymentId: pid, settlementId: "stl_pgrace001", amount: 10, by: "sp_rb", byNickname: "B" } }, row: { id: pid, settlementId: "stl_pgrace001", amount: 10, reverses: null, recordedBy: "sp_rb", recordedAt: "2026-12-07T10:00:00.000Z" } }, "2026-12-07T10:00:00.000Z");
      const both = await Promise.allSettled([append("pay_pgrace0003"), append("pay_pgrace0004")]);
      expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
      expect(both.find((r) => r.status === "rejected")).toMatchObject({ reason: expect.any(PaymentRejectedError) });
      const [sum] = await admin<{ total: number }[]>`select sum(amount)::int as total from vegas.settlement_payments where settlement_id = 'stl_pgrace001'`;
      expect(sum!.total).toBe(40);
    } finally {
      await a.end({ timeout: 2 });
      await b.end({ timeout: 2 });
    }
  });

  it("the payment check refuses to run outside READ COMMITTED (20261210120000), so a race can never overpay", async () => {
    const id = "tbl_pgiso001";
    const end = "2026-12-06T22:00:00.000Z";
    await store.write(id, {
      table: { id, name: "Isolation", config: {}, settings: {}, createdAt: "2026-12-06T20:00:00.000Z" },
      participants: [
        { tableId: id, alias: "sp_ia", guestTokenHash: "c1".repeat(32), isHost: true, accountId: null },
        { tableId: id, alias: "sp_ib", guestTokenHash: "c2".repeat(32), isHost: false, accountId: null },
      ],
      snapshot: { handNumber: 0, sessionSeq: 1, state: {} },
      events: [ev(`${id}:session`, 1, "SESSION_STARTED", "PUBLIC", {})],
      endedAt: end,
      settlements: [{ id: "stl_pgiso0001", fromAlias: "sp_ia", toAlias: "sp_ib", amount: 40, createdAt: end }],
    });
    const insert = (tx: postgres.TransactionSql, pid: string) =>
      tx`insert into vegas.settlement_payments (id, settlement_id, table_id, amount, reverses, recorded_by, recorded_at)
         values (${pid}, 'stl_pgiso0001', ${id}, 10, null, 'sp_ia', now())`;
    // As the game server: REPEATABLE READ and SERIALIZABLE are refused (SQLSTATE 25000), with a message that says why.
    await expect(server.begin("isolation level repeatable read", (tx) => insert(tx, "pay_pgiso0001"))).rejects.toMatchObject({ code: "25000", message: "settlement payments must be written at READ COMMITTED, not REPEATABLE READ" });
    await expect(server.begin("isolation level serializable", (tx) => insert(tx, "pay_pgiso0002"))).rejects.toMatchObject({ code: "25000", message: "settlement payments must be written at READ COMMITTED, not SERIALIZABLE" });
    // The default (READ COMMITTED), and saying so explicitly, both work.
    await server.begin((tx) => insert(tx, "pay_pgiso0003"));
    await server.begin("isolation level read committed", (tx) => insert(tx, "pay_pgiso0004"));
    const rows = await admin<{ id: string }[]>`select id from vegas.settlement_payments where settlement_id = 'stl_pgiso0001' order by id`;
    expect(rows.map((r) => r.id)).toEqual(["pay_pgiso0003", "pay_pgiso0004"]);
    // The store's own writes run at the default: a payment through it still lands.
    await store.write(id, { payments: [{ id: "pay_pgiso0005", settlementId: "stl_pgiso0001", amount: 10, reverses: null, recordedBy: "sp_ib", recordedAt: "2026-12-07T10:00:00.000Z" }] });
    const [sum] = await admin<{ total: number }[]>`select sum(amount)::int as total from vegas.settlement_payments where settlement_id = 'stl_pgiso0001'`;
    expect(sum!.total).toBe(30);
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

  it("counts the real size of each batch it writes for the bandwidth guard", async () => {
    const id = "tbl_pgown1";
    const own = new PostgresStore(server, key);
    const create = { table: { id, name: "O", config: {}, settings: {}, createdAt: "2026-12-06T11:00:00.000Z" } };
    await own.write(id, create);
    expect(own.takeOwnTraffic()).toBe(batchBytes(create)); // the table row is a write too, and now counted
    const batch = {
      events: [
        ev(`${id}:hand:1`, 1, "HAND_STARTED", "PUBLIC", {}),
        ...[1, 2, 3].map((seat) => ev(`${id}:hand:1`, 1 + seat, "HOLE_CARDS_DEALT", "SEAT_PRIVATE", { seat, cards: ["Ah", "Kd"] }, seat)),
        ev(`${id}:hand:1`, 5, "ACTION_TAKEN", "PUBLIC", {}),
      ],
    };
    await own.write(id, batch);
    expect(own.takeOwnTraffic()).toBe(batchBytes(batch));
    expect(own.takeOwnTraffic()).toBe(0);
    await own.addBandwidth("2026-01-01", 1);
    expect(own.takeOwnTraffic()).toBe(OWN_TRAFFIC.bandwidthFlush);
  });

  // ---------------------------------------------------------------- one writer at a time (deploys)

  it("one writer: a second server waits, and a replaced server can no longer write (the fence)", async () => {
    const id = "tbl_pglease1";
    const a = new PgLease(server, { timings: FAST });
    const b = new PgLease(server, { timings: FAST });
    const storeA = new PostgresStore(server, key, a.holder);
    const storeB = new PostgresStore(server, key, b.holder);
    expect(await a.tryAcquire()).toBe(true);
    expect(await b.tryAcquire()).toBe(false);
    await storeA.write(id, { table: { id, name: "L", config: {}, settings: {}, createdAt: "2026-12-06T11:00:00.000Z" } });
    await expect(storeB.write(id, { events: [ev(`${id}:session`, 1, "SESSION_STARTED", "PUBLIC", {})] })).rejects.toBeInstanceOf(LeaseLostError);
    await a.release();
    expect(await b.tryAcquire()).toBe(true);
    await expect(storeA.write(id, { events: [ev(`${id}:session`, 1, "SESSION_STARTED", "PUBLIC", {})] })).rejects.toBeInstanceOf(LeaseLostError);
    await storeB.write(id, { events: [ev(`${id}:session`, 1, "SESSION_STARTED", "PUBLIC", {})] });
    const rows = await admin`select 1 from vegas.events where table_id = ${id}`;
    expect(rows.length).toBe(1);
    await b.release();
  });

  it("a crashed holder is replaced once its lease expires, and then finds out it was replaced", async () => {
    const a = new PgLease(server, { timings: FAST });
    const b = new PgLease(server, { timings: FAST });
    expect(await a.tryAcquire()).toBe(true); // a never renews: it has "crashed"
    const t0 = Date.now();
    await b.acquire(new Promise(() => {}));
    expect(Date.now() - t0).toBeGreaterThanOrEqual(1000);
    let lost = false;
    a.start({ onTakeover: () => {}, onLost: () => (lost = true) });
    await waitFor(() => lost, "the old holder to find out", 3000); // a condition, not a 300 ms sleep (QA-15)
    await b.release();
  });

  it("a development server never takes over: it waits for a free lease even when players reach it", async () => {
    const live = new PgLease(server, { timings: FAST });
    expect(await live.tryAcquire()).toBe(true);
    let tookOver = false;
    live.start({ onTakeover: () => (tookOver = true), onLost: () => {} });
    const laptop = new PgLease(server, { timings: FAST });
    let acquired = false;
    const waiting = laptop.acquire(Promise.resolve(), false).then(() => void (acquired = true), () => {});
    // Something must NOT happen, so this one needs a window: ten of the laptop's lease polls (QA-15).
    await new Promise((r) => setTimeout(r, 10 * FAST.pollMs));
    expect(tookOver).toBe(false);
    expect(acquired).toBe(false);
    const [row] = await admin<{ takeover_by: string | null }[]>`select takeover_by from vegas.server_lease`;
    expect(row!.takeover_by).toBeNull();
    laptop.stop();
    await waiting; // a try still in flight could take the lease the moment it's free
    await live.release();
  });

  describe("an idle holder (no table open) renews less often", () => {
    /** Idle renewals every 5 s, so a handover that waited for one would fail these tests' time limits. */
    const SLOW = { ttlMs: 8000, renewMs: 100, pollMs: 50, idleRenewMs: 5000, ringMs: 200 };
    const holder = async (sql: postgres.Sql, idle: () => boolean, timings = SLOW) => {
      let renewals = 0;
      let takeoverAt = 0;
      const lease = new PgLease(sql, { timings, idle, onRenewal: () => (renewals += 1) });
      expect(await lease.tryAcquire()).toBe(true);
      lease.start({ onTakeover: () => (takeoverAt = Date.now()), onLost: () => {} });
      return { lease, renewals: () => renewals, takeoverAt: () => takeoverAt };
    };
    /** No renewal for ten of the normal intervals: the holder is at the idle pace. (Something must NOT happen: a window.) */
    const settledAtIdlePace = async (h: { renewals: () => number }, windows = 20) => {
      for (let i = 0; i < windows; i++) {
        const before = h.renewals();
        await new Promise((r) => setTimeout(r, 10 * SLOW.renewMs));
        if (h.renewals() === before) return true;
      }
      return false;
    };

    it("slows down once its own ring comes back, and a server that asks is heard at once", async () => {
      const a = await holder(server, () => true);
      expect(await settledAtIdlePace(a)).toBe(true);
      const b = new PgLease(server, { timings: SLOW });
      const t0 = Date.now();
      const got = b.acquire(Promise.resolve()); // players are already there
      await waitFor(() => a.takeoverAt() > 0, "the idle holder to hear the request", 2000);
      expect(a.takeoverAt() - t0).toBeLessThan(1000);
      await a.lease.release();
      await got;
      await b.release();
    });

    it("keeps the normal pace while another server waits, even one that never asks", async () => {
      const a = await holder(server, () => true);
      expect(await settledAtIdlePace(a)).toBe(true);
      const b = new PgLease(server, { timings: SLOW });
      const waiting = b.acquire(new Promise(() => {})).catch(() => {});
      const before = a.renewals();
      await waitFor(() => a.renewals() >= before + 8, "renewals at the normal pace", 3000);
      expect(a.takeoverAt()).toBe(0);
      b.stop();
      await waiting; // a try still in flight could take the lease the moment it's free
      await a.lease.release();
    });

    it("never slows down with a table open, or when its ring isn't heard (a pooler that drops notifications)", async () => {
      const a = await holder(server, () => false);
      expect(await settledAtIdlePace(a, 3)).toBe(false);
      await a.lease.release();
      const deaf = new Proxy(server, {
        get: (t, k, r) => (k === "listen" ? async () => ({ unlisten: async () => {} }) : (Reflect.get(t, k, r) as unknown)),
      });
      const b = await holder(deaf, () => true);
      expect(await settledAtIdlePace(b, 3)).toBe(false);
      await b.lease.release();
    }, 20_000); // two windows of three seconds in which nothing may slow down

    it("still hears a request after the bell's connection was lost", async () => {
      const a = await holder(server, () => true, { ...SLOW, idleRenewMs: 1000 });
      const pace = async () => {
        const before = a.renewals();
        await new Promise((r) => setTimeout(r, 900));
        return a.renewals() - before;
      };
      let n = await pace();
      for (let i = 0; i < 10 && n > 1; i++) n = await pace();
      expect(n).toBeLessThanOrEqual(1);
      await admin`select pg_terminate_backend(pid) from pg_stat_activity where usename = 'vegas_server' and query ilike 'listen%'`;
      // Until it listens again (postgres.js reconnects by itself) its own ring goes unheard and it renews at the normal pace.
      const b = new PgLease(server, { timings: SLOW });
      const got = b.acquire(Promise.resolve());
      await waitFor(() => a.takeoverAt() > 0, "the request after a lost bell", 3000);
      await a.lease.release();
      await got;
      await b.release();
    }, 30_000);
  });

  it("a deploy mid-session: the new server waits, takes over when players arrive, and has everything the old one stored", async () => {
    const lost: string[] = [];
    const now = () => Date.UTC(2026, 11, 2, 20, 0, 0);
    const mk = (name: string) => startDurable(postgres(serverUrl, { max: 3, onnotice: () => {} }), key, { logger: () => {}, onLost: () => lost.push(name), timings: FAST, now });

    // Earlier tests' tables (some with synthetic snapshots) stay out of this one.
    const earlier = new Set((await admin<{ id: string }[]>`select id from vegas.tables`).map((r) => r.id));
    const own = (p: Promise<readonly LoadedTable[]>) => p.then((ts) => ts.filter((x) => !earlier.has(x.table.id)));

    // The old server, holding the lease, with a game in progress.
    const dA = mk("old");
    const srvA = await startServer(seededRng(5), { store: dA.store, restore: own(dA.restore), deps: { onDemand: dA.onDemand } });
    dA.attach(srvA.app);
    await dA.restore;
    const t = await createTable(srvA.base);
    const benToken = await joinTable(srvA.base, t.inviteToken, "Ben");
    const host = await TestClient.connect(srvA.port, t.tableId, t.hostToken);
    const ben = await TestClient.connect(srvA.port, t.tableId, benToken);
    await sit(host, 1, 200, host);
    await sit(ben, 2, 300, host);
    await host.intent({ type: "START" });
    await allUntil([host, ben], (v) => v.handNumber === 1, "hand 1");

    // The new server starts (Render: new instance up, traffic switched, old one still serving its sockets).
    const dB = mk("new");
    const srvB = await startServer(seededRng(6), { store: dB.store, restore: own(dB.restore), deps: { onDemand: dB.onDemand } });
    dB.attach(srvB.app);
    expect((await fetch(`${srvB.base}/api/health`)).status).toBe(200);

    // Play continues on the old server after the new one started: hand 1 closes, hand 2 begins.
    const a = await actorReady([host, ben]);
    await a.act("FOLD");
    srvA.time.advance(5_000);
    await allUntil([host, ben], (v) => v.handNumber === 2 && v.hand !== null, "hand 2");
    const closed = srvA.app.registry.table(t.tableId)!.ledgerSnapshot();
    expect(closed.hands).toBe(1);

    // A player reaches the new server: it asks for a handover; the old server stores everything and lets go.
    const codes: number[] = [];
    host.ws.once("close", (c) => codes.push(c));
    ben.ws.once("close", (c) => codes.push(c));
    const host2 = await TestClient.connect(srvB.port, t.tableId, t.hostToken);
    expect(codes).toEqual([1012, 1012]);
    expect((await fetch(`${srvA.base}/api/health`)).status).toBe(503);

    // The new server has hand 1's result (stored after it started); hand 2 was in progress, so it is voided.
    expect(host2.latest!.paused).toBe(true);
    expect(host2.latest!.hand).toBeNull();
    const after = srvB.app.registry.table(t.tableId)!.ledgerSnapshot();
    expect(after.hands).toBe(1);
    expect(after.rows.map((r) => [r.nickname, r.stack, r.net])).toEqual(closed.rows.map((r) => [r.nickname, r.stack, r.net]));
    await srvB.app.registry.settled(t.tableId);
    const voided = await admin<{ payload: { handNumber: number } }[]>`select payload from vegas.events where table_id = ${t.tableId} and type = 'HAND_VOIDED'`;
    expect(voided.map((v) => v.payload.handNumber)).toEqual([2]);
    expect(lost).toEqual([]);

    await host2.close();
    await host.close();
    await ben.close();
    await dB.shutdown();
    await dA.shutdown();
  });
});
