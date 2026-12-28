/**
 * Durable storage behind the live tables (ADR 0005, TD-005/006/007). Live play stays in memory; each table's changes
 * are written through an ordered outbox (outbox.ts) as batches, one transaction each, and loaded back at startup.
 * PostgresStore (postgres.ts) is production; MemoryStore runs `pnpm dev` without a database (main.ts) and stands in
 * for the database in tests, including restart tests.
 */
import { RESULTS_WINDOW_MS, withinResultsWindow, type AccountLedger, type AccountSettlement, type LedgerSession, type SettlementPayment } from "@vegas/protocol";
import { SCHEMA_VERSION, type StoredEvent } from "../eventlog";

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

/** A player's final result, written once when the session ends (vegas.session_results, P4). Chips only. */
export interface SessionResultRow {
  readonly alias: string;
  readonly nickname: string;
  readonly buyIn: number;
  readonly rebuys: number;
  readonly adjustments: number;
  readonly cashOut: number;
  readonly net: number;
  readonly endedAt: string;
}

/** The final settle-up list (vegas.settlements): from pays to `amount` chips. */
export interface SettlementRow {
  readonly id: string;
  readonly fromAlias: string;
  readonly toAlias: string;
  readonly amount: number;
  readonly createdAt: string;
}

/** A payment, or a reversal (negative, naming what it reverses) (vegas.settlement_payments). Append-only. */
export interface PaymentRow {
  readonly id: string;
  readonly settlementId: string;
  readonly amount: number;
  readonly reverses: string | null;
  readonly recordedBy: string;
  readonly recordedAt: string;
}

/** A settlement with what the server needs to check and record a payment, for sessions no longer loaded. */
export interface StoredSettlement extends SettlementRow {
  readonly tableId: string;
  readonly endedAt: string;
  readonly fromAccount: string | null;
  readonly toAccount: string | null;
  readonly payments: readonly PaymentRow[];
  /** Nickname at that table, by alias (from the results; the host may have none). */
  readonly nicknames: Readonly<Record<string, string>>;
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
  /** P4, written with SETTLEMENT_PLANNED and the payment events (projections of the log, LEDG-007). */
  readonly results?: readonly SessionResultRow[];
  readonly settlements?: readonly SettlementRow[];
  readonly payments?: readonly PaymentRow[];
}

/** vegas.host_status: may this account create a table, why not, and the owner's override of its open-table limit. */
export interface HostStatus {
  readonly allowed: boolean;
  readonly reason: "listed" | "verified" | "revoked" | "unverified" | "blocked" | "unknown";
  readonly maxOpenTables: number | null;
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

/** Ended sessions stay openable this long after they end: the shared results window (protocol, OQ-3). */
export const ENDED_KEEP_MS = RESULTS_WINDOW_MS;
export { withinResultsWindow };

/** "NLH 1/2" from a table's settings (the same label as the ledger timeline's session start). */
export function gameLabel(settings: Readonly<Record<string, unknown>>): string {
  const v = settings.variant;
  const game = v === "PLO4" ? "PLO" : v === "PIN" ? "Pineapple" : v === "DBO" ? "Double board PLO" : "NLH";
  return `${game} ${typeof settings.smallBlind === "number" ? settings.smallBlind : 1}/${typeof settings.bigBlind === "number" ? settings.bigBlind : 2}`;
}

/** A payment event and its row, appended to a session that is no longer loaded (lifetime ledger, P4). */
export interface PaymentAppend {
  readonly event: { readonly type: "SETTLEMENT_PAYMENT_RECORDED" | "SETTLEMENT_PAYMENT_REVERSED"; readonly payload: Readonly<Record<string, unknown>> };
  readonly row: PaymentRow;
}

/** Owner-set switches the server reads periodically (migration 20261222120000). */
export interface ServerControls {
  /** Refuse new tables (and hosting) while open games keep playing. */
  readonly paused: boolean;
  /** Ids of open tables the owner asked to close. */
  readonly closeRequested: readonly string[];
}

export interface Store {
  write(tableId: string, batch: Batch): Promise<void>;
  /**
   * Open sessions only, for restart recovery. Ended sessions still within the results window are not loaded here: they
   * come back one at a time through loadTable when someone opens their results, so a restart never loads every event.
   */
  loadOpen(now: number): Promise<LoadedTable[]>;
  /**
   * One table by id, loaded on demand: an open session, or an ended one still within the results window at `now`.
   * null when the table is unknown or its results window has passed.
   */
  loadTable(tableId: string, now: number): Promise<LoadedTable | null>;
  /** The lifetime ledger of one account (LEDG-005): its sessions and the settlements it pays or receives. */
  accountLedger(accountId: string, now: number): Promise<AccountLedger>;
  /**
   * Whether this account may create a table (P5, migration 20261212120000): a verified email, or listed in vegas.hosts,
   * and not revoked or banned. Read from the database, never from a dashboard switch alone (SEC-07).
   */
  hostStatus(accountId: string): Promise<HostStatus>;
  /** Adds bytes the server sent to a bandwidth period (from its first day, YYYY-MM-DD) and returns the period's total. */
  addBandwidth(periodStart: string, bytes: number): Promise<number>;
  /** Total size of the database in bytes, for the size guard (owner, 2026-12-27). Absent, or null, when unavailable
   * (the in-memory store has no database); the guard then falls back to the open-table and bandwidth limits. */
  sizeBytes?(): Promise<number | null>;
  /** Estimated bytes sent to the database since the last call, for the bandwidth guard. Absent: nothing leaves the server. */
  takeOwnTraffic?(): number;
  /** Owner controls (migration 20261222120000): whether to pause new tables, and tables the owner asked to close. */
  readControls?(): Promise<ServerControls>;
  /** A settlement by its id, or the one a payment belongs to. */
  settlement(id: string): Promise<StoredSettlement | null>;
  settlementOfPayment(paymentId: string): Promise<StoredSettlement | null>;
  /**
   * Appends a payment event to the session stream of a table that is no longer loaded, with its row, in one
   * transaction. The database checks the totals (the migration's trigger); MemoryStore checks the same.
   */
  appendPayment(tableId: string, append: PaymentAppend, occurredAt: string): Promise<void>;
  close(): Promise<void>;
}

/** Raised when a payment would take the total paid outside 0…amount, or a reversal does not match (both stores). */
export class PaymentRejectedError extends Error {}

/** Builds the account's view from plain rows: shared by both stores so they answer the same. */
export function buildAccountLedger(
  accountId: string,
  now: number,
  rows: {
    readonly sessions: readonly (SessionResultRow & { tableId: string; name: string; settings: Readonly<Record<string, unknown>> })[];
    readonly settlements: readonly (StoredSettlement & { tableName: string })[];
  },
): AccountLedger {
  const sessions: LedgerSession[] = [...rows.sessions]
    .sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt) || (a.tableId < b.tableId ? -1 : 1))
    .map((r) => ({ tableId: r.tableId, name: r.name, game: gameLabel(r.settings), endedAt: r.endedAt, buyIn: r.buyIn + r.rebuys + r.adjustments, cashOut: r.cashOut, net: r.net, open: withinResultsWindow(r.endedAt, now) }));
  const settlements: AccountSettlement[] = [...rows.settlements]
    .sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt) || (a.id < b.id ? -1 : 1))
    .map((s) => {
      const party = (alias: string, account: string | null) => ({ nickname: s.nicknames[alias] ?? "A player", you: account === accountId, guest: account === null });
      return { id: s.id, tableId: s.tableId, tableName: s.tableName, endedAt: s.endedAt, from: party(s.fromAlias, s.fromAccount), to: party(s.toAlias, s.toAccount), amount: s.amount, paid: paidOf(s.payments), payments: paymentView(s.payments, s.nicknames), you: s.fromAccount === accountId ? s.fromAlias : s.toAlias };
    });
  let owedToYou = 0;
  let youOwe = 0;
  for (const s of settlements) {
    const left = s.amount - s.paid;
    if (s.to.you) owedToYou += left;
    if (s.from.you) youOwe += left;
  }
  return { sessions, settlements, totals: { sessions: sessions.length, net: sessions.reduce((a, r) => a + r.net, 0), owedToYou, youOwe } };
}

export const paidOf = (payments: readonly PaymentRow[]): number => payments.reduce((a, p) => a + p.amount, 0);

/** Oldest first, with who recorded each entry and whether it was reversed later. */
export function paymentView(payments: readonly PaymentRow[], nicknames: Readonly<Record<string, string>>): SettlementPayment[] {
  const reversed = new Set(payments.flatMap((p) => (p.reverses ? [p.reverses] : [])));
  return [...payments]
    .sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt)) // stable: same-time entries keep their order
    .map((p) => ({ id: p.id, amount: p.amount, at: p.recordedAt, by: p.recordedBy, byNickname: nicknames[p.recordedBy] ?? "The host", reverses: p.reverses, reversed: reversed.has(p.id) }));
}

/**
 * The rule the database trigger enforces, for MemoryStore and for the server's own checks: the total paid stays
 * within 0…amount, and a reversal exactly cancels one earlier, not yet reversed payment of the same settlement.
 */
export function paymentProblem(amount: number, existing: readonly PaymentRow[], next: Pick<PaymentRow, "amount" | "reverses">): string | null {
  if (!Number.isInteger(next.amount) || next.amount === 0) return "a payment is a whole number of chips";
  if (next.reverses === null) {
    if (next.amount < 0) return "a negative entry must reverse a payment";
    if (paidOf(existing) + next.amount > amount) return "more than what is left";
    return null;
  }
  const original = existing.find((p) => p.id === next.reverses);
  if (!original || original.amount <= 0) return "a reversal must name a payment of this settlement";
  if (existing.some((p) => p.reverses === original.id)) return "that payment was already reversed";
  if (next.amount !== -original.amount) return "a reversal cancels the whole payment";
  if (paidOf(existing) + next.amount < 0) return "the total paid cannot go below zero";
  return null;
}

interface MemoryTable {
  table: TableRow;
  endedAt: string | null;
  invites: Map<string, InviteRow>;
  participants: Map<string, ParticipantRow>;
  events: Map<string, StoredEvent>;
  snapshot: SnapshotRow | null;
  results: Map<string, SessionResultRow>;
  settlements: Map<string, SettlementRow>;
  payments: Map<string, PaymentRow>;
}

/**
 * In-memory Store: local development without a database (main.ts), and tests. `failNext` makes the next writes fail,
 * to exercise the outbox's retries.
 */
export class MemoryStore implements Store {
  readonly tables = new Map<string, MemoryTable>();
  failNext = 0;
  writes = 0;
  /** Refuses a batch for good with this SQLSTATE, like a database constraint would (tests of SEC-04). */
  refuse: ((b: Batch) => string | null) | null = null;

  async write(tableId: string, b: Batch): Promise<void> {
    await Promise.resolve();
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error("store unavailable (test)");
    }
    const refused = this.refuse?.(b);
    if (refused) throw Object.assign(new Error("refused (test)"), { code: refused });
    this.writes += 1;
    let t = this.tables.get(tableId);
    if (b.table) t ??= { table: b.table, endedAt: null, invites: new Map(), participants: new Map(), events: new Map(), snapshot: null, results: new Map(), settlements: new Map(), payments: new Map() };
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
    // Append-only like the database: a row written again (a retried batch) keeps the first version.
    for (const r of b.results ?? []) if (!t.results.has(r.alias)) t.results.set(r.alias, { ...r });
    for (const r of b.settlements ?? []) if (!t.settlements.has(r.id)) t.settlements.set(r.id, { ...r });
    for (const r of b.payments ?? []) if (!t.payments.has(r.id)) this.addPayment(t, r);
  }

  private addPayment(t: MemoryTable, r: PaymentRow): void {
    const s = t.settlements.get(r.settlementId);
    if (!s) throw new PaymentRejectedError("unknown settlement");
    const problem = paymentProblem(s.amount, [...t.payments.values()].filter((p) => p.settlementId === s.id), r);
    if (problem) throw new PaymentRejectedError(problem);
    t.payments.set(r.id, { ...r });
  }

  private stored(t: MemoryTable, s: SettlementRow): StoredSettlement {
    const nicknames = Object.fromEntries([...t.results.values()].map((r) => [r.alias, r.nickname]));
    return {
      ...s,
      tableId: t.table.id,
      endedAt: t.endedAt ?? s.createdAt,
      fromAccount: t.participants.get(s.fromAlias)?.accountId ?? null,
      toAccount: t.participants.get(s.toAlias)?.accountId ?? null,
      payments: [...t.payments.values()].filter((p) => p.settlementId === s.id),
      nicknames,
    };
  }

  /**
   * Host status by account (tests): absent accounts are "verified" and host, like a development server without a
   * database, unless `unverified` is set.
   */
  hosts = new Map<string, HostStatus>();
  unverified = false;
  /** Bandwidth per period (tests). */
  readonly bandwidth = new Map<string, number>();
  /** Owner controls, set directly in tests (in production these live in the database). */
  readonly controls = { paused: false, closeRequested: new Set<string>() };

  async readControls(): Promise<ServerControls> {
    return { paused: this.controls.paused, closeRequested: [...this.controls.closeRequested] };
  }

  async hostStatus(accountId: string): Promise<HostStatus> {
    await Promise.resolve();
    return this.hosts.get(accountId) ?? (this.unverified ? { allowed: false, reason: "unverified", maxOpenTables: null } : { allowed: true, reason: "verified", maxOpenTables: null });
  }

  async addBandwidth(periodStart: string, bytes: number): Promise<number> {
    await Promise.resolve();
    const total = (this.bandwidth.get(periodStart) ?? 0) + bytes;
    this.bandwidth.set(periodStart, total);
    return total;
  }

  async sizeBytes(): Promise<number | null> {
    await Promise.resolve();
    return null; // In-memory: no database to measure.
  }

  async accountLedger(accountId: string, now: number): Promise<AccountLedger> {
    await Promise.resolve();
    const sessions = [];
    const settlements = [];
    for (const t of this.tables.values()) {
      const mine = new Set([...t.participants.values()].filter((p) => p.accountId === accountId).map((p) => p.alias));
      if (mine.size === 0) continue;
      for (const r of t.results.values()) if (mine.has(r.alias)) sessions.push({ ...r, tableId: t.table.id, name: t.table.name, settings: t.table.settings });
      for (const s of t.settlements.values()) if (mine.has(s.fromAlias) || mine.has(s.toAlias)) settlements.push({ ...this.stored(t, s), tableName: t.table.name });
    }
    return buildAccountLedger(accountId, now, { sessions, settlements });
  }

  async settlement(id: string): Promise<StoredSettlement | null> {
    await Promise.resolve();
    for (const t of this.tables.values()) {
      const s = t.settlements.get(id);
      if (s) return this.stored(t, s);
    }
    return null;
  }

  async settlementOfPayment(paymentId: string): Promise<StoredSettlement | null> {
    await Promise.resolve();
    for (const t of this.tables.values()) {
      const p = t.payments.get(paymentId);
      if (p) return this.stored(t, t.settlements.get(p.settlementId)!);
    }
    return null;
  }

  async appendPayment(tableId: string, a: PaymentAppend, occurredAt: string): Promise<void> {
    await Promise.resolve();
    const t = this.tables.get(tableId);
    if (!t) throw new Error(`table ${tableId} not stored`);
    const streamId = `${tableId}:session`;
    const seq = Math.max(0, ...[...t.events.values()].filter((e) => e.streamId === streamId).map((e) => e.seq)) + 1;
    this.addPayment(t, a.row);
    t.events.set(`${streamId}#${seq}`, { streamId, seq, type: a.event.type, visibility: "PUBLIC", payload: structuredClone(a.event.payload) as Record<string, unknown>, schemaVersion: SCHEMA_VERSION, occurredAt });
  }

  private toLoaded(t: MemoryTable): LoadedTable {
    return {
      table: t.table,
      endedAt: t.endedAt,
      invites: [...t.invites.values()],
      participants: [...t.participants.values()],
      events: [...t.events.values()].sort((a, b) => (a.streamId === b.streamId ? a.seq - b.seq : a.streamId < b.streamId ? -1 : 1)).map((e) => structuredClone(e)),
      snapshot: t.snapshot ? structuredClone(t.snapshot) : null,
    };
  }

  async loadOpen(_now: number): Promise<LoadedTable[]> {
    await Promise.resolve();
    return [...this.tables.values()].filter((t) => t.endedAt === null).map((t) => this.toLoaded(t));
  }

  async loadTable(tableId: string, now: number): Promise<LoadedTable | null> {
    await Promise.resolve();
    const t = this.tables.get(tableId);
    if (!t) return null;
    if (t.endedAt !== null && !withinResultsWindow(t.endedAt, now)) return null;
    return this.toLoaded(t);
  }

  async close(): Promise<void> {}
}
