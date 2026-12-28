/**
 * The open tables, invites and guest sessions, in memory; with a database, persist/ stores them durably (ADR 0005).
 * Stores only SHA-256 hashes of invite and guest tokens (security.md §6, §4.3).
 */
import type { CreateTableRequest, ErrorCode, InvitePreview } from "@vegas/protocol";
import { InMemoryEventLog } from "./eventlog";
import type { LoadedTable } from "./persist/store";
import { MAX_PARTICIPANTS_PER_TABLE, Table, type TableDeps, type TableSnapshotState } from "./table";
import { hashToken, newId, newToken } from "./tokens";

export const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
export const BETWEEN_HANDS_SEC = 5;
/** An ended session loaded on demand is unloaded after this long without use; a live connection counts as use. */
export const LAZY_IDLE_MS = 10 * 60_000;
/** How often on-demand sessions are checked for idleness (only while any are loaded). */
export const LAZY_SWEEP_MS = 60_000;
/** Soft cap on ended sessions kept in memory at once; past it the least-recently-used unconnected one is unloaded. */
export const MAX_LAZY_TABLES = 20;
/**
 * Hard memory limit on the events held by on-demand ended sessions: about 100 MiB of the server's 512 MB, whatever the
 * size of each session. One loaded event measures ~378 bytes (scripts/measure-event-memory.mjs, 2026-12-26); 400 is used
 * as a safe round-up, so the budget is 100 MiB / 400 ≈ 262k events. When a load would exceed it and nothing unconnected
 * can be unloaded, the load is refused rather than risk the server's memory.
 */
export const BYTES_PER_LOADED_EVENT = 400;
export const LAZY_EVENT_BUDGET_BYTES = 100 * 1024 * 1024;
export const MAX_LAZY_EVENTS = Math.floor(LAZY_EVENT_BUDGET_BYTES / BYTES_PER_LOADED_EVENT);
/**
 * Open (live) tables' event budget (owner, 2026-12-28), separate from the on-demand budget above. New tables are refused
 * once open tables together hold OPEN_EVENTS_REFUSE events; past OPEN_EVENTS_SHED the largest open table finishes its
 * hand, saves its results and ends, bringing the total down. The owner's first figures (600k / 750k) were measured at
 * 514.5 MB — just over the server's 512 MB — and a restart briefly holds the open events twice (restore clones them),
 * so these are lower: at the shed mark the open events, the on-demand budget, and a restart's transient all fit under
 * 512 MB with room to spare (scripts/measure-open-table-memory.mjs).
 */
export const OPEN_EVENTS_REFUSE = 300_000;
export const OPEN_EVENTS_SHED = 400_000;
/** Time bank (SEAT-004, RQ-31): 60 s per session, +5 s every 10 hands played, capped at 60 s. */
export const TIME_BANK_SEC = 60;
export const TIME_BANK_REFILL_HANDS = 10;

interface InviteRecord {
  readonly tableId: string;
  readonly expiresAt: number;
  revoked: boolean;
}

interface GuestRecord {
  readonly tableId: string;
  readonly alias: string;
}

type Failure = { readonly ok: false; readonly status: number; readonly code: ErrorCode; readonly message: string };

export class Registry {
  private readonly tables = new Map<string, Table>();
  private readonly invites = new Map<string, InviteRecord>();
  private readonly guests = new Map<string, GuestRecord>();
  /** Per table: account id → the alias of that account's seat (one seat per account per table). */
  private readonly accounts = new Map<string, Map<string, string>>();
  /** Per table: the account that created it and when (P5 hosting limits). Survives restarts through the stored rows. */
  private readonly origins = new Map<string, { readonly creator: string | null; readonly createdAt: number }>();
  /** Ended sessions loaded on demand (ADR 0005), each with the time it was last used and its stored-event count. */
  private readonly lazy = new Map<string, { at: number; events: number }>();
  /** The events held by all on-demand sessions right now (the hard memory budget is on this total). */
  private loadedLazyEvents = 0;
  private sweepTimer: unknown = null;
  /** Called when a table leaves memory (unloaded or expired), so the app can drop per-table state such as the reveal
   * byte records (owner, 2026-12-27). Set by createApp after construction. */
  onUnload: ((tableId: string) => void) | null = null;

  /** betweenHandsSec: the pause after each hand; only the end-to-end test server changes it (main.ts). */
  constructor(
    private readonly deps: TableDeps,
    private readonly betweenHandsSec: number = BETWEEN_HANDS_SEC,
    private readonly maxLazyTables: number = MAX_LAZY_TABLES,
    private readonly maxLazyEvents: number = MAX_LAZY_EVENTS,
    /** Open-table event budget (tests set them low): refuse new tables at this total, shed the largest past the next. */
    readonly openEventsRefuse: number = OPEN_EVENTS_REFUSE,
    private readonly openEventsShed: number = OPEN_EVENTS_SHED,
  ) {}

  /** `accountId`: the signed-in host (required by the app when accounts are on, RQ-83). */
  createTable(req: CreateTableRequest, accountId: string | null = null): { table: Table; guestToken: string; inviteToken: string } {
    const id = newId("tbl", 12);
    const table = new Table(
      id,
      req.tableName,
      { maxSeats: req.maxSeats, betweenHandsSec: this.betweenHandsSec },
      this.deps,
      {
        ...req.settings,
        variant: req.variant ?? "NLHE",
        smallBlind: req.smallBlind,
        bigBlind: req.bigBlind,
        minBuyIn: req.minBuyIn,
        actionTimeoutSec: req.actionTimeoutSec,
        timeBankSec: TIME_BANK_SEC,
        timeBankRefillHands: TIME_BANK_REFILL_HANDS,
      },
    );
    this.tables.set(id, table);
    this.origins.set(id, { creator: accountId, createdAt: this.deps.clock.now() });
    const alias = table.addParticipant(req.hostNickname, true, accountId !== null);
    if (accountId) this.accountsOf(id).set(accountId, alias);
    const guestToken = newToken();
    this.guests.set(hashToken(guestToken), { tableId: id, alias });
    const inviteToken = newToken();
    const expiresAt = this.deps.clock.now() + INVITE_TTL_MS;
    this.invites.set(hashToken(inviteToken), { tableId: id, expiresAt, revoked: false });
    // The table row, invite and host go first in the table's write chain; the table's own first events follow.
    void this.deps.durable?.write(id, {
      ...(accountId ? { accounts: [{ id: accountId }] } : {}),
      table: { id, name: req.tableName, config: { ...table.config }, settings: { ...table.settings }, createdAt: new Date(this.deps.clock.now()).toISOString(), hostAccountId: accountId },
      invites: [{ tokenHash: hashToken(inviteToken), tableId: id, expiresAt, revokedAt: null }],
      participants: [{ tableId: id, alias, guestTokenHash: hashToken(guestToken), isHost: true, accountId }],
    });
    table.persistNow();
    this.deps.logger(`[vegas] table ${id} created (${req.maxSeats} seats, ${req.smallBlind}/${req.bigBlind})`);
    return { table, guestToken, inviteToken };
  }

  private inviteTable(inviteToken: string): { ok: true; table: Table } | Failure {
    const rec = this.invites.get(hashToken(inviteToken));
    const table = rec && this.tables.get(rec.tableId);
    if (!rec || !table || rec.revoked) return { ok: false, status: 404, code: "INVITE_INVALID", message: "This invite link is not valid." };
    if (this.deps.clock.now() >= rec.expiresAt) return { ok: false, status: 410, code: "INVITE_EXPIRED", message: "This invite link has expired. Ask the host for a new one." };
    return { ok: true, table };
  }

  preview(inviteToken: string): { ok: true; preview: InvitePreview } | Failure {
    const r = this.inviteTable(inviteToken);
    if (!r.ok) return r;
    const t = r.table;
    return {
      ok: true,
      preview: {
        tableName: t.name,
        hostNickname: t.hostNickname,
        variant: t.settings.variant,
        smallBlind: t.settings.smallBlind,
        bigBlind: t.settings.bigBlind,
        maxSeats: t.config.maxSeats,
        freeSeats: t.freeSeats,
        minBuyIn: t.settings.minBuyIn,
        guestsAllowed: true,
      },
    };
  }

  /**
   * Following the invite link: a participant with no seat and no nickname yet (Q5). They choose both in the seat
   * popover. A signed-in account that already has a seat at this table gets that seat back (another device), with a
   * new seat token for this tab.
   */
  join(inviteToken: string, accountId: string | null = null, seatTokens: readonly string[] = []): { ok: true; tableId: string; guestToken: string } | Failure {
    const r = this.inviteTable(inviteToken);
    if (!r.ok) return r;
    const tableId = r.table.id;
    // This browser is already at the table (an older link, another tab): the same seat, not a second one (QA-02). A
    // participant the host removed stays out (SEC-05).
    for (const seatToken of seatTokens) {
      const found = this.resolveGuest(tableId, seatToken);
      if (!found) continue;
      if (r.table.participants.get(found.alias)?.removed) return { ok: false, status: 403, code: "REMOVED", message: "The host removed you from this table." };
      return { ok: true, tableId, guestToken: seatToken };
    }
    const existing = accountId ? this.accountsOf(tableId).get(accountId) : undefined;
    // Removing a player bans their account from this table (owner, 2026-12-09; SEC-05).
    if (existing && r.table.participants.get(existing)?.removed) return { ok: false, status: 403, code: "REMOVED", message: "The host removed you from this table." };
    if (!existing && r.table.participantCount >= MAX_PARTICIPANTS_PER_TABLE) {
      // Every participant gets every snapshot: a table can't grow without limit (SEC-02).
      return { ok: false, status: 409, code: "TABLE_CROWDED", message: "This table is full of people already. Ask the host." };
    }
    const alias = existing ?? r.table.addParticipant("", false, accountId !== null);
    if (accountId) this.accountsOf(tableId).set(accountId, alias);
    // Another device of the same account: both tabs keep working (only the newest token survives a restart; the
    // account's access token reconnects any tab).
    const guestToken = this.issueSeatToken(tableId, alias, false);
    const isHost = r.table.participants.get(alias)?.isHost ?? false;
    void this.deps.durable?.write(tableId, {
      ...(accountId ? { accounts: [{ id: accountId }] } : {}),
      participants: [{ tableId, alias, guestTokenHash: hashToken(guestToken), isHost, accountId }],
    });
    r.table.persistNow();
    return { ok: true, tableId, guestToken };
  }

  /**
   * A new invite link for a table; every older one is revoked at once (SEC-05, INV-002). The new link lives as long
   * as a first one (24 hours).
   */
  replaceInvite(tableId: string): string | null {
    if (!this.tables.has(tableId)) return null;
    const revokedAt = this.deps.clock.now();
    const revoked: { tokenHash: string; tableId: string; expiresAt: number; revokedAt: number }[] = [];
    for (const [hash, rec] of this.invites) {
      if (rec.tableId !== tableId || rec.revoked) continue;
      rec.revoked = true;
      revoked.push({ tokenHash: hash, tableId, expiresAt: rec.expiresAt, revokedAt });
    }
    const inviteToken = newToken();
    const expiresAt = revokedAt + INVITE_TTL_MS;
    this.invites.set(hashToken(inviteToken), { tableId, expiresAt, revoked: false });
    void this.deps.durable?.write(tableId, { invites: [...revoked, { tokenHash: hashToken(inviteToken), tableId, expiresAt, revokedAt: null }] });
    return inviteToken;
  }

  /** The seat of a signed-in account at this table (an account reconnects from any device, HELLO with its token). */
  resolveAccount(tableId: string, accountId: string): { table: Table; alias: string } | null {
    const alias = this.accounts.get(tableId)?.get(accountId);
    const table = this.tables.get(tableId);
    return alias && table ? { table, alias } : null;
  }

  /** The alias of an account's seat at a table (one per account per table), if the table is loaded. */
  aliasOf(tableId: string, accountId: string): string | null {
    return this.accounts.get(tableId)?.get(accountId) ?? null;
  }

  /** The account a seat belongs to, if any. */
  accountOf(tableId: string, alias: string): string | null {
    for (const [account, a] of this.accounts.get(tableId) ?? []) if (a === alias) return account;
    return null;
  }

  /**
   * A guest signed in and confirmed (RQ-7, security.md §4.4): the seat moves to the account, the guest token is
   * revoked, and this tab gets a new seat token. Nothing from other sessions is touched.
   */
  linkAccount(tableId: string, alias: string, accountId: string): { ok: true; guestToken: string } | Failure {
    const table = this.tables.get(tableId);
    if (!table) return { ok: false, status: 404, code: "NOT_FOUND", message: "This table no longer exists." };
    const seats = this.accountsOf(tableId);
    const other = seats.get(accountId);
    if (other !== undefined) return { ok: false, status: 409, code: "ALREADY_LINKED", message: other === alias ? "This seat already belongs to your account." : "That account already has a seat at this table." };
    const linked = table.linkAccount(alias);
    if (!linked.ok) return { ok: false, status: 409, code: linked.code, message: linked.message };
    seats.set(accountId, alias);
    const guestToken = this.issueSeatToken(tableId, alias, true);
    const isHost = table.participants.get(alias)?.isHost ?? false;
    void this.deps.durable?.write(tableId, { accounts: [{ id: accountId }], participants: [{ tableId, alias, guestTokenHash: hashToken(guestToken), isHost, accountId }] });
    table.persistNow();
    return { ok: true, guestToken };
  }

  private accountsOf(tableId: string): Map<string, string> {
    let m = this.accounts.get(tableId);
    if (!m) this.accounts.set(tableId, (m = new Map()));
    return m;
  }

  /** A new seat token for `alias`. With `revokeOthers`, every earlier token for that seat stops working. */
  private issueSeatToken(tableId: string, alias: string, revokeOthers: boolean): string {
    if (revokeOthers) for (const [hash, g] of this.guests) if (g.tableId === tableId && g.alias === alias) this.guests.delete(hash);
    const token = newToken();
    this.guests.set(hashToken(token), { tableId, alias });
    return token;
  }

  resolveGuest(tableId: string, guestToken: string): { table: Table; alias: string } | null {
    const rec = this.guests.get(hashToken(guestToken));
    if (!rec || rec.tableId !== tableId) return null;
    const table = this.tables.get(rec.tableId);
    return table ? { table, alias: rec.alias } : null;
  }

  /**
   * Restart recovery (ADR 0005, RQ-87): puts every stored table back with its invites, guest seats and events, and
   * voids any hand that never closed. Tables without a snapshot never finished being created and are skipped.
   */
  restore(loaded: readonly LoadedTable[]): number {
    let n = 0;
    for (const t of loaded) if (this.restoreOne(t)) n += 1;
    return n;
  }

  /**
   * Loads one stored table on demand: an ended session someone opened to see its results (ADR 0005). Idempotent — a
   * table already in memory is left untouched. Returns true once the table is in memory.
   */
  restoreLazy(loaded: LoadedTable): "loaded" | "over-budget" {
    const id = loaded.table.id;
    if (this.tables.has(id)) {
      this.touch(id);
      return "loaded";
    }
    const incoming = loaded.events.length;
    this.makeRoom(incoming);
    // The memory budget is the hard limit: if it still would not fit, refuse rather than risk the server's memory. (The
    // count cap is soft — makeRoom may leave it one over when every loaded session has a viewer.)
    if (this.loadedLazyEvents + incoming > this.maxLazyEvents) return "over-budget";
    if (!this.restoreOne(loaded)) return "loaded"; // no snapshot: nothing loaded; the caller finds it absent
    this.lazy.set(id, { at: this.deps.clock.now(), events: incoming });
    this.loadedLazyEvents += incoming;
    this.armSweep();
    return "loaded";
  }

  /** Marks an on-demand session as just used, so the idle sweep and the cap keep it. A no-op for an open table. */
  touch(tableId: string): void {
    const e = this.lazy.get(tableId);
    if (e) e.at = this.deps.clock.now();
  }

  /** Before loading another on-demand session, unloads least-recently-used sessions with no live viewer until both the
   * count cap and the event budget would be met, or nothing more can be unloaded. */
  private makeRoom(incoming: number): void {
    while (this.lazy.size >= this.maxLazyTables || this.loadedLazyEvents + incoming > this.maxLazyEvents) {
      const victim = this.lruUnconnected();
      if (victim === null) break; // every loaded session has a viewer: cannot free more
      this.unload(victim);
    }
  }

  private lruUnconnected(): string | null {
    let oldest: string | null = null;
    let oldestAt = Infinity;
    for (const [id, e] of this.lazy) {
      if (this.tables.get(id)?.anyConnected) continue;
      if (e.at < oldestAt) {
        oldestAt = e.at;
        oldest = id;
      }
    }
    return oldest;
  }

  private armSweep(): void {
    if (this.sweepTimer !== null || this.lazy.size === 0) return;
    this.sweepTimer = this.deps.timers.setTimeout(() => {
      this.sweepTimer = null;
      this.sweep();
      this.armSweep();
    }, LAZY_SWEEP_MS);
  }

  /** Unloads on-demand sessions left unused for LAZY_IDLE_MS; a session with a live connection counts as in use. */
  private sweep(): void {
    const now = this.deps.clock.now();
    for (const [id, e] of [...this.lazy]) {
      if (this.tables.get(id)?.anyConnected) {
        e.at = now;
        continue;
      }
      if (now - e.at >= LAZY_IDLE_MS) this.unload(id);
    }
  }

  /** Frees an on-demand session — its table, its event-log streams, and the entries that resolve it. It reloads from
   * the store, unchanged, the next time someone opens it. */
  private unload(tableId: string): void {
    this.loadedLazyEvents -= this.lazy.get(tableId)?.events ?? 0;
    this.lazy.delete(tableId);
    this.tables.get(tableId)?.dispose();
    this.tables.delete(tableId);
    this.origins.delete(tableId);
    this.accounts.delete(tableId);
    for (const [hash, g] of this.guests) if (g.tableId === tableId) this.guests.delete(hash);
    for (const [hash, i] of this.invites) if (i.tableId === tableId) this.invites.delete(hash);
    if (this.deps.log instanceof InMemoryEventLog) this.deps.log.drop(tableId);
    this.onUnload?.(tableId);
  }

  /** Puts one stored table back in memory with its invites, guest seats and events. Tables without a snapshot never
   * finished being created and are skipped. */
  private restoreOne(t: LoadedTable): boolean {
    if (!t.snapshot) {
      this.deps.logger(`[vegas] table ${t.table.id}: no snapshot stored, not restored`);
      return false;
    }
    if (this.deps.log instanceof InMemoryEventLog)
      this.deps.log.load(t.events, (streamId, expected, got) =>
        // Only ids and seq numbers, never payload content (security.md §8.2). A gap means a row the store refused.
        this.deps.logger(`[vegas] table ${t.table.id}: stored event out of sequence on ${streamId} (expected ${expected}, got ${got}); skipped, the rest of the table is kept`),
      );
    const state = t.snapshot.state as unknown as TableSnapshotState;
    const maxSeats = typeof t.table.config.maxSeats === "number" ? t.table.config.maxSeats : state.seats.length;
    const table = new Table(t.table.id, t.table.name, { maxSeats, betweenHandsSec: this.betweenHandsSec }, this.deps, state.settings, true);
    const started = new Set<number>();
    const closed = new Set<number>();
    for (const e of t.events) {
      const m = /:hand:(\d+)$/.exec(e.streamId);
      if (m) started.add(Number(m[1]));
      if (e.streamId === `${t.table.id}:session` && (e.type === "HAND_ENDED" || e.type === "HAND_VOIDED") && typeof e.payload.handNumber === "number") closed.add(e.payload.handNumber);
    }
    table.restore(state, [...started].filter((h) => !closed.has(h)).sort((a, b) => a - b));
    this.tables.set(table.id, table);
    this.origins.set(table.id, { creator: t.table.hostAccountId ?? null, createdAt: Date.parse(t.table.createdAt) });
    for (const i of t.invites) this.invites.set(i.tokenHash, { tableId: i.tableId, expiresAt: i.expiresAt, revoked: i.revokedAt !== null });
    for (const p of t.participants) {
      if (p.guestTokenHash) this.guests.set(p.guestTokenHash, { tableId: p.tableId, alias: p.alias });
      if (p.accountId) this.accountsOf(p.tableId).set(p.accountId, p.alias);
    }
    return true;
  }

  /** End a table the owner asked to close through the database control: finishes the current hand, saves results. */
  closeTable(id: string): void {
    const t = this.tables.get(id);
    if (t && !t.isEnded) t.closeByControl();
  }

  /** Tables whose session hasn't ended (the global cap, P5). */
  openCount(): number {
    let n = 0;
    for (const t of this.tables.values()) if (!t.isEnded) n += 1;
    return n;
  }

  /** Events held in memory by all open tables, for the open-table memory budget (owner, 2026-12-28). */
  openEventTotal(): number {
    let n = 0;
    for (const t of this.tables.values()) if (!t.isEnded) n += t.eventCount;
    return n;
  }

  /**
   * If the open tables together hold OPEN_EVENTS_SHED events or more, the largest one finishes its hand, saves its
   * results and ends (owner, 2026-12-28). One a call: the next poll sheds the next if still over, so memory comes down
   * without ending every table at once. Returns the id of the table told to end, or null.
   */
  shedOverBudget(): string | null {
    if (this.openEventTotal() < this.openEventsShed) return null;
    let largest: { id: string; events: number } | null = null;
    for (const [id, t] of this.tables) {
      if (t.isEnded || t.isEnding) continue; // one already ending will bring its share down soon
      if (!largest || t.eventCount > largest.events) largest = { id, events: t.eventCount };
    }
    if (!largest) return null;
    this.deps.logger(`[vegas] open tables hold ${this.openEventTotal()} events; ending the largest (${largest.id}, ${largest.events}) to stay under the memory budget`);
    this.tables.get(largest.id)!.closeByControl();
    return largest.id;
  }

  /** P5 per-account limits: tables this account created that are still open, and how many it created in 24 hours. */
  hostedBy(accountId: string, now: number): { open: number; lastDay: number } {
    let open = 0;
    let lastDay = 0;
    for (const [id, o] of this.origins) {
      if (o.creator !== accountId) continue;
      if (now - o.createdAt < 24 * 60 * 60 * 1000) lastDay += 1;
      if (this.tables.get(id)?.isEnded === false) open += 1;
    }
    return { open, lastDay };
  }

  /** Resolves once everything queued for this table is stored, or after `ms` (replies never hang on the database). */
  async settled(tableId: string, ms = 5000): Promise<void> {
    const table = this.tables.get(tableId);
    if (!table || !this.deps.durable) return;
    table.persistNow();
    let timer: unknown;
    const wait = new Promise<void>((resolve) => (timer = this.deps.timers.setTimeout(resolve, ms)));
    await Promise.race([this.deps.durable.settled(tableId), wait]);
    this.deps.timers.clearTimeout(timer);
  }

  /** The table with this id (tests and diagnostics). */
  table(id: string): Table | undefined {
    return this.tables.get(id);
  }

  dispose(): void {
    if (this.sweepTimer !== null) this.deps.timers.clearTimeout(this.sweepTimer);
    this.sweepTimer = null;
    for (const t of this.tables.values()) t.dispose();
  }
}
