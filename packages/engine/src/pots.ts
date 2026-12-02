/** Pot construction and division (game-rules.md §12). */
export interface PotContribution {
  readonly seat: number;
  readonly contribution: number;
  readonly folded: boolean;
  readonly allIn: boolean;
}

export interface Pot {
  readonly amount: number;
  /** Non-folded seats that can win this pot, ascending seat order. */
  readonly eligible: number[];
}

/** Side pots from all-in contribution levels (game-rules.md §12.1). */
export function buildPots(entries: readonly PotContribution[]): Pot[] {
  const max = Math.max(0, ...entries.map((e) => e.contribution));
  if (max === 0) return [];
  const levels = [...new Set([...entries.filter((e) => !e.folded && e.allIn && e.contribution > 0).map((e) => e.contribution), max])].sort((a, b) => a - b);
  const pots: { amount: number; eligible: number[] }[] = [];
  let prev = 0;
  for (const level of levels) {
    const amount = entries.reduce((a, e) => a + Math.min(e.contribution, level) - Math.min(e.contribution, prev), 0);
    const eligible = entries.filter((e) => !e.folded && e.contribution >= level).map((e) => e.seat).sort((a, b) => a - b);
    prev = level;
    if (amount === 0) continue;
    if (eligible.length === 0 && pots.length > 0) {
      // Chips above every live seat's contribution (only possible mid-street before uncalled bets are returned).
      pots[pots.length - 1]!.amount += amount;
      continue;
    }
    pots.push({ amount, eligible });
  }
  return pots;
}

/** Equal shares; remainder chips go one at a time to the earliest shares (run 1 before run 2, board 1 before board 2). */
export function splitAmount(amount: number, parts: number): number[] {
  const base = Math.floor(amount / parts);
  const rem = amount - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i < rem ? 1 : 0));
}
