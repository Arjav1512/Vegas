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
 * The timeline also shows context (P8): SESSION_STARTED, SEAT_REQUESTED, each hand's winners (POT_AWARDED),
 * BOUNTY_PAID, BLINDS_UP and HIGH_HAND_SET.
 * Settle up (P4): SETTLEMENT_PLANNED fixes the final list (with ids) when the session ends; SETTLEMENT_PAYMENT_RECORDED
 * and SETTLEMENT_PAYMENT_REVERSED add payments and reversals. SETTLEMENT_MARKED (the paid toggle before P4) is still
 * read for sessions that ended before P4.
 */
import type { LedgerEvent, LedgerRow, LedgerView, SettlementTransfer } from "@vegas/protocol";
import { paidOf, paymentView, type PaymentRow } from "./persist/store";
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
  /** When the session ended (E7); null while it runs. */
  endedAt: string | null;
  /** This hand's winnings by seat, with the hand name of the biggest portion, until HAND_CLOSED. */
  won: Map<number, { amount: number; handName: string | null; best: number }>;
  /** Settle-up transfers marked paid, by "from>to>amount" (sessions that ended before P4). */
  readonly paid: Set<string>;
  /** The final settle-up list, fixed when the session ended (P4); null before, and for sessions before P4. */
  planned: { id: string; from: string; to: string; amount: number }[] | null;
  /** Payments and reversals, in the order recorded (P4). */
  readonly payments: PaymentRow[];
  /** Nicknames of everyone who recorded a payment (the host may have no ledger row). */
  readonly recorders: Map<string, string>;
  /** Hands closed so far (P7 tile); a hand in progress does not count, so a rebuild gives the same number. */
  handsClosed: number;
}

export function emptyLedger(): LedgerState {
  return { rows: new Map(), seatToAlias: new Map(), timeline: [], handNumber: 0, jackpot: null, final: false, endedAt: null, won: new Map(), paid: new Set(), planned: null, payments: [], recorders: new Map(), handsClosed: 0 };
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
  const context = (kind: LedgerEvent["kind"], alias: string, nickname: string, amount: number, detail: string | null) =>
    s.timeline.push({ at: ev.occurredAt, handNumber: s.handNumber, kind, alias, nickname, amount, by: null, reason: null, detail });
  const bySeat = (seat: number) => s.rows.get(s.seatToAlias.get(seat) ?? "");
  if (hand) {
    if (ev.type === "HAND_STARTED") {
      s.handNumber = Number(hand[1]);
      s.won = new Map();
    } else if (ev.type === "POT_AWARDED") {
      for (const sh of (p.shares as { seat: number; amount: number }[]) ?? []) {
        const w = s.won.get(sh.seat) ?? { amount: 0, handName: null, best: 0 };
        w.amount += sh.amount;
        if (sh.amount > w.best) Object.assign(w, { best: sh.amount, handName: typeof p.handName === "string" ? p.handName : null });
        s.won.set(sh.seat, w);
      }
    } else if (ev.type === "BOUNTY_PAID") {
      const r = bySeat(num(p, "winner"));
      if (r) context("BOUNTY", r.alias, r.nickname, num(p, "total"), null);
    } else if (ev.type === "HAND_CLOSED") {
      s.handsClosed += 1;
      for (const [seat, w] of s.won) {
        const r = bySeat(seat);
        if (r && w.amount > 0) context("HAND_WON", r.alias, r.nickname, w.amount, w.handName);
      }
      s.won = new Map();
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
  const note = (kind: LedgerEvent["kind"], r: Row, amount: number, by: string | null = null, reason: string | null = null, detail: string | null = null) =>
    s.timeline.push({ at: ev.occurredAt, handNumber: s.handNumber, kind, alias: r.alias, nickname: r.nickname, amount, by, reason, detail });
  switch (ev.type) {
    case "SESSION_STARTED": {
      const st = (p.settings ?? {}) as { variant?: string; smallBlind?: number; bigBlind?: number };
      const game = st.variant === "PLO4" ? "PLO" : st.variant === "PIN" ? "Pineapple" : st.variant === "DBO" ? "Double board PLO" : "NLH";
      context("SESSION_STARTED", "", "", 0, `${game} ${st.smallBlind ?? 1}/${st.bigBlind ?? 2}`);
      break;
    }
    case "SEAT_REQUESTED":
      context("SEAT_REQUESTED", text(p, "alias"), text(p, "nickname"), 0, String(num(p, "seat")));
      break;
    case "BLINDS_UP":
      context("LEVEL_UP", "", "", num(p, "level") + 1, `${num(p, "smallBlind")}/${num(p, "bigBlind")}`);
      break;
    case "HIGH_HAND_SET":
      context("HIGH_HAND", text(p, "alias"), text(p, "nickname"), 0, text(p, "handName") || null);
      break;
    case "SETTLEMENT_PLANNED":
      s.planned = ((p.transfers as { id: string; from: string; to: string; amount: number }[]) ?? []).map((t) => ({ id: t.id, from: t.from, to: t.to, amount: t.amount }));
      break;
    case "SETTLEMENT_PAYMENT_RECORDED":
    case "SETTLEMENT_PAYMENT_REVERSED":
      s.payments.push({ id: text(p, "paymentId"), settlementId: text(p, "settlementId"), amount: num(p, "amount"), reverses: ev.type === "SETTLEMENT_PAYMENT_REVERSED" ? text(p, "reverses") : null, recordedBy: text(p, "by"), recordedAt: ev.occurredAt });
      s.recorders.set(text(p, "by"), text(p, "byNickname"));
      break;
    case "SETTLEMENT_MARKED": {
      const key = `${text(p, "from")}>${text(p, "to")}>${num(p, "amount")}`;
      if (p.paid === true) s.paid.add(key);
      else s.paid.delete(key);
      break;
    }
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
      note("BUY_IN", r, buyIn, null, null, String(seat));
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
      note("REBUY", row, num(p, "amount"), text(p, "byNickname") || null);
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
      s.endedAt = ev.occurredAt;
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
  // The fewest transfers from the nets: final once the session has ended, a preview while it runs (P9). Once the
  // session ended (P4), the list fixed then, with the payments recorded against each settlement.
  let transfers: SettlementTransfer[] | null = null;
  const name = new Map(rows.map((r) => [r.alias, r.nickname]));
  if (s.final && s.planned) {
    const nicknames = Object.fromEntries([...s.recorders, ...name]);
    transfers = s.planned.map((t) => {
      const mine = s.payments.filter((x) => x.settlementId === t.id);
      const paidAmount = paidOf(mine);
      return { id: t.id, from: t.from, fromNickname: name.get(t.from) ?? "", to: t.to, toNickname: name.get(t.to) ?? "", amount: t.amount, paid: paidAmount >= t.amount, paidAmount, payments: paymentView(mine, nicknames) };
    });
  } else if (totals.net === 0 && held === 0) {
    transfers = settle(rows.map((r) => ({ id: r.alias, net: r.net }))).map((t) => ({
      from: t.from,
      fromNickname: name.get(t.from)!,
      to: t.to,
      toNickname: name.get(t.to)!,
      amount: t.amount,
      paid: s.paid.has(`${t.from}>${t.to}>${t.amount}`),
    }));
  }
  return { rows, totals, jackpot: jp, timeline: [...s.timeline], final: s.final, settlement: s.final ? transfers : null, preview: s.final ? null : transfers, hands: s.handsClosed, endedAt: s.endedAt };
}
