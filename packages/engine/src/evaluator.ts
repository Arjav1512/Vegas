/**
 * High hand evaluation (game-rules.md §13). Values are totally ordered integers:
 *   category (1..9) * 2^20 + up to five tie-break ranks in 4-bit nibbles (most significant first).
 * Equal values split.
 */
import { rankValue, type Card } from "./cards";
import type { HandUse } from "./variants";

export type HandValue = number;

const RANK_NAMES = ["", "", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
const RANK_PLURALS = ["", "", "twos", "threes", "fours", "fives", "sixes", "sevens", "eights", "nines", "tens", "jacks", "queens", "kings", "aces"];

function encode(category: number, ranks: readonly number[]): HandValue {
  let v = category;
  for (let i = 0; i < 5; i++) v = v * 16 + (ranks[i] ?? 0);
  return v;
}

/** Highest straight in a 15-bit rank mask (bit r = rank r, ace also as bit 1); 0 if none. */
function straightHigh(mask: number): number {
  const m = mask & (1 << 14) ? mask | 0b10 : mask;
  for (let top = 14; top >= 5; top--) {
    const run = 0b11111 << (top - 4);
    if ((m & run) === run) return top;
  }
  return 0;
}

/** Best five-card value of 5 to 7 cards. */
export function evaluateHand(cards: readonly Card[]): HandValue {
  if (cards.length < 5 || cards.length > 7) throw new RangeError(`evaluateHand needs 5–7 cards, got ${cards.length}`);
  const counts = new Array<number>(15).fill(0);
  const bySuit: Record<string, number[]> = { c: [], d: [], h: [], s: [] };
  let mask = 0;
  for (const c of cards) {
    const r = rankValue(c);
    counts[r]!++;
    bySuit[c[1]!]!.push(r);
    mask |= 1 << r;
  }

  for (const suited of Object.values(bySuit)) {
    if (suited.length >= 5) {
      let sm = 0;
      for (const r of suited) sm |= 1 << r;
      const sf = straightHigh(sm);
      if (sf) return encode(9, [sf]);
      // A flush outranks everything below it; quads and full houses need 4+3 of one suit's ranks, impossible with 5+ suited of 7.
      const top5 = [...suited].sort((a, b) => b - a).slice(0, 5);
      return encode(6, top5);
    }
  }

  const quads: number[] = [];
  const trips: number[] = [];
  const pairs: number[] = [];
  const singles: number[] = [];
  for (let r = 14; r >= 2; r--) {
    const n = counts[r]!;
    if (n === 4) quads.push(r);
    else if (n === 3) trips.push(r);
    else if (n === 2) pairs.push(r);
    else if (n === 1) singles.push(r);
  }

  if (quads.length) {
    const q = quads[0]!;
    const kicker = Math.max(...[...trips, ...pairs, ...singles, ...quads.slice(1)].filter((r) => r !== q), 0);
    return encode(8, [q, kicker]);
  }
  if (trips.length && (trips.length > 1 || pairs.length)) {
    const t = trips[0]!;
    const p = Math.max(trips[1] ?? 0, pairs[0] ?? 0);
    return encode(7, [t, p]);
  }
  const st = straightHigh(mask);
  if (st) return encode(5, [st]);
  if (trips.length) {
    const t = trips[0]!;
    return encode(4, [t, ...singles.slice(0, 2)]);
  }
  if (pairs.length >= 2) {
    const [p1, p2] = [pairs[0]!, pairs[1]!];
    const kicker = Math.max(pairs[2] ?? 0, singles[0] ?? 0);
    return encode(3, [p1, p2, kicker]);
  }
  if (pairs.length === 1) return encode(2, [pairs[0]!, ...singles.slice(0, 3)]);
  return encode(1, singles.slice(0, 5));
}

function combinations<T>(items: readonly T[], k: number): T[][] {
  const out: T[][] = [];
  const pick = (start: number, acc: T[]) => {
    if (acc.length === k) {
      out.push([...acc]);
      return;
    }
    for (let i = start; i <= items.length - (k - acc.length); i++) {
      acc.push(items[i]!);
      pick(i + 1, acc);
      acc.pop();
    }
  };
  pick(0, []);
  return out;
}

/** Best value under a variant's hand-use rule (game-rules.md §13.2). */
export function bestHandValue(handUse: HandUse, hole: readonly Card[], board: readonly Card[]): HandValue {
  if (handUse === "ANY_FIVE") return evaluateHand([...hole, ...board]);
  let best = 0;
  for (const h of combinations(hole, 2)) for (const b of combinations(board, 3)) best = Math.max(best, evaluateHand([...h, ...b]));
  return best;
}

/**
 * The five cards that make the best hand (for the winner highlight, design.md §6). Ties between equal-valued
 * fives are broken by the first one found in a fixed combination order, so the result is deterministic.
 */
export function bestFive(handUse: HandUse, hole: readonly Card[], board: readonly Card[]): Card[] {
  const candidates = handUse === "ANY_FIVE" ? combinations([...hole, ...board], 5) : combinations(hole, 2).flatMap((h) => combinations(board, 3).map((b) => [...h, ...b]));
  let best: Card[] = [];
  let bestValue = -1;
  for (const five of candidates) {
    const v = evaluateHand(five);
    if (v > bestValue) {
      bestValue = v;
      best = five;
    }
  }
  return best;
}

/**
 * Label for a player's OWN current hand (amended INV-8, security.md §1): the made hand only, never draws, odds
 * or equity. Preflop only a pocket pair is named; from the flop on the best made hand. null when nothing to say.
 */
export function madeHandName(handUse: HandUse, hole: readonly Card[], board: readonly Card[]): string | null {
  if (board.length === 0) {
    const ranks = hole.map(rankValue);
    const pair = ranks.find((r, i) => ranks.indexOf(r) !== i);
    return pair === undefined ? null : `Pair of ${RANK_PLURALS[pair]}`;
  }
  const enough = handUse === "ANY_FIVE" ? hole.length + board.length >= 5 : hole.length >= 2 && board.length >= 3;
  return enough ? describeHand(bestHandValue(handUse, hole, board)) : null;
}

export function handCategory(value: HandValue): number {
  return Math.floor(value / 2 ** 20);
}

function nibble(value: HandValue, i: number): number {
  return Math.floor(value / 16 ** (4 - i)) % 16;
}

/** Display name, for example "Flush, ace high". Shown only after betting is over (design.md §6). */
export function describeHand(value: HandValue): string {
  const cat = handCategory(value);
  const r = [0, 1, 2, 3, 4].map((i) => nibble(value, i));
  const name = (x: number) => RANK_NAMES[x]!;
  const plural = (x: number) => RANK_PLURALS[x]!;
  switch (cat) {
    case 9:
      return r[0] === 14 ? "Royal flush" : `Straight flush, ${name(r[0]!)} high`;
    case 8:
      return `Four of a kind, ${plural(r[0]!)}`;
    case 7:
      return `Full house, ${plural(r[0]!)} full of ${plural(r[1]!)}`;
    case 6:
      return `Flush, ${name(r[0]!)} high`;
    case 5:
      return `Straight, ${name(r[0]!)} high`;
    case 4:
      return `Three of a kind, ${plural(r[0]!)}`;
    case 3:
      return `Two pair, ${plural(r[0]!)} and ${plural(r[1]!)}`;
    case 2:
      return `Pair of ${plural(r[0]!)}`;
    default:
      return `High card, ${name(r[0]!)}`;
  }
}
