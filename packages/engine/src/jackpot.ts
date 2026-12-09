/**
 * Bad beat qualification, payout split and high hand (game-rules.md §16.2, §16.3). Pure functions over a settled
 * hand; the Table service holds the jackpot balance across hands.
 */
import type { Card } from "./cards";
import { evaluateHand, type HandValue } from "./evaluator";
import { splitAmount } from "./pots";
import type { HandState } from "./types";

/** Qualifier choices for the losing hand (OQ-6 interim default: four eights or better). */
export const BAD_BEAT_QUALIFIERS = {
  ACES_FULL: evaluateHand(["As", "Ah", "Ad", "2c", "2d"]),
  QUAD_EIGHTS: evaluateHand(["8s", "8h", "8d", "8c", "2s"]),
  STRAIGHT_FLUSH: evaluateHand(["5s", "4s", "3s", "2s", "As"]),
} as const;
export type BadBeatQualifier = keyof typeof BAD_BEAT_QUALIFIERS;

export interface BadBeatRules {
  /** Minimum seats dealt in (default 4, RQ-24). */
  readonly minDealtIn: number;
  /** The losing hand must be at least this value. */
  readonly minLosingValue: HandValue;
}

/**
 * A hand qualifies only if: it reached showdown with one run and one board and was not a bomb pot; enough seats were
 * dealt in; the best losing hand ranks at or above the qualifier, uses both hole cards in its best five (always true
 * in Omaha), and lost the main pot to a better hand. Returns the loser and the main-pot winner, or null.
 * The engine shows every hand that could qualify (HandModifiers.badBeat), so the result never depends on showdown order.
 */
export function qualifiesBadBeat(state: HandState, rules: BadBeatRules): { loser: number; winner: number } | null {
  const r = state.result;
  if (!r || r.endedBy !== "SHOWDOWN" || r.runs !== 1 || state.boardsCount !== 1 || state.modifiers.bombPot > 0) return null;
  if (state.seats.length < rules.minDealtIn) return null;
  const main = r.pots[0]?.portions[0];
  if (!main) return null;
  const winners = new Set(main.winners);
  const best = Math.max(...r.reveals.filter((x) => winners.has(x.seat)).map((x) => x.values[0]!));
  let loser: { seat: number; value: number } | null = null;
  // Clockwise from the button, so a tie between equal losing hands never depends on who showed first.
  const pos = (seat: number) => (seat > state.button ? seat - state.button : seat - state.button + 100);
  const ordered = [...r.reveals].sort((a, b) => pos(a.seat) - pos(b.seat));
  for (const rev of ordered) {
    if (winners.has(rev.seat) || !r.pots[0]!.eligible.includes(rev.seat)) continue;
    const value = rev.values[0]!;
    if (value < rules.minLosingValue || value >= best) continue;
    const usesBoth = state.handUse === "EXACTLY_TWO_PLUS_THREE" || rev.cards.every((c) => rev.bestCards[0]!.includes(c));
    if (!usesBoth) continue;
    if (!loser || value > loser.value) loser = { seat: rev.seat, value };
  }
  return loser ? { loser: loser.seat, winner: main.winners[0]! } : null;
}

/**
 * Payout split (§16.2 defaults): loser 50%, winner 25%, the other dealt-in seats share 25% equally. Every share is
 * floored; the remainder goes to the loser. `others` are the other dealt-in seats.
 */
export function badBeatShares(balance: number, loser: number, winner: number, others: readonly number[]): { seat: number; amount: number }[] {
  const loserShare = Math.floor(balance * 0.5);
  const winnerShare = Math.floor(balance * 0.25);
  const pool = Math.floor(balance * 0.25);
  const each = others.length > 0 ? Math.floor(pool / others.length) : 0;
  const rest = balance - loserShare - winnerShare - each * others.length;
  return [{ seat: loser, amount: loserShare + rest }, { seat: winner, amount: winnerShare }, ...others.map((seat) => ({ seat, amount: each }))].filter((x) => x.amount > 0);
}

/** Returns `amount` split over contributors in proportion to what each put in (floored; remainder by input order). */
export function proRata(amount: number, contributions: readonly { id: string; amount: number }[]): { id: string; amount: number }[] {
  const total = contributions.reduce((a, c) => a + c.amount, 0);
  if (total <= 0 || amount <= 0) return [];
  const out = contributions.map((c) => ({ id: c.id, amount: Math.floor((amount * c.amount) / total) }));
  const left = amount - out.reduce((a, x) => a + x.amount, 0);
  splitAmount(left, out.length).forEach((extra, i) => (out[i]!.amount += extra));
  return out.filter((x) => x.amount > 0);
}

export interface HighHand {
  readonly seat: number;
  readonly value: HandValue;
  readonly cards: Card[];
}

/** The best hand shown at showdown that uses at least one hole card (§16.3); null when none. Ties: first shown. */
export function highHandCandidate(state: HandState): HighHand | null {
  const r = state.result;
  if (!r || r.endedBy !== "SHOWDOWN") return null;
  let best: HighHand | null = null;
  for (const rev of r.reveals) {
    rev.values.forEach((value, q) => {
      const five = rev.bestCards[q]!;
      if (!five.some((c) => rev.cards.includes(c))) return;
      if (!best || value > best.value) best = { seat: rev.seat, value, cards: [...five] };
    });
  }
  return best;
}
