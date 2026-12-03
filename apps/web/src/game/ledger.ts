/**
 * Ledger helpers for the ledger panel: number formatting and the CSV download. Pure; the ledger itself comes from
 * the server (a projection of the event log, PRD LEDG-007).
 */
import type { LedgerEvent, LedgerView } from "@vegas/protocol";

export function formatNet(n: number): string {
  if (n === 0) return "0";
  return `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString("en-US")}`;
}

export const EVENT_LABEL: Record<LedgerEvent["kind"], string> = {
  BUY_IN: "Buy-in",
  REBUY: "Rebuy",
  ADJUSTMENT: "Stack adjusted",
  CASH_OUT: "Cash-out",
  JACKPOT_PAID: "Jackpot paid",
  JACKPOT_RETURNED: "Jackpot returned",
};

/** One timeline line in plain words, e.g. "Host set Cat's stack +20 (Paid in cash)". */
export function describeEvent(e: LedgerEvent): string {
  const amt = e.amount.toLocaleString("en-US");
  switch (e.kind) {
    case "BUY_IN":
      return `${e.nickname} bought in for ${amt}`;
    case "REBUY":
      return `${e.nickname} added ${amt}`;
    case "ADJUSTMENT":
      return `${e.by ?? "The host"} adjusted ${e.nickname}'s stack by ${formatNet(e.amount)}${e.reason ? ` (${e.reason})` : ""}`;
    case "CASH_OUT":
      return `${e.nickname} cashed out ${amt}`;
    case "JACKPOT_PAID":
      return `${e.nickname} won ${amt} from the jackpot`;
    case "JACKPOT_RETURNED":
      return `${e.nickname} got ${amt} back from the jackpot`;
  }
}

/**
 * A spreadsheet-safe CSV cell (RFC 4180 quoting). Text that a spreadsheet would run as a formula (= + - @, tab,
 * carriage return) gets a leading apostrophe, so a nickname can never become a formula. Numbers are left as numbers.
 */
export function csvCell(v: string | number | null): string {
  if (v === null) return "";
  if (typeof v === "number") return String(v);
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const line = (cells: (string | number | null)[]) => cells.map(csvCell).join(",");

/** The ledger as CSV: one row per player, the total row, the jackpot line if any, then the timeline and settlement. */
export function ledgerCsv(l: LedgerView, tableName: string): string {
  const out: string[] = [];
  out.push(line(["Vegas ledger", tableName]));
  out.push(line([l.final ? "Final (session ended)" : "Live (stacks as of the end of the last hand)"]));
  out.push(line(["Play chips only. Settle up outside the app."]));
  out.push("");
  out.push(line(["Player", "Buy-in", "Rebuys", "Rebuy chips", "Adjustments", "Cash-out", "Stack", "Net"]));
  for (const r of l.rows) out.push(line([r.nickname, r.buyIn, r.rebuys.count, r.rebuys.amount, r.adjustments, r.cashOut, r.stack, r.net]));
  if (l.jackpot) out.push(line(["Session jackpot (held for players)", null, null, null, null, null, l.jackpot.balance, l.jackpot.balance]));
  const t = l.totals;
  out.push(line(["Total", t.buyIn, l.rows.reduce((a, r) => a + r.rebuys.count, 0), t.rebuys, t.adjustments, t.cashOut, t.stack, t.net]));
  out.push("");
  out.push(line(["Time (UTC)", "Hand", "Event", "Player", "Amount", "By", "Reason"]));
  for (const e of l.timeline) out.push(line([e.at, e.handNumber, EVENT_LABEL[e.kind], e.nickname, e.amount, e.by, e.reason]));
  if (l.settlement) {
    out.push("");
    out.push(line(["Settle up: from", "To", "Chips"]));
    for (const s of l.settlement) out.push(line([s.fromNickname, s.toNickname, s.amount]));
  }
  return out.join("\r\n") + "\r\n";
}

/** File name for the download, e.g. "vegas-ledger-friday-game-2026-12-04.csv". */
export function csvFileName(tableName: string, now: Date): string {
  const slug = tableName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "table";
  return `vegas-ledger-${slug}-${now.toISOString().slice(0, 10)}.csv`;
}
