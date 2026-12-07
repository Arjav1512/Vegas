/**
 * Durable storage behind the live tables (ADR 0005, TD-005/006/007). Live play stays in memory; each table's changes
 * are written through an ordered outbox (outbox.ts) as batches, one transaction each, and loaded back at startup.
 * PostgresStore (postgres.ts) is production; MemoryStore stands in for tests, including restart tests.
 */
import type { StoredEvent } from "../eventlog";

export interface TableRow {
  readonly id: string;
  readonly name: string;
  readonly config: Readonly<Record<string, unknown>>;
  readonly settings: Readonly<Record<string, unknown>>;
  /** ISO time the table was created. */
  readonly createdAt: string;
  /** The signed-in account that created it (RQ-83); null in local development without accounts. */
  readonly hostAccountId?: string | null;
}

export interface InviteRow {
  readonly tokenHash: string;
  readonly tableId: string;
  readonly expiresAt: number;
  readonly revokedAt: number | null;
}

export interface ParticipantRow {
  readonly tableId: string;
  readonly alias: string;
  /** SHA-256 of the seat token, never the token. Replaced when a guest links an account (the old one is revoked). */
  readonly guestTokenHash: string | null;
  readonly isHost: boolean;
  /** The account this seat belongs to; null for a guest. */
  readonly accountId?: string | null;
}

/** A Supabase Auth account seen by the game server (vegas.accounts; deleting the user anonymizes, RQ-85). */
export interface AccountRow {
  readonly id: string;
}

export interface SnapshotRow {
  readonly handNumber: number;
  /** The last session-stream event folded into the snapshot. */
  readonly sessionSeq: number;
  readonly state: Readonly<Record<string, unknown>>;
}

/** One table's changes, written in one transaction, in the order they were queued. */
export interface Batch {
  /** Accounts first: participants and tables refer to them. */
  readonly accounts?: readonly AccountRow[];
  readonly table?: TableRow;
  readonly invites?: readonly InviteRow[];
  readonly participants?: readonly ParticipantRow[];
  readonly events?: readonly StoredEvent[];
  readonly snapshot?: SnapshotRow;
  /** The session ended at this ISO time. */
  readonly endedAt?: string;
}

export interface LoadedTable {
  readonly table: TableRow;
  readonly endedAt: string | null;
  readonly invites: readonly InviteRow[];
  readonly participants: readonly ParticipantRow[];
  /** Every event of the table, each stream in sequence order, private payloads decrypted. */
  readonly events: readonly StoredEvent[];
  readonly snapshot: SnapshotRow | null;
}

/** Ended sessions stay openable this long after they end (OQ-3 interim default: 30 days). */
export const ENDED_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export interface Store {
  write(tableId: string, batch: Batch): Promise<void>;
  /** Open tables, and tables that ended less than ENDED_KEEP_MS before `now`. */
  loadOpen(now: number): Promise<LoadedTable[]>;
  close(): Promise<void>;
}

interface MemoryTable {
  table: TableRow;
  endedAt: string | null;
  invites: Map<string, InviteRow>;
  participants: Map<string, ParticipantRow>;
  events: Map<string, StoredEvent>;
  snapshot: SnapshotRow | null;
}

/** In-memory Store for tests. `failNext` makes the next writes fail, to exercise the outbox's retries. */
export class MemoryStore implements Store {
  readonly tables = new Map<string, MemoryTable>();
  failNext = 0;
  writes = 0;

  async write(tableId: string, b: Batch): Promise<void> {
    await Promise.resolve();
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error("store unavailable (test)");
    }
    this.writes += 1;
    let t = this.tables.get(tableId);
    if (b.table) t ??= { table: b.table, endedAt: null, invites: new Map(), participants: new Map(), events: new Map(), snapshot: null };
    if (!t) throw new Error(`table ${tableId} written before it exists`);
    this.tables.set(tableId, t);
    for (const i of b.invites ?? []) t.invites.set(i.tokenHash, i);
    // A participant row is written again when its seat token or account changes (linking, RQ-7).
    for (const p of b.participants ?? []) t.participants.set(p.alias, { ...t.participants.get(p.alias), ...p });
    for (const e of b.events ?? []) {
      const k = `${e.streamId}#${e.seq}`;
      if (!t.events.has(k)) t.events.set(k, structuredClone(e));
    }
    if (b.snapshot) t.snapshot = structuredClone(b.snapshot);
    if (b.endedAt) t.endedAt = b.endedAt;
  }

  async loadOpen(now: number): Promise<LoadedTable[]> {
    await Promise.resolve();
    return [...this.tables.values()]
      .filter((t) => t.endedAt === null || now - Date.parse(t.endedAt) < ENDED_KEEP_MS)
      .map((t) => ({
        table: t.table,
        endedAt: t.endedAt,
        invites: [...t.invites.values()],
        participants: [...t.participants.values()],
        events: [...t.events.values()].sort((a, b) => (a.streamId === b.streamId ? a.seq - b.seq : a.streamId < b.streamId ? -1 : 1)).map((e) => structuredClone(e)),
        snapshot: t.snapshot ? structuredClone(t.snapshot) : null,
      }));
  }

  async close(): Promise<void> {}
}
