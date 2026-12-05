/**
 * In-memory registry of tables, invites and guest sessions (ADR 0002 interim storage).
 * Stores only SHA-256 hashes of invite and guest tokens (security.md §6, §4.3).
 */
import type { CreateTableRequest, ErrorCode, InvitePreview } from "@vegas/protocol";
import { Table, type TableDeps } from "./table";
import { hashToken, newId, newToken } from "./tokens";

export const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
export const BETWEEN_HANDS_SEC = 5;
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

  /** betweenHandsSec: the pause after each hand; only the end-to-end test server changes it (main.ts). */
  constructor(
    private readonly deps: TableDeps,
    private readonly betweenHandsSec: number = BETWEEN_HANDS_SEC,
  ) {}

  createTable(req: CreateTableRequest): { table: Table; guestToken: string; inviteToken: string } {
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
    const alias = table.addParticipant(req.hostNickname, true);
    const guestToken = newToken();
    this.guests.set(hashToken(guestToken), { tableId: id, alias });
    const inviteToken = newToken();
    this.invites.set(hashToken(inviteToken), { tableId: id, expiresAt: this.deps.clock.now() + INVITE_TTL_MS, revoked: false });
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

  /** Following the invite link: a participant with no seat and no nickname yet (Q5). They choose both in the seat popover. */
  join(inviteToken: string): { ok: true; tableId: string; guestToken: string } | Failure {
    const r = this.inviteTable(inviteToken);
    if (!r.ok) return r;
    const alias = r.table.addParticipant("", false);
    const guestToken = newToken();
    this.guests.set(hashToken(guestToken), { tableId: r.table.id, alias });
    return { ok: true, tableId: r.table.id, guestToken };
  }

  resolveGuest(tableId: string, guestToken: string): { table: Table; alias: string } | null {
    const rec = this.guests.get(hashToken(guestToken));
    if (!rec || rec.tableId !== tableId) return null;
    const table = this.tables.get(rec.tableId);
    return table ? { table, alias: rec.alias } : null;
  }

  /** The table with this id (tests and diagnostics). */
  table(id: string): Table | undefined {
    return this.tables.get(id);
  }

  dispose(): void {
    for (const t of this.tables.values()) t.dispose();
  }
}
