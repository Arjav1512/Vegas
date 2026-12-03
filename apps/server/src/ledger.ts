/**
 * Session ledger: a projection of the table's event log (PRD LEDG-001…007, INV-4). Pure.
 *
 * The ledger is a fold over the table's events in the order they were appended. The Table service folds each
 * event as it records it; `rebuildLedger` folds the stored log again and must give the same result. The session
 * stream marks where each hand closed (HAND_ENDED), so a rebuild can splice that hand's stream in at the same point.
 *
 * Money only moves through these events:
 *   SEAT_TAKEN (buy-in) · REBUY · STACK_ADJUSTED · HAND_CLOSED (hand results) · JACKPOT_DROP · JACKPOT_PAID ·
 *   JACKPOT_RETURNED · SEAT_LEFT (cash-out) · SESSION_ENDED (everyone still seated is cashed out).
 */
import type { LedgerEvent, LedgerRow, LedgerView, SettlementTransfer } from "@vegas/protocol";
import type { EventLog, StoredEvent } from "./eventlog";
import { settle } from "./settlement";

interface Row {
  alias: string;
  nickname: string;
  seat: number | null;
  lastSeat: number;
  joinOrder: number;
  buyIn: number;
  rebuyCount: number;
  rebuyAmount: number;
  adjustments: number;
  cashOut: number;
  stack: number;
}

export interface LedgerState {
  readonly rows: Map<string, Row>;
  readonly seatToAlias: Map<number, string>;
  readonly timeline: LedgerEvent[];
  handNumber: number;
  jackpot: { dropped: number; paid: number; returned: number } | null;
  final: boolean;
}

export function emptyLedger(): LedgerState {
  return { rows: new Map(), seatToAlias: new Map(), timeline: [], handNumber: 0, jackpot: null, final: false };
}

type Payload = Readonly<Record<string, unknown>>;
const num = (p: Payload, k: string): number => (typeof p[k] === "number" ? (p[k] as number) : 0);
const text = (p: Payload, k: string): string => (typeof p[k] === "string" ? (p[k] as string) : "");
const shares = (p: Payload): { alias: string; amount: number }[] => (Array.isArray(p.shares) ? (p.shares as { alias: string; amount: number }[]) : []);

const HAND_STREAM = /:hand:(\d+)$/;

/** Folds one stored event into the ledger (mutates and returns `s`). Events that move no chips are ignored. */
export function foldLedger(s: LedgerState, ev: StoredEvent): LedgerState {
  const p = ev.payload;
  const hand = HAND_STREAM.exec(ev.streamId);
  if (hand) {
    if (ev.type === "HAND_STARTED") s.handNumber = Number(hand[1]);
    else if (ev.type === "HAND_CLOSED") {
      for (const x of (p.stacks as { seat: number; stack: number }[]) ?? []) {
        const row = s.rows.get(s.seatToAlias.get(x.seat) ?? "");
        if (row) row.stack = x.stack;
      }
    } else if (ev.type === "JACKPOT_DROP") {
      s.jackpot ??= { dropped: 0, paid: 0, returned: 0 };
      s.jackpot.dropped += num(p, "amount");
    }
    return s;
  }
  const row = s.rows.get(text(p, "alias"));
  const note = (kind: LedgerEvent["kind"], r: Row, amount: number, by: string | null = null, reason: string | null = null) =>
    s.timeline.push({ at: ev.occurredAt, handNumber: s.handNumber, kind, alias: r.alias, nickname: r.nickname, amount, by, reason });
  switch (ev.type) {
    case "SEAT_TAKEN": {
      const alias = text(p, "alias");
      const seat = num(p, "seat");
      const buyIn = num(p, "buyIn");
      const r = row ?? { alias, nickname: "", seat: null, lastSeat: seat, joinOrder: s.rows.size, buyIn: 0, rebuyCount: 0, rebuyAmount: 0, adjustments: 0, cashOut: 0, stack: 0 };
      Object.assign(r, { nickname: text(p, "nickname"), seat, lastSeat: seat });
      r.buyIn += buyIn;
      r.stack += buyIn;
      s.rows.set(alias, r);
      s.seatToAlias.set(seat, alias);
      note("BUY_IN", r, buyIn);
      break;
    }
    case "SEATS_SHUFFLED":
      s.seatToAlias.clear();
      for (const x of (p.seats as { seat: number; alias: string }[]) ?? []) {
        s.seatToAlias.set(x.seat, x.alias);
        const r = s.rows.get(x.alias);
        if (r) Object.assign(r, { seat: x.seat, lastSeat: x.seat });
      }
      break;
    case "REBUY":
      if (!row) break;
      row.rebuyCount += 1;
      row.rebuyAmount += num(p, "amount");
      row.stack += num(p, "amount");
      note("REBUY", row, num(p, "amount"));
      break;
    case "STACK_ADJUSTED":
      if (!row) break;
      row.adjustments += num(p, "delta");
      row.stack += num(p, "delta");
      note("ADJUSTMENT", row, num(p, "delta"), text(p, "byNickname") || null, text(p, "reason") || null);
      break;
    case "JACKPOT_PAID":
    case "JACKPOT_RETURNED":
      s.jackpot ??= { dropped: 0, paid: 0, returned: 0 };
      for (const sh of shares(p)) {
        const r = s.rows.get(sh.alias);
        if (!r) continue;
        r.stack += sh.amount;
        if (ev.type === "JACKPOT_PAID") s.jackpot.paid += sh.amount;
        else s.jackpot.returned += sh.amount;
        note(ev.type, r, sh.amount);
      }
      break;
    case "SEAT_LEFT":
      if (!row) break;
      if (row.seat !== null && s.seatToAlias.get(row.seat) === row.alias) s.seatToAlias.delete(row.seat);
      row.seat = null;
      // After the session ended everyone was already cashed out; leaving then moves no chips.
      if (!s.final) cashOut(row, note);
      break;
    case "SESSION_ENDED":
      s.final = true;
      // Everyone still seated is cashed out, and so is anyone who left but was owed chips back from the jackpot.
      for (const r of s.rows.values()) if (r.seat !== null || r.stack > 0) cashOut(r, note);
      break;
  }
  return s;
}

function cashOut(r: Row, note: (kind: LedgerEvent["kind"], r: Row, amount: number) => void): void {
  r.cashOut += r.stack;
  note("CASH_OUT", r, r.stack);
  r.stack = 0;
}

/** Rebuilds the ledger from the stored log alone: the session stream, with each closed hand's stream spliced in. */
export function rebuildLedger(log: EventLog, tableId: string): LedgerState {
  const s = emptyLedger();
  for (const ev of log.read(`${tableId}:session`)) {
    if (ev.type === "HAND_ENDED") for (const h of log.read(`${tableId}:hand:${num(ev.payload, "handNumber")}`)) foldLedger(s, h);
    foldLedger(s, ev);
  }
  return s;
}

/** Players ordered by seat (leavers by the seat they last had), then join order: the settlement tie-break. */
function ordered(s: LedgerState): Row[] {
  return [...s.rows.values()].sort((a, b) => a.lastSeat - b.lastSeat || a.joinOrder - b.joinOrder);
}

const netOf = (r: Row) => r.cashOut + r.stack - (r.buyIn + r.rebuyAmount + r.adjustments);

export function ledgerView(s: LedgerState): LedgerView {
  const rows: LedgerRow[] = ordered(s).map((r) => ({
    alias: r.alias,
    nickname: r.nickname,
    seat: r.seat,
    buyIn: r.buyIn,
    rebuys: { count: r.rebuyCount, amount: r.rebuyAmount },
    adjustments: r.adjustments,
    cashOut: r.cashOut,
    stack: r.stack,
    net: netOf(r),
  }));
  const jp = s.jackpot ? { ...s.jackpot, balance: s.jackpot.dropped - s.jackpot.paid - s.jackpot.returned } : null;
  const sum = (f: (r: LedgerRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  // The jackpot line holds chips for players: counting it as a stack (and net) makes the total row zero.
  const held = jp?.balance ?? 0;
  const totals = {
    buyIn: sum((r) => r.buyIn),
    rebuys: sum((r) => r.rebuys.amount),
    adjustments: sum((r) => r.adjustments),
    cashOut: sum((r) => r.cashOut),
    stack: sum((r) => r.stack) + held,
    net: sum((r) => r.net) + held,
  };
  let settlement: SettlementTransfer[] | null = null;
  if (s.final && totals.net === 0 && held === 0) {
    const name = new Map(rows.map((r) => [r.alias, r.nickname]));
    settlement = settle(rows.map((r) => ({ id: r.alias, net: r.net }))).map((t) => ({ from: t.from, fromNickname: name.get(t.from)!, to: t.to, toNickname: name.get(t.to)!, amount: t.amount }));
  }
  return { rows, totals, jackpot: jp, timeline: [...s.timeline], final: s.final, settlement };
}
