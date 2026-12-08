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
  SESSION_STARTED: "Session started",
  SEAT_REQUESTED: "Seat requested",
  HAND_WON: "Hand won",
  BOUNTY: "7-2 bounty",
  LEVEL_UP: "Blinds up",
  HIGH_HAND: "High hand",
};

/** Events that move chips (the Players table and the "Chips" filter). */
export const MONEY_KINDS: ReadonlySet<LedgerEvent["kind"]> = new Set(["BUY_IN", "REBUY", "ADJUSTMENT", "CASH_OUT", "JACKPOT_PAID", "JACKPOT_RETURNED"]);

export type TimelineFilter = "all" | "chips" | "hands" | "seats";

/** P8 filters (NEW): Chips moved chips (and the bounty); Hands is play; Seats is who sat, asked or left. */
export function inFilter(e: LedgerEvent, f: TimelineFilter): boolean {
  if (f === "all") return true;
  if (f === "chips") return MONEY_KINDS.has(e.kind) || e.kind === "BOUNTY";
  if (f === "hands") return e.kind === "HAND_WON" || e.kind === "BOUNTY" || e.kind === "LEVEL_UP" || e.kind === "HIGH_HAND" || e.kind === "SESSION_STARTED";
  return e.kind === "BUY_IN" || e.kind === "SEAT_REQUESTED" || e.kind === "CASH_OUT";
}

export interface TimelineLine {
  readonly icon: "trophy" | "plus" | "edit" | "user" | "spark" | "clock" | "play" | "door" | "ledger";
  readonly text: string;
  /** "+200", "−35"; absent for rows that move no chips. */
  readonly amount?: string;
}

/**
 * One P8 timeline row in the design's words ("Hand #48 · Maya won 240 with three kings", "Leo added chips · approved by
 * you"), naming you as "you".
 */
export function timelineLine(e: LedgerEvent, you: string): TimelineLine {
  const who = e.alias === you ? "You" : e.nickname;
  const by = (n: string | null) => (n ? ` · by ${n}` : "");
  const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
  const amt = e.amount.toLocaleString("en-US");
  switch (e.kind) {
    case "HAND_WON":
      return { icon: "trophy", text: `Hand #${e.handNumber} · ${who} won ${amt}${e.detail ? ` with ${lower(e.detail)}` : ""}` };
    case "REBUY":
      return { icon: "plus", text: `${who} added chips${e.by ? ` · approved by ${e.by}` : ""}`, amount: formatNet(e.amount) };
    case "ADJUSTMENT":
      return { icon: "edit", text: `${e.alias === you ? "Your" : `${e.nickname}'s`} stack ${formatNet(e.amount)}${e.reason ? ` · ${e.reason}` : ""}${by(e.by)}`, amount: formatNet(e.amount) };
    case "SEAT_REQUESTED":
      return { icon: "user", text: `${who} asked for seat ${e.detail ?? ""}`.trim() };
    case "BOUNTY":
      return { icon: "spark", text: `7-2 bounty · ${e.alias === you ? "you" : e.nickname} won it`, amount: formatNet(e.amount) };
    case "LEVEL_UP":
      return { icon: "clock", text: `Level ${e.amount} · blinds ${e.detail ?? ""}`.trim() };
    case "BUY_IN":
      return { icon: "user", text: `${who} sat in seat ${e.detail ?? "?"} · buy-in ${amt}`, amount: formatNet(e.amount) };
    case "HIGH_HAND":
      return { icon: "trophy", text: `High hand · ${e.alias === you ? "you" : e.nickname}${e.detail ? ` · ${lower(e.detail)}` : ""}` };
    case "SESSION_STARTED":
      return { icon: "play", text: `Session started${e.detail ? ` · ${e.detail}` : ""}` };
    case "CASH_OUT":
      return { icon: "door", text: `${who} cashed out ${amt}` };
    case "JACKPOT_PAID":
      return { icon: "trophy", text: `${who} won from the bad beat jackpot`, amount: formatNet(e.amount) };
    case "JACKPOT_RETURNED":
      return { icon: "ledger", text: `${who} got chips back from the jackpot`, amount: formatNet(e.amount) };
  }
}

/** P9 "Copy summary" (NEW): the settle-up list as plain text for the group chat. */
export function settleSummary(tableName: string, transfers: readonly { fromNickname: string; toNickname: string; amount: number; paid: boolean; paidAmount?: number | undefined }[], final: boolean): string {
  const head = `${tableName} · settle up${final ? "" : " (so far)"}`;
  if (transfers.length === 0) return `${head}\nEveryone is square.`;
  // P4: "Priya pays Maya 204 (100 paid, 104 left)".
  const state = (t: (typeof transfers)[number]) => (t.paid ? " (paid)" : t.paidAmount ? ` (${t.paidAmount} paid, ${t.amount - t.paidAmount} left)` : "");
  return [head, ...transfers.map((t) => `${t.fromNickname} pays ${t.toNickname} ${t.amount}${state(t)}`), "Play chips only."].join("\n");
}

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
    default:
      return timelineLine(e, "").text;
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
    out.push(line(["Settle up: from", "To", "Chips", "Paid", "Left"]));
    for (const s of l.settlement) {
      const paid = s.paidAmount ?? (s.paid ? s.amount : 0);
      out.push(line([s.fromNickname, s.toNickname, s.amount, paid, s.amount - paid]));
    }
  }
  return out.join("\r\n") + "\r\n";
}

/** File name for the download, e.g. "vegas-ledger-friday-game-2026-12-04.csv". */
export function csvFileName(tableName: string, now: Date): string {
  const slug = tableName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "table";
  return `vegas-ledger-${slug}-${now.toISOString().slice(0, 10)}.csv`;
}

/** When the session started (server ms), from the ledger timeline's first row; null before the ledger arrives. */
export function sessionStart(l: LedgerView | null): number | null {
  const e = l?.timeline.find((x) => x.kind === "SESSION_STARTED");
  return e ? Date.parse(e.at) : null;
}

/** When the session ended (E7); null while it runs. */
export function sessionEnd(l: LedgerView | null): number | null {
  return l?.endedAt ? Date.parse(l.endedAt) : null;
}

/** "2h 14m", "14m", "0m": a session's length. */
export function formatDuration(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${m % 60}m` : `${m}m`;
}

/** P14 tile: the biggest pot so far (the most won in one hand, all winners together). */
export function biggestPot(l: LedgerView | null): number {
  const byHand = new Map<number, number>();
  for (const e of l?.timeline ?? []) if (e.kind === "HAND_WON") byHand.set(e.handNumber, (byHand.get(e.handNumber) ?? 0) + e.amount);
  return Math.max(0, ...byHand.values());
}
