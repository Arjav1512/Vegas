/**
 * Create-table and buy-in validation (client side, mirrored by the server's protocol validators).
 * Whole positive numbers only: no leading zeros, decimals, signs, spaces or exponents.
 */
import { LIMITS } from "@vegas/protocol";

export type TableField = "tableName" | "hostNickname" | "smallBlind" | "bigBlind" | "maxSeats" | "minBuyIn" | "actionTimeoutSec";
export type TableForm = Record<TableField, string>;

export interface ValidTable {
  readonly tableName: string;
  readonly hostNickname: string;
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly maxSeats: number;
  readonly minBuyIn: number;
  readonly actionTimeoutSec: number;
}

// The chip maximums (owner, 2026-12-09; SEC-04), the same as the server's.
const BLIND_MAX: number = LIMITS.blind.max;
const BUY_IN_MAX: number = LIMITS.buyIn.max;

/** A whole positive number written plainly ("40", not "040", "4.0", "+40" or "4e1"), or null. */
export function parseWhole(text: string, max = BUY_IN_MAX): number | null {
  if (!/^[1-9][0-9]*$/.test(text)) return null;
  const n = Number(text);
  return Number.isSafeInteger(n) && n <= max ? n : null;
}

function wholeError(text: string, label: string, max: number): string | null {
  if (text.trim() === "") return `Enter the ${label}.`;
  if (/^0[0-9]+$/.test(text)) return `Write the ${label} without leading zeros.`;
  if (parseWhole(text, max) === null) return `The ${label} must be a whole number of 1 or more${max < BUY_IN_MAX ? ` (up to ${max.toLocaleString("en-US")})` : ""}.`;
  return null;
}

export function validateTableForm(form: TableForm): { value: ValidTable | null; errors: Partial<Record<TableField, string>> } {
  const errors: Partial<Record<TableField, string>> = {};
  const name = form.tableName.trim();
  if (name.length < 1 || name.length > 40) errors.tableName = "Give the table a name (up to 40 characters).";
  const nick = form.hostNickname.trim();
  if ([...nick].length < 2 || [...nick].length > 20) errors.hostNickname = "Your nickname needs 2–20 characters.";

  const sbErr = wholeError(form.smallBlind, "small blind", BLIND_MAX);
  const bbErr = wholeError(form.bigBlind, "big blind", BLIND_MAX);
  const minErr = wholeError(form.minBuyIn, "minimum buy-in", BUY_IN_MAX);
  const timerErr = wholeError(form.actionTimeoutSec, "turn timer", 120);
  if (sbErr) errors.smallBlind = sbErr;
  if (bbErr) errors.bigBlind = bbErr;
  if (minErr) errors.minBuyIn = minErr;
  if (timerErr) errors.actionTimeoutSec = timerErr;

  const sb = parseWhole(form.smallBlind, BLIND_MAX);
  const bb = parseWhole(form.bigBlind, BLIND_MAX);
  const min = parseWhole(form.minBuyIn);
  const timer = parseWhole(form.actionTimeoutSec, 120);
  const seats = parseWhole(form.maxSeats, 9);
  if (sb !== null && bb !== null && sb > bb) errors.bigBlind = "The big blind must be at least the small blind.";
  if (bb !== null && min !== null && min < bb) errors.minBuyIn = `The minimum buy-in must be at least the big blind (${bb}).`;
  if (timer !== null && timer < 10) errors.actionTimeoutSec = "The turn timer must be 10–120 seconds.";
  if (seats === null || seats < 2) errors.maxSeats = "Choose 2–9 seats.";

  if (Object.keys(errors).length > 0 || sb === null || bb === null || min === null || timer === null || seats === null) return { value: null, errors };
  return { value: { tableName: name, hostNickname: nick, smallBlind: sb, bigBlind: bb, maxSeats: seats, minBuyIn: min, actionTimeoutSec: timer }, errors };
}

/** Error for a buy-in or rebuy amount, or null when it is valid (at least the minimum, no maximum). */
export function buyInError(text: string, minBuyIn: number): string | null {
  const err = wholeError(text, "amount", BUY_IN_MAX);
  if (err) return err;
  return parseWhole(text)! < minBuyIn ? `Buy in with at least ${minBuyIn.toLocaleString("en-US")}.` : null;
}
