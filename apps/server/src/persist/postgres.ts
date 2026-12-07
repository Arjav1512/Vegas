/**
 * Store on Supabase Postgres (ADR 0005, TD-005/007/022). The game server connects directly (the Data API is off) as
 * the `vegas_server` role. Every batch is one transaction. PUBLIC event payloads are stored as JSON; private ones
 * (SEAT_PRIVATE, SYSTEM_RESTRICTED) only as AES-256-GCM ciphertext (crypto.ts, TD-014).
 */
import postgres from "postgres";
import type { StoredEvent } from "../eventlog";
import { decryptPayload, encryptPayload } from "./crypto";
import { LeaseLostError } from "./lease";
import { ENDED_KEEP_MS, type Batch, type LoadedTable, type SnapshotRow, type Store } from "./store";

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
  ) {}

  async write(tableId: string, b: Batch): Promise<void> {
    await this.sql.begin(async (tx) => {
      if (this.fence !== undefined) {
        const [lease] = await tx<{ holder: string }[]>`select holder from vegas.server_lease where id = 1 for share`;
        if (lease?.holder !== this.fence) throw new LeaseLostError();
      }
      for (const a of b.accounts ?? []) await tx`insert into vegas.accounts (id) values (${a.id}) on conflict (id) do nothing`;
      if (b.table) {
        await tx`insert into vegas.tables (id, name, config, settings, created_at, host_account_id)
                 values (${b.table.id}, ${b.table.name}, ${tx.json(b.table.config as Json)}, ${tx.json(b.table.settings as Json)}, ${b.table.createdAt}, ${b.table.hostAccountId ?? null})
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
                 values (${tableId}, ${p.alias}, ${p.guestTokenHash}, ${p.isHost}, ${p.accountId ?? null})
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
    });
  }

  async loadOpen(now: number): Promise<LoadedTable[]> {
    const since = new Date(now - ENDED_KEEP_MS).toISOString();
    const tables = await this.sql<{ id: string; name: string; config: Record<string, unknown>; settings: Record<string, unknown>; created_at: Date; ended_at: Date | null; host_account_id: string | null }[]>`
      select id, name, config, settings, created_at, ended_at, host_account_id from vegas.tables
      where status = 'open' or ended_at > ${since} order by created_at`;
    const out: LoadedTable[] = [];
    for (const t of tables) {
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
      out.push({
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
      });
    }
    return out;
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
