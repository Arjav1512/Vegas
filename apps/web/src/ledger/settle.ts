// Settle up after a session (P4; docs/design-system/screens/L2SettleUp.md, L3RecordPayment.md, L4Payments.md): one
// model for a settlement row, whether it comes from the table's ledger (E7, P9) or the lifetime ledger (L2). Chips
// only (INV-12).
import { withinResultsWindow, type AccountSettlement, type SettlementPayment, type SettlementTransfer } from "@vegas/protocol";

export type SettleStatus = "outstanding" | "partly" | "paid";

export interface SettleItem {
  readonly id: string;
  /** "You", "Raj", "Sam (guest)": the payer as the row shows it. */
  readonly from: string;
  /** "you", "Raj", "Sam (guest)". */
  readonly to: string;
  /** Plain nicknames, for sentences ("what Raj owes you"). */
  readonly fromName: string;
  readonly toName: string;
  readonly youPay: boolean;
  readonly youGet: boolean;
  readonly amount: number;
  readonly paid: number;
  readonly payments: readonly SettlementPayment[];
  /** The viewer may record and reverse payments here (P4 §3). */
  readonly canRecord: boolean;
  /** "Friday Night, Nov 29" in the lifetime ledger; null at the table (it's this session). */
  readonly where: string | null;
  /** The viewer's alias at that table: their own entries read "You recorded a payment". */
  readonly me: string | null;
}

export const statusOf = (i: Pick<SettleItem, "amount" | "paid">): SettleStatus => (i.paid >= i.amount ? "paid" : i.paid > 0 ? "partly" : "outstanding");
export const leftOf = (i: Pick<SettleItem, "amount" | "paid">): number => Math.max(0, i.amount - i.paid);

/** "Nov 29" in the viewer's time zone. */
export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** "Nov 29, 23:41". */
export function dateTime(iso: string): string {
  return `${shortDate(iso)}, ${new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}`;
}

/**
 * A row from the table's final ledger. The payer and the payee may always record; the host and co-hosts while the
 * results window is open (30 days, OQ-3). The server checks the same.
 */
export function fromTransfer(t: SettlementTransfer, you: string, canManage: boolean, endedAt: string | null, now: number): SettleItem | null {
  if (!t.id) return null;
  const youPay = t.from === you;
  const youGet = t.to === you;
  const managing = canManage && endedAt !== null && withinResultsWindow(endedAt, now);
  return {
    id: t.id,
    from: youPay ? "You" : t.fromNickname,
    to: youGet ? "you" : t.toNickname,
    fromName: t.fromNickname,
    toName: t.toNickname,
    youPay,
    youGet,
    amount: t.amount,
    paid: t.paidAmount ?? 0,
    payments: t.payments ?? [],
    canRecord: youPay || youGet || managing,
    where: null,
    me: you,
  };
}

/** A row from the lifetime ledger: always the viewer's own (payer or payee), who may record it. */
export function fromAccount(s: AccountSettlement): SettleItem {
  const label = (p: AccountSettlement["from"], you: string) => (p.you ? you : p.guest ? `${p.nickname} (guest)` : p.nickname);
  return {
    id: s.id,
    from: label(s.from, "You"),
    to: label(s.to, "you"),
    fromName: s.from.nickname,
    toName: s.to.nickname,
    youPay: s.from.you,
    youGet: s.to.you,
    amount: s.amount,
    paid: s.paid,
    payments: s.payments,
    canRecord: true,
    where: `${s.tableName}, ${shortDate(s.endedAt)}`,
    me: s.you,
  };
}

/** The row's second line: where (lifetime ledger) and, when partly paid, "60 paid, 80 left". */
export function subLine(i: SettleItem): string | undefined {
  const progress = statusOf(i) === "partly" ? `${i.paid} paid · ${leftOf(i)} left` : null;
  if (i.where && progress) return `${i.where} · ${i.paid} paid, ${leftOf(i)} left`;
  return i.where ?? progress ?? undefined;
}

/** "You pay Raj", "Nina pays you". */
export const whoLine = (i: SettleItem): string => `${i.from} ${i.youPay ? "pay" : "pays"} ${i.to}`;

/** L5: "what you owe Raj", "what Raj owes you", "what Ollie owes Raj". */
export function owedPhrase(i: SettleItem): string {
  if (i.youPay) return `what you owe ${i.toName}`;
  if (i.youGet) return `what ${i.fromName} owes you`;
  return `what ${i.fromName} owes ${i.toName}`;
}

/** E7 and P9: "2 of 8 paid · 2 partly paid". */
export function countLine(items: readonly Pick<SettleItem, "amount" | "paid">[]): string {
  const paid = items.filter((i) => statusOf(i) === "paid").length;
  const partly = items.filter((i) => statusOf(i) === "partly").length;
  return `${paid} of ${items.length} paid${partly ? ` · ${partly} partly paid` : ""}`;
}

/** L3's check before Record is enabled: a whole number of chips from 1 to what's left. */
export function amountProblem(text: string, left: number): string | null {
  if (text.trim() === "") return "";
  if (!/^\d+$/.test(text.trim())) return "Enter a whole number of chips, at least 1.";
  const n = Number(text.trim());
  if (n < 1) return "Enter a whole number of chips, at least 1.";
  if (n > left) return `That's more than the ${left} left.`;
  return null;
}
