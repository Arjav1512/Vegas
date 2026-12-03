/**
 * Settlement with the fewest transfers (PRD LEDG-003). Pure.
 *
 * The minimum number of transfers that squares n non-zero balances is n − k, where k is the largest number of
 * disjoint groups that each sum to zero. Up to EXACT_LIMIT non-zero players this finds k exactly (subset DP);
 * beyond that it falls back to the deterministic greedy (largest debtor pays largest creditor), which needs at most
 * n − 1 transfers. Within each zero-sum group the same greedy uses exactly (group size − 1) transfers.
 * Input order is the tie-break order (callers pass players sorted by seat, then join order).
 */
export interface Balance {
  readonly id: string;
  /** Positive: is owed chips. Negative: owes chips. */
  readonly net: number;
}

export interface Transfer {
  readonly from: string;
  readonly to: string;
  readonly amount: number;
}

export const EXACT_LIMIT = 12;

export function settle(balances: readonly Balance[]): Transfer[] {
  const total = balances.reduce((a, b) => a + b.net, 0);
  if (total !== 0) throw new RangeError(`balances must sum to zero (got ${total})`);
  const live = balances.filter((b) => b.net !== 0);
  if (live.length === 0) return [];
  const groups = live.length <= EXACT_LIMIT ? zeroSumGroups(live) : [live];
  return groups.flatMap(greedy);
}

/** Largest debtor pays largest creditor until everyone is square. Ties keep input order. */
function greedy(group: readonly Balance[]): Transfer[] {
  const left = group.map((b, i) => ({ id: b.id, net: b.net, i }));
  const out: Transfer[] = [];
  const pick = (sign: 1 | -1) =>
    left.filter((x) => Math.sign(x.net) === sign).sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.i - b.i)[0];
  for (;;) {
    const debtor = pick(-1);
    const creditor = pick(1);
    if (!debtor || !creditor) return out;
    const amount = Math.min(-debtor.net, creditor.net);
    out.push({ from: debtor.id, to: creditor.id, amount });
    debtor.net += amount;
    creditor.net -= amount;
  }
}

/**
 * Splits the balances into the largest possible number of disjoint zero-sum groups.
 * dp[mask] = the most zero-sum groups along some removal order of mask's members; a mask that sums to zero closes
 * a group. Removing the lowest possible index first keeps the result deterministic.
 */
function zeroSumGroups(items: readonly Balance[]): Balance[][] {
  const n = items.length;
  const size = 1 << n;
  const sum = new Array<number>(size).fill(0);
  const dp = new Array<number>(size).fill(0);
  for (let mask = 1; mask < size; mask++) {
    const low = mask & -mask;
    sum[mask] = sum[mask ^ low]! + items[Math.log2(low)]!.net;
    let best = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) best = Math.max(best, dp[mask ^ (1 << i)]!);
    dp[mask] = best + (sum[mask] === 0 ? 1 : 0);
  }
  const groups: Balance[][] = [];
  let current: Balance[] = [];
  let mask = size - 1;
  while (mask) {
    const closes = sum[mask] === 0 ? 1 : 0;
    if (closes && current.length) {
      groups.push(current);
      current = [];
    }
    for (let i = 0; i < n; i++) {
      const bit = 1 << i;
      if (mask & bit && dp[mask ^ bit]! + closes === dp[mask]) {
        current.push(items[i]!);
        mask ^= bit;
        break;
      }
    }
  }
  if (current.length) groups.push(current);
  // Restore input order inside each group so ties break by seat, then join order.
  return groups.map((g) => [...g].sort((a, b) => items.indexOf(a) - items.indexOf(b))).sort((a, b) => items.indexOf(a[0]!) - items.indexOf(b[0]!));
}
