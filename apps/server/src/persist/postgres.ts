/**
 * Store on Supabase Postgres (ADR 0005, TD-005/007/022). The game server connects directly (the Data API is off) as
 * the `vegas_server` role. Every batch is one transaction. PUBLIC event payloads are stored as JSON; private ones
 * (SEAT_PRIVATE, SYSTEM_RESTRICTED) only as AES-256-GCM ciphertext (crypto.ts, TD-014).
 */
import postgres from "postgres";
import { OWN_TRAFFIC } from "../bandwidth";
import type { StoredEvent } from "../eventlog";
import { decryptPayload, encryptPayload } from "./crypto";
import { LeaseLostError } from "./lease";
import type { AccountLedger } from "@vegas/protocol";
import { SCHEMA_VERSION } from "../eventlog";
import { buildAccountLedger, ENDED_KEEP_MS, PaymentRejectedError, type Batch, type HostStatus, type LoadedTable, type PaymentAppend, type PaymentRow, type ServerControls, type SnapshotRow, type Store, type StoredSettlement } from "./store";

type Sql = postgres.Sql;

/**
 * Stored private card data does not decrypt with EVENT_KEY: the key is not the one this database was written with.
 * The server refuses to start rather than write new data under a second key.
 */
export class EventKeyMismatchError extends Error {
  constructor(readonly streamId: string) {
    super(`Stored private card data (${streamId.split(":")[0]}) cannot be decrypted with this EVENT_KEY. Use the key this database was written with (from your backup); never generate a new one for an existing database.`);
  }
}
type Json = postgres.JSONValue;

export function connect(url: string): Sql {
  // Supavisor session pooler (or a direct connection): one small pool for the single game server. Anything but a
  // local database is reached over TLS unless the URL says otherwise (sslmode=…).
  const u = new URL(url);
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "::1";
  const ssl = u.searchParams.has("sslmode") ? {} : { ssl: local ? false : ("require" as const) };
  return postgres(url, { max: 4, idle_timeout: 60, connect_timeout: 15, onnotice: () => {}, ...ssl });
}

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

/** A row of vegas.tables as loadOpen and loadTable select it. */
type TableDbRow = { id: string; name: string; config: Record<string, unknown>; settings: Record<string, unknown>; created_at: Date; ended_at: Date | null; host_account_id: string | null };

export class PostgresStore implements Store {
  /**
   * @param fence the lease holder id (lease.ts). When given, every write first checks, in the same transaction, that
   *   this server still holds the lease, and fails with LeaseLostError otherwise. The row lock (FOR SHARE) also makes a
   *   takeover wait for writes in flight.
   */
  constructor(
    private readonly sql: Sql,
    private readonly key: Buffer,
    private readonly fence?: string,
    private readonly logger: (line: string) => void = () => {},
  ) {}

  /** Estimated bytes sent to the database and not yet counted by the bandwidth guard (bandwidth.ts, OWN_TRAFFIC). */
  private ownTraffic = 0;

  countOwnTraffic(bytes: number): void {
    this.ownTraffic += bytes;
  }

  takeOwnTraffic(): number {
    const n = this.ownTraffic;
    this.ownTraffic = 0;
    return n;
  }

  async write(tableId: string, b: Batch): Promise<void> {
    for (const e of b.events ?? []) {
      if (e.type === "HAND_STARTED") this.countOwnTraffic(OWN_TRAFFIC.hand);
      else if (e.type === "HOLE_CARDS_DEALT") this.countOwnTraffic(OWN_TRAFFIC.playerDealtIn);
    }
    await this.sql.begin(async (tx) => {
      if (this.fence !== undefined) {
        const [lease] = await tx<{ holder: string }[]>`select holder from vegas.server_lease where id = 1 for share`;
        if (lease?.holder !== this.fence) throw new LeaseLostError();
      }
      // A user deleted in Supabase can still hold a valid access token for up to an hour (SEC-04, SEC-10): their
      // account row is refused (23503, no such auth user). Their seat is then stored as a guest's instead of the whole
      // batch failing; the savepoint keeps the rest of the transaction usable.
      const gone = new Set<string>();
      for (const a of b.accounts ?? []) {
        try {
          await tx.savepoint((sp) => sp`insert into vegas.accounts (id) values (${a.id}) on conflict (id) do nothing`);
        } catch (err) {
          if ((err as { code?: unknown }).code !== "23503") throw err;
          gone.add(a.id);
          this.logger(`[vegas] an account no longer exists; its seat at ${tableId} is stored as a guest's`);
        }
      }
      const account = (id: string | null | undefined) => (id && !gone.has(id) ? id : null);
      if (b.table) {
        await tx`insert into vegas.tables (id, name, config, settings, created_at, host_account_id)
                 values (${b.table.id}, ${b.table.name}, ${tx.json(b.table.config as Json)}, ${tx.json(b.table.settings as Json)}, ${b.table.createdAt}, ${account(b.table.hostAccountId)})
                 on conflict (id) do nothing`;
      }
      for (const i of b.invites ?? []) {
        await tx`insert into vegas.invites (token_hash, table_id, expires_at, revoked_at)
                 values (${i.tokenHash}, ${tableId}, ${iso(i.expiresAt)}, ${iso(i.revokedAt)})
                 on conflict (token_hash) do update set revoked_at = excluded.revoked_at`;
      }
      // Written again when the seat token or the account changes (a guest linking an account, RQ-7). Retrying a
      // committed batch writes the same values.
      for (const p of b.participants ?? []) {
        await tx`insert into vegas.participants (table_id, alias, guest_token_hash, is_host, account_id)
                 values (${tableId}, ${p.alias}, ${p.guestTokenHash}, ${p.isHost}, ${account(p.accountId)})
                 on conflict (table_id, alias) do update set guest_token_hash = excluded.guest_token_hash, account_id = excluded.account_id`;
      }
      if (b.events && b.events.length > 0) {
        const rows = b.events.map((e) => ({
          stream_id: e.streamId,
          seq: e.seq,
          table_id: tableId,
          type: e.type,
          visibility: e.visibility,
          seat: e.seat ?? null,
          schema_version: e.schemaVersion,
          payload: e.visibility === "PUBLIC" ? tx.json(e.payload as Json) : null,
          payload_enc: e.visibility === "PUBLIC" ? null : encryptPayload(this.key, e.streamId, e.seq, e.payload),
          occurred_at: e.occurredAt,
        }));
        // A retry of a batch that did commit (its reply was lost) must not fail on the rows it already wrote.
        await tx`insert into vegas.events ${tx(rows)} on conflict (stream_id, seq) do nothing`;
      }
      if (b.snapshot) {
        await tx`insert into vegas.table_snapshots (table_id, hand_number, session_seq, state, saved_at)
                 values (${tableId}, ${b.snapshot.handNumber}, ${b.snapshot.sessionSeq}, ${tx.json(b.snapshot.state as Json)}, now())
                 on conflict (table_id) do update set hand_number = excluded.hand_number, session_seq = excluded.session_seq,
                   state = excluded.state, saved_at = excluded.saved_at`;
      }
      if (b.endedAt) await tx`update vegas.tables set status = 'ended', ended_at = ${b.endedAt} where id = ${tableId}`;
      // P4 projections, after the events they come from. Append-only: a retried batch finds its rows already there.
      for (const r of b.results ?? []) {
        await tx`insert into vegas.session_results (table_id, alias, nickname, buy_in, rebuys, adjustments, cash_out, net, ended_at)
                 values (${tableId}, ${r.alias}, ${r.nickname}, ${r.buyIn}, ${r.rebuys}, ${r.adjustments}, ${r.cashOut}, ${r.net}, ${r.endedAt})
                 on conflict (table_id, alias) do nothing`;
      }
      for (const r of b.settlements ?? []) {
        await tx`insert into vegas.settlements (id, table_id, from_alias, to_alias, amount, created_at)
                 values (${r.id}, ${tableId}, ${r.fromAlias}, ${r.toAlias}, ${r.amount}, ${r.createdAt})
                 on conflict (id) do nothing`;
      }
      for (const r of b.payments ?? []) await this.insertPayment(tx, tableId, r);
    });
  }

  private async insertPayment(tx: postgres.TransactionSql, tableId: string, r: PaymentRow): Promise<void> {
    await tx`insert into vegas.settlement_payments (id, settlement_id, table_id, amount, reverses, recorded_by, recorded_at)
             values (${r.id}, ${r.settlementId}, ${tableId}, ${r.amount}, ${r.reverses}, ${r.recordedBy}, ${r.recordedAt})
             on conflict (id) do nothing`;
  }

  async hostStatus(accountId: string): Promise<HostStatus> {
    const [row] = await this.sql<{ allowed: boolean; reason: HostStatus["reason"]; max_open_tables: number | null }[]>`
      select allowed, reason, max_open_tables from vegas.host_status(${accountId})`;
    return row ? { allowed: row.allowed, reason: row.reason, maxOpenTables: row.max_open_tables } : { allowed: false, reason: "unknown", maxOpenTables: null };
  }

  async readControls(): Promise<ServerControls> {
    const [c] = await this.sql<{ paused: boolean }[]>`select paused from vegas.server_controls where id = 1`;
    const rows = await this.sql<{ id: string }[]>`select id from vegas.tables where status = 'open' and close_requested_at is not null`;
    return { paused: c?.paused ?? false, closeRequested: rows.map((r) => r.id) };
  }

  async addBandwidth(periodStart: string, bytes: number): Promise<number> {
    this.countOwnTraffic(OWN_TRAFFIC.bandwidthFlush);
    // bigint comes back as a string (postgres 4.1.1); the count only grows (trigger bandwidth_usage_only_grows).
    const [row] = await this.sql<{ bytes: string | number }[]>`
      insert into vegas.bandwidth_usage (period_start, bytes) values (${periodStart}, ${Math.max(0, Math.round(bytes))})
      on conflict (period_start) do update set bytes = vegas.bandwidth_usage.bytes + excluded.bytes
      returning bytes`;
    return Number(row!.bytes);
  }

  async sizeBytes(): Promise<number | null> {
    this.countOwnTraffic(OWN_TRAFFIC.dbSize);
    // bigint comes back as a string (postgres 4.1.1).
    const [row] = await this.sql<{ bytes: string | number }[]>`select pg_database_size(current_database()) as bytes`;
    return row ? Number(row.bytes) : null;
  }

  async accountLedger(accountId: string, now: number): Promise<AccountLedger> {
    const sessions = await this.sql<{ table_id: string; alias: string; nickname: string; buy_in: number | string; rebuys: number | string; adjustments: number | string; cash_out: number | string; net: number | string; ended_at: Date; name: string; settings: Record<string, unknown> }[]>`
      select r.table_id, r.alias, r.nickname, r.buy_in, r.rebuys, r.adjustments, r.cash_out, r.net, r.ended_at, t.name, t.settings
      from vegas.participants p
      join vegas.session_results r on r.table_id = p.table_id and r.alias = p.alias
      join vegas.tables t on t.id = p.table_id
      where p.account_id = ${accountId}`;
    const ids = await this.sql<{ id: string }[]>`
      select s.id from vegas.participants p
      join vegas.settlements s on s.table_id = p.table_id and (s.from_alias = p.alias or s.to_alias = p.alias)
      where p.account_id = ${accountId}`;
    const settlements = await this.settlements(ids.map((r) => r.id));
    return buildAccountLedger(accountId, now, {
      sessions: sessions.map((r) => ({ tableId: r.table_id, alias: r.alias, nickname: r.nickname, buyIn: Number(r.buy_in), rebuys: Number(r.rebuys), adjustments: Number(r.adjustments), cashOut: Number(r.cash_out), net: Number(r.net), endedAt: r.ended_at.toISOString(), name: r.name, settings: r.settings })),
      settlements,
    });
  }

  /** Settlements with their accounts, payments, nicknames and table names. */
  private async settlements(ids: readonly string[]): Promise<(StoredSettlement & { tableName: string })[]> {
    if (ids.length === 0) return [];
    const rows = await this.sql<{ id: string; table_id: string; from_alias: string; to_alias: string; amount: number | string; created_at: Date; ended_at: Date | null; name: string; from_account: string | null; to_account: string | null }[]>`
      select s.id, s.table_id, s.from_alias, s.to_alias, s.amount, s.created_at, t.ended_at, t.name,
             pf.account_id as from_account, pt.account_id as to_account
      from vegas.settlements s
      join vegas.tables t on t.id = s.table_id
      join vegas.participants pf on pf.table_id = s.table_id and pf.alias = s.from_alias
      join vegas.participants pt on pt.table_id = s.table_id and pt.alias = s.to_alias
      where s.id in ${this.sql(ids)}`;
    const payments = await this.sql<{ id: string; settlement_id: string; amount: number | string; reverses: string | null; recorded_by: string; recorded_at: Date }[]>`
      select id, settlement_id, amount, reverses, recorded_by, recorded_at from vegas.settlement_payments where settlement_id in ${this.sql(ids)} order by recorded_at`;
    const tables = [...new Set(rows.map((r) => r.table_id))];
    const names = tables.length === 0 ? [] : await this.sql<{ table_id: string; alias: string; nickname: string }[]>`
      select table_id, alias, nickname from vegas.session_results where table_id in ${this.sql(tables)}`;
    return rows.map((r) => ({
      id: r.id,
      tableId: r.table_id,
      tableName: r.name,
      fromAlias: r.from_alias,
      toAlias: r.to_alias,
      amount: Number(r.amount),
      createdAt: r.created_at.toISOString(),
      endedAt: (r.ended_at ?? r.created_at).toISOString(),
      fromAccount: r.from_account,
      toAccount: r.to_account,
      payments: payments.filter((p) => p.settlement_id === r.id).map((p) => ({ id: p.id, settlementId: p.settlement_id, amount: Number(p.amount), reverses: p.reverses, recordedBy: p.recorded_by, recordedAt: p.recorded_at.toISOString() })),
      nicknames: Object.fromEntries(names.filter((n) => n.table_id === r.table_id).map((n) => [n.alias, n.nickname])),
    }));
  }

  async settlement(id: string): Promise<StoredSettlement | null> {
    return (await this.settlements([id]))[0] ?? null;
  }

  async settlementOfPayment(paymentId: string): Promise<StoredSettlement | null> {
    const [row] = await this.sql<{ settlement_id: string }[]>`select settlement_id from vegas.settlement_payments where id = ${paymentId}`;
    return row ? this.settlement(row.settlement_id) : null;
  }

  async appendPayment(tableId: string, a: PaymentAppend, occurredAt: string): Promise<void> {
    const streamId = `${tableId}:session`;
    try {
      await this.sql.begin(async (tx) => {
        if (this.fence !== undefined) {
          const [lease] = await tx<{ holder: string }[]>`select holder from vegas.server_lease where id = 1 for share`;
          if (lease?.holder !== this.fence) throw new LeaseLostError();
        }
        // One writer per session stream: the next sequence number is read under a lock.
        await tx`select pg_advisory_xact_lock(hashtextextended(${"vegas.stream:" + streamId}, 0))`;
        const [last] = await tx<{ seq: number }[]>`select coalesce(max(seq), 0)::int as seq from vegas.events where stream_id = ${streamId}`;
        await tx`insert into vegas.events (stream_id, seq, table_id, type, visibility, seat, schema_version, payload, payload_enc, occurred_at)
                 values (${streamId}, ${(last?.seq ?? 0) + 1}, ${tableId}, ${a.event.type}, 'PUBLIC', null, ${SCHEMA_VERSION}, ${tx.json(a.event.payload as Json)}, null, ${occurredAt})`;
        await this.insertPayment(tx, tableId, a.row);
      });
    } catch (err) {
      // The trigger refused it (another payment landed first): the caller reports it like the server's own check.
      if ((err as { code?: string }).code === "P0001") throw new PaymentRejectedError((err as Error).message);
      throw err;
    }
  }

  async loadOpen(_now: number): Promise<LoadedTable[]> {
    const tables = await this.sql<TableDbRow[]>`
      select id, name, config, settings, created_at, ended_at, host_account_id from vegas.tables
      where status = 'open' order by created_at`;
    const out: LoadedTable[] = [];
    for (const t of tables) out.push(await this.loadRows(t));
    return out;
  }

  async loadTable(tableId: string, now: number): Promise<LoadedTable | null> {
    const since = new Date(now - ENDED_KEEP_MS).toISOString();
    const tables = await this.sql<TableDbRow[]>`
      select id, name, config, settings, created_at, ended_at, host_account_id from vegas.tables
      where id = ${tableId} and (status = 'open' or ended_at > ${since})`;
    return tables[0] ? this.loadRows(tables[0]) : null;
  }

  /** One table's invites, participants, events and snapshot, built into a LoadedTable. */
  private async loadRows(t: TableDbRow): Promise<LoadedTable> {
    const invites = await this.sql<{ token_hash: string; expires_at: Date; revoked_at: Date | null }[]>`
      select token_hash, expires_at, revoked_at from vegas.invites where table_id = ${t.id}`;
    const participants = await this.sql<{ alias: string; guest_token_hash: string | null; is_host: boolean; account_id: string | null }[]>`
      select alias, guest_token_hash, is_host, account_id from vegas.participants where table_id = ${t.id} order by joined_at, alias`;
    const events = await this.sql<
      { stream_id: string; seq: number; type: string; visibility: StoredEvent["visibility"]; seat: number | null; schema_version: number; payload: Record<string, unknown> | null; payload_enc: Uint8Array | null; occurred_at: Date }[]
    >`select stream_id, seq, type, visibility, seat, schema_version, payload, payload_enc, occurred_at
      from vegas.events where table_id = ${t.id} order by stream_id, seq`;
    const snap = await this.sql<{ hand_number: number; session_seq: number; state: Record<string, unknown> }[]>`
      select hand_number, session_seq, state from vegas.table_snapshots where table_id = ${t.id}`;
    return {
      table: { id: t.id, name: t.name, config: t.config, settings: t.settings, createdAt: t.created_at.toISOString(), hostAccountId: t.host_account_id },
      endedAt: t.ended_at ? t.ended_at.toISOString() : null,
      invites: invites.map((i) => ({ tokenHash: i.token_hash, tableId: t.id, expiresAt: i.expires_at.getTime(), revokedAt: i.revoked_at ? i.revoked_at.getTime() : null })),
      participants: participants.map((p) => ({ tableId: t.id, alias: p.alias, guestTokenHash: p.guest_token_hash, isHost: p.is_host, accountId: p.account_id })),
      events: events.map((e) => ({
        streamId: e.stream_id,
        seq: e.seq,
        type: e.type,
        visibility: e.visibility,
        ...(e.seat === null ? {} : { seat: e.seat }),
        schemaVersion: e.schema_version,
        payload: e.visibility === "PUBLIC" ? (e.payload ?? {}) : this.decrypt(e.stream_id, e.seq, e.payload_enc!),
        occurredAt: e.occurred_at.toISOString(),
      })),
      snapshot: snap[0] ? ({ handNumber: snap[0].hand_number, sessionSeq: snap[0].session_seq, state: snap[0].state } satisfies SnapshotRow) : null,
    };
  }

  private decrypt(streamId: string, seq: number, data: Uint8Array): Record<string, unknown> {
    try {
      return decryptPayload(this.key, streamId, seq, data);
    } catch {
      throw new EventKeyMismatchError(streamId);
    }
  }

  async close(): Promise<void> {
    await this.sql.end({ timeout: 5 });
  }
}
